"""Build the feeds for a league published on FotMob. The Premier League keeps its own pipeline.

Everything comes from public pages: one for the league, one per club and one per finished match. Each match is read
once. Its player totals are added to leagues/<id>/appearances.csv, which the scouting model is fitted from.
"""
import argparse
import csv
import gzip
import io
import json
import unicodedata
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from tempfile import gettempdir
from time import sleep, time
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from match_reports import build_report, page_props
from refresh_data import ACTIONS, normalized
from season import SEASON

BASE = Path(__file__).resolve().parent
LEAGUES = {league["id"]: league for league in SEASON["leagues"]}
SITE = "https://www.fotmob.com"
ROLES = {"keeper_long": "GK", "defender_long": "DF", "midfielder_long": "MF", "attacker_long": "FW"}
POSITIONS = {"GK": "Goalkeeper", "DF": "Defender", "MF": "Midfielder", "FW": "Forward"}
MATCH_COUNT = 5
# One saved column per FotMob statistic. Fractions also save the attempts.
STATS = {
    "expected_goals": "expected_goals", "expected_assists": "expected_assists", "goals_scored": "goals",
    "assists": "assists", "shots": "total_shots", "shots_on_target": "ShotsOnTarget",
    "chances_created": "chances_created", "accurate_passes": "accurate_passes",
    "accurate_long_balls": "long_balls_accurate", "successful_dribbles": "dribbles_succeeded",
    "touches": "touches", "box_touches": "touches_opp_box", "tackles": "matchstats.headers.tackles",
    "interceptions": "interceptions", "clearances": "clearances", "blocks": "shot_blocks",
    "recoveries": "recoveries", "duels_won": "duel_won", "duels_lost": "duel_lost", "aerials_won": "aerials_won",
    "fouls": "fouls", "fouled": "was_fouled", "offsides": "Offsides", "penalties_conceded": "conceded_penalties",
    "saves": "saves", "goals_conceded": "goals_conceded", "penalties_saved": "saved_penalties",
    "claims": "keeper_high_claim", "punches": "punches",
    "rating": "rating_title", "npxg": "expected_goals_non_penalty", "final_third_passes": "passes_into_final_third",
    "line_breaking_passes": "line_breaking_passes", "accurate_crosses": "accurate_crosses",
    "dispossessed": "dispossessed", "dribbled_past": "dribbled_past", "ground_duels_won": "ground_duels_won",
    "sweeper": "keeper_sweeper", "throws": "player_throws", "goals_prevented": "goals_prevented",
    "xgot_faced": "expected_goals_on_target_faced",
}
ATTEMPTS = {"accurate_passes": "passes", "accurate_long_balls": "long_balls", "aerials_won": "aerials",
            "successful_dribbles": "dribbles", "accurate_crosses": "crosses", "ground_duels_won": "ground_duels"}
COLUMNS = ["match", "date", "round", "player", "name", "team", "pos", "start", "minutes", "clean_sheets", "yellow", "red",
           *STATS, *ATTEMPTS.values(), "opta", "x", "y"]
# The dashboard's player screen reads these totals under the names used by the Premier League.
# A minus sign takes one column from another.
DETAILS = {
    "appearances": ("appearances",), "starts": ("start",), "goals": ("goals_scored",), "goalAssists": ("assists",),
    "expectedGoals": ("expected_goals",), "expectedAssists": ("expected_assists",), "totalShots": ("shots",),
    "shotsOnTargetIncGoals": ("shots_on_target",), "keyPassesAttemptAssists": ("chances_created", "-assists"),
    "successfulShortPasses": ("accurate_passes", "-accurate_long_balls"), "totalPasses": ("passes",),
    "successfulLongPasses": ("accurate_long_balls",), "unsuccessfulLongPasses": ("long_balls", "-accurate_long_balls"),
    "successfulDribbles": ("successful_dribbles",), "touches": ("touches",),
    "totalTouchesInOppositionBox": ("box_touches",), "totalTackles": ("tackles",),
    "interceptions": ("interceptions",), "totalClearances": ("clearances",), "blocks": ("blocks",),
    "recoveries": ("recoveries",), "duelsWon": ("duels_won",), "duels": ("duels_won", "duels_lost"),
    "aerialDuelsWon": ("aerials_won",), "aerialDuels": ("aerials",), "totalFoulsConceded": ("fouls",),
    "totalFoulsWon": ("fouled",), "offsides": ("offsides",), "yellowCards": ("yellow",), "totalRedCards": ("red",),
    "penaltiesConceded": ("penalties_conceded",), "cleanSheets": ("clean_sheets",), "savesMade": ("saves",),
    "goalsConceded": ("goals_conceded",), "penaltiesSaved": ("penalties_saved",), "catches": ("claims",),
    "punches": ("punches",),
}


def action_column(action):
    """The saved column behind a scouting action. Goalkeepers' passes have their own names in the shared model."""
    return action.removeprefix("gk_")


def number(value):
    value = round(float(value or 0), 2)
    return int(value) if value.is_integer() else value


def schedule(page, league):
    """The season's fixtures in the shape the dashboard already reads."""
    if int(page["details"]["id"]) != league["fotmob"]:
        raise ValueError("Unexpected league page")
    rows, clubs = [], {}
    for m in page["fixtures"]["allMatches"]:
        status = m["status"]
        home, away = (int(m[side]["id"]) for side in ("home", "away"))
        clubs.update({home: m["home"]["name"], away: m["away"]["name"]})
        row = {"code": int(m["id"]), "event": int(m["round"]), "team_h": home, "team_a": away,
               "kickoff_time": status["utcTime"].replace(".000Z", "Z"), "provisional_start_time": False}
        if status.get("finished") and not status.get("cancelled"):
            scores = [int(n) for n in status["scoreStr"].split("-")]
            row.update(team_h_score=scores[0], team_a_score=scores[1], finished=True)
        elif status.get("cancelled"):
            row["kickoff_time"] = None  # Postponed. The new date has not been set.
        rows.append(row)
    size = league["clubs"]
    if (len(clubs) != size or len({r["code"] for r in rows}) != size * (size - 1)
            or len({(r["team_h"], r["team_a"]) for r in rows}) != size * (size - 1)
            or any(not 1 <= r["event"] <= league["rounds"] for r in rows)):
        raise ValueError("Incomplete fixture list")
    # A round listed at one time has only been given a date so far.
    times = Counter((r["event"], r["kickoff_time"]) for r in rows if not r.get("finished"))
    for r in rows:
        if r["kickoff_time"] and times[r["event"], r["kickoff_time"]] > size / 4:
            r["provisional_start_time"] = True
    if any(r["kickoff_time"] and not SEASON["firstMonth"] <= r["kickoff_time"][:7] < SEASON["endMonth"] for r in rows):
        raise ValueError("Wrong fixture season")
    rows.sort(key=lambda r: (r["kickoff_time"] or "9999", r["code"]))
    return rows, clubs


def standings(page, clubs, rounds):
    data = page["table"][0]["data"]
    zones = [{"title": z["title"], "color": z["color"]} for z in data.get("legend") or []]
    titles = {z["color"]: i for i, z in enumerate(zones)}
    rows = []
    for r in data["table"]["all"]:
        scored, conceded = (int(n) for n in r["scoresStr"].split("-"))
        row = {"position": r["idx"], "played": r["played"], "won": r["wins"], "drawn": r["draws"], "lost": r["losses"],
               "goalsFor": scored, "goalsAgainst": conceded, "points": r["pts"], "code": int(r["id"])}
        if r.get("qualColor") in titles:
            row["zone"] = titles[r["qualColor"]]
        if row["played"] != row["won"] + row["drawn"] + row["lost"] or row["played"] > rounds:
            raise ValueError("Inconsistent games played")
        rows.append(row)
    if {r["code"] for r in rows} != set(clubs) or sorted(r["position"] for r in rows) != list(range(1, len(clubs) + 1)):
        raise ValueError("Incomplete standings")
    if sum(r["goalsFor"] - r["goalsAgainst"] for r in rows) or sum(r["won"] - r["lost"] for r in rows):
        raise ValueError("Unbalanced league totals")
    return {"rows": sorted(rows, key=lambda r: r["position"]), "zones": zones}


def appearances(p, game):
    """One row for everyone who played, with their statistics from the match page."""
    content = p["content"]
    goals, cards = [], defaultdict(Counter)
    for e in content["matchFacts"]["events"]["events"]:
        minute = (int(e["time"]), int(e.get("overloadTime") or 0)) if e.get("time") is not None else (0, 0)
        if e["type"] == "Goal" and not e.get("isPenaltyShootoutEvent"):
            goals.append((minute, bool(e["isHome"])))  # The side that the goal counts for, own goals included.
        elif e["type"] == "Card":
            pid = str(e.get("playerId") or (e.get("player") or {}).get("id"))
            cards[pid]["yellow" if e.get("card") == "Yellow" else "red"] += 1
            if e.get("card") in ("Red", "YellowRed"):
                cards[pid]["off"] = minute
    if sorted(Counter(home for _, home in goals).items()) != sorted(
            (home, n) for home, n in ((True, game["team_h_score"]), (False, game["team_a_score"])) if n):
        raise ValueError("Goals do not match the final score")
    rows = []
    for home, side in ((True, content["lineup"]["homeTeam"]), (False, content["lineup"]["awayTeam"])):
        team = game["team_h" if home else "team_a"]
        if int(side["id"]) != team or len(side["starters"]) != 11:
            raise ValueError("Incomplete team sheet")
        for starter, p_ in [(1, x) for x in side["starters"]] + [(0, x) for x in side["subs"]]:
            pid = str(p_["id"])
            stats = {}
            for block in (content["playerStats"].get(pid) or {}).get("stats") or []:
                for s in block["stats"].values():
                    if s.get("key") and s.get("stat"):
                        stats[s["key"]] = s["stat"]
            minutes = (stats.get("minutes_played") or {}).get("value") or 0
            if not (minutes or starter):
                continue
            changes = {c["type"]: (int(c["time"]), 0) for c in
                       (p_.get("performance") or {}).get("substitutionEvents") or []}
            on = changes.get("subIn", (0, 0))
            off = min(changes.get("subOut", (999, 0)), cards[pid]["off"] or (999, 0))
            against = sum(1 for minute, scored_by in goals if scored_by != home and on <= minute <= off)
            row = {"match": game["code"], "date": game["kickoff_time"][:10], "round": game["event"], "player": pid,
                   "name": p_["name"], "team": team, "pos": list(POSITIONS)[int(p_.get("usualPlayingPositionId") or 0)],
                   "start": starter, "minutes": number(minutes), "clean_sheets": int(minutes >= 60 and not against),
                   "yellow": cards[pid]["yellow"], "red": cards[pid]["red"]}
            for column, key in STATS.items():
                stat = stats.get(key) or {}
                row[column] = number(stat.get("value"))
                if column in ATTEMPTS:
                    row[ATTEMPTS[column]] = number(stat.get("total"))
            # Starters' places on the lineup drawing, from 0 to 1: across the pitch, then up it from their own goal.
            place = p_.get("verticalLayout") or {} if starter else {}
            row.update(opta=(content["playerStats"].get(pid) or {}).get("optaId") or "",
                       x=place.get("x", ""), y=place.get("y", ""))
            rows.append(row)
    if sum(r["start"] for r in rows) != 22 or not 1400 <= sum(r["minutes"] for r in rows) <= 2000:
        raise ValueError("Player minutes do not add up to a full match")
    return rows


def final_whistle(p, kickoff):
    """FotMob writes half times as Norwegian local time."""
    stamp = ((p["header"]["status"].get("halfs") or {}).get("gameEnded") or "").strip()
    if not stamp:
        return None
    end = datetime.strptime(stamp, "%d.%m.%Y %H:%M:%S").replace(tzinfo=ZoneInfo("Europe/Oslo")).astimezone(timezone.utc)
    elapsed = (end - datetime.fromisoformat(kickoff)).total_seconds()
    return end.isoformat(timespec="seconds").replace("+00:00", "Z") if 90 * 60 <= elapsed < 6 * 3600 else None


def short_label(name):
    return name.split(" ", 1)[1] if " " in name else name


def injury_note(back):
    if back.casefold() == "doubtful":
        return "Fitness doubt"
    if not back or back.casefold() == "unknown":
        return "Injured. No return date given"
    if back.casefold() == "back in training":
        return "Back in training"
    if back.casefold() == "out for season":
        return "Injured. Out for the season"
    return "Injured. Expected back " + (back[0].lower() + back[1:] if back.startswith(("Early", "Mid", "Late")) else back)


def squad(code, verified):
    """A club's squad, manager, injuries, ground and colour from its public page."""
    data = page_props(f"{SITE}/teams/{code}/squad")["fallback"][f"team-{code}"]
    if int(data["details"]["id"]) != code:
        raise ValueError("Unexpected squad identity")
    members, injuries, coach = [], [], None
    for group in data["squad"]["squad"]:
        for m in group["members"]:
            role = (m.get("role") or {}).get("key")
            if role == "coach":
                coach = coach or m
                continue
            if role not in ROLES:
                continue
            members.append({"id": str(m["id"]), "name": m["name"], "number": m.get("shirtNumber"),
                            "position": POSITIONS[ROLES[role]], "born": m.get("dateOfBirth"), "nation": m.get("cname")})
            if m.get("injury"):
                back = m["injury"].get("expectedReturn") or ""
                doubt = back.casefold() == "doubtful"
                injuries.append({"id": str(m["id"]), "name": m["name"], "status": "Doubtful" if doubt else "Out",
                                 "note": injury_note(back)})
    if len({m["id"] for m in members}) != len(members) or len(members) < 11 or not coach:
        raise ValueError("Incomplete squad")
    venue = (data["overview"].get("venue") or {})
    place, pairs = venue.get("widget") or {}, dict(venue.get("statPairs") or [])
    capacity = str(pairs.get("Capacity") or "").replace(",", "").replace(" ", "")
    spot = [round(float(n), 3) for n in place.get("location") or []]
    return {"squad": {"players": members, "verified": verified}, "medical": {"players": injuries, "verified": verified},
            "manager": {"name": coach["name"], "verified": verified, "photo": {"fotmob": str(coach["id"])}},
            "ground": {"name": place.get("name"), "city": place.get("city"),
                       "capacity": int(capacity) if capacity.isdigit() else None,
                       "location": spot if len(spot) == 2 else None},
            "color": (data["details"].get("teamColors") or {}).get("darkMode") or data["details"].get("teamColor")}


def read_rows(path):
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as source:
        return list(csv.DictReader(source))


def write_rows(path, rows, columns):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    with temp.open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    temp.replace(path)


def publish(path, data):
    """Write a feed with a new publication time, but only when something in it changed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if {k: v for k, v in old.items() if k != "published"} == data:
        return False
    data = dict(data, published=datetime.now(timezone.utc).isoformat(timespec="seconds"))
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    temp.replace(path)
    return True


def team_sheets(code, games, reports, names):
    """A club's latest starting elevens, from the saved reports."""
    sheets = []
    for f in sorted(games, key=lambda f: f["kickoff_time"], reverse=True):
        report = reports.get(str(f["code"]))
        if not report:
            continue
        home = f["team_h"] == code
        side = report["home" if home else "away"]
        rows = [[{"id": p["opta"], "name": p["name"], "label": short_label(p["name"]), "number": p["number"],
                  "captain": p["captain"]} for p in row] for row in side["rows"]]
        sheets.append({"formation": side["formation"], "rows": rows, "id": str(f["code"]), "date": f["kickoff_time"][:10],
                       "home": home, "opponent": names[f["team_a" if home else "team_h"]]})
    return sheets[:MATCH_COUNT]


def round_reached(finals, league):
    """Latest round with half its matches played. One match moved forward does not count."""
    played = Counter(f["event"] for f in finals)
    return max((r for r, n in played.items() if n >= league["clubs"] / 4), default=int(bool(finals)))


def refresh_clubs(league, limit, now, cache=None, pause=.6, load=page_props):
    """Update the club feed and the player rows. Returns the fixtures, the rows and any source problems."""
    folder, output = BASE / "leagues" / league["id"], BASE / "static" / "leagues" / league["id"]
    previous = json.loads((output / "clubs-v1.json").read_text(encoding="utf-8")) if (output / "clubs-v1.json").exists() else {}
    page = load(f"{SITE}/leagues/{league['fotmob']}/overview")
    fixtures, names = schedule(page, league)
    table = standings(page, names, league["rounds"])
    finals = [f for f in fixtures if f.get("finished")]
    # The public table moves during matches. Publish it only when it covers exactly the finished ones.
    if sum(r["played"] for r in table["rows"]) != 2 * len(finals) and previous.get("standings"):
        table = {k: previous["standings"][k] for k in ("rows", "zones")}
    known = {m["code"] for m in previous.get("completed", [])}
    if len(known - {f["code"] for f in finals}) > 2:
        raise ValueError("Completed matches are missing from the league page")
    reports, whistles = dict(previous.get("matchReports", {})), dict(previous.get("finalWhistles", {}))
    rows = read_rows(folder / "appearances.csv")
    saved = {r["match"] for r in rows if r.get("opta")}  # Older rows lack the actions that playing styles need.
    problems, played = [], set()
    for f in finals:
        mid, scores = str(f["code"]), [f["team_h_score"], f["team_a_score"]]
        if mid in saved and reports.get(mid, {}).get("scores") == scores:
            continue
        if limit <= 0:
            problems.append("More reports remain for the next run")
            break
        limit -= 1
        try:
            p = match_page(mid, cache)
            if int(p["general"]["leagueId"]) != league["fotmob"]:
                raise ValueError("Report is for another competition")
            report = build_report(p, mid, f["kickoff_time"][:10], scores, own_ids=True)
            added = appearances(p, f)
        except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
            problems.append(f"Match {mid}: {exc!r}")
            continue
        reports[mid] = dict(report, scores=scores)
        end = final_whistle(p, f["kickoff_time"])
        if end:
            whistles[mid] = end
        rows = [r for r in rows if r["match"] != mid] + [{k: str(v) for k, v in r.items()} for r in added]
        played.update((f["team_h"], f["team_a"]))
    clubs = {c["code"]: c for c in previous.get("clubs", [])}
    verified = now.date().isoformat()
    for code, name in names.items():
        club = {k: v for k, v in clubs.get(code, {}).items()}
        if club.get("squad", {}).get("verified") != verified or code in played:
            try:
                club.update(squad(code, verified))
            except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
                problems.append(f"Squad {code}: {exc!r}")
            sleep(pause)
        mine = [f for f in finals if code in (f["team_h"], f["team_a"])]
        club.update(code=code, name=name, matches=team_sheets(code, mine, reports, names),
                    form=[{"id": str(f["code"]), "date": f["kickoff_time"][:10], "home": f["team_h"], "away": f["team_a"],
                           "scores": [f["team_h_score"], f["team_a_score"]]}
                          for f in sorted(mine, key=lambda f: f["kickoff_time"], reverse=True)[:MATCH_COUNT]])
        if not all(club.get(k) for k in ("squad", "manager", "matches")):
            raise ValueError(f"{name} has no verified squad or lineup yet")
        clubs[code] = club
    rows.sort(key=lambda r: (r["date"], int(r["match"])))  # Newest last, so each commit only adds lines.
    write_rows(folder / "appearances.csv", rows, COLUMNS)
    current = [f for f in finals if str(f["code"]) in reports]
    feed = {"schema": 1, "season": SEASON["label"], "league": league["id"],
            "clubs": sorted((clubs[c] for c in names), key=lambda c: normalized(c["name"])),
            "fplTeams": {str(c): c for c in sorted(names)},
            "upcoming": [f for f in fixtures if not f.get("finished")], "completed": finals,
            "finalWhistles": whistles, "matchSources": {str(f["code"]): str(f["code"]) for f in fixtures},
            "matchReports": {str(f["code"]): reports[str(f["code"])] for f in current},
            "standings": dict(table, matchweek=round_reached(finals, league), verified=verified)}
    print("Updated club feed" if publish(output / "clubs-v1.json", feed) else "Club feed unchanged")
    return feed, rows, problems


def market_values(folder=None):
    """Transfermarkt's export by date of birth. It covers every league, so runs close together share one download."""
    if not SEASON["valuesUrl"]:
        return {}
    saved = Path(folder or gettempdir()) / f"touchline-values-{SEASON['valuesDate']}.csv"
    if saved.exists() and time() - saved.stat().st_mtime < 3600:
        text = saved.read_text(encoding="utf-8-sig")
    else:
        with urlopen(Request(SEASON["valuesUrl"], headers={"User-Agent": "Touchline-Scouting/1.1"}), timeout=40) as response:
            text = response.read().decode("utf-8-sig")
        saved.write_text(text, encoding="utf-8")
    born = defaultdict(list)
    for r in csv.DictReader(io.StringIO(text)):
        born[r["date_of_birth"]].append(r)
    return born


def name_words(name):
    plain = unicodedata.normalize("NFKD", name.replace("ø", "o").replace("ł", "l").replace("đ", "d")).casefold()
    return {"".join(c for c in word if c.isalnum()) for word in plain.replace("-", " ").split()} - {""}


def market_value(player, club, born):
    """Match on date of birth and name. A shared birthday alone is never enough."""
    words = name_words(player["name"])
    found = [(len(words & name_words(r["name"])), normalized(r["club"]) in normalized(club) or normalized(club) in normalized(r["club"]), r)
             for r in born.get(player["born"], [])]
    found = [x for x in found if x[0]]
    if not found:
        return None
    best = max(x[:2] for x in found)
    matches = [r for overlap, same_club, r in found if (overlap, same_club) == best]
    return matches[0] if len(matches) == 1 and matches[0]["market_value_eur"] else None


def contracts(league, members, limit, pause=.6):
    """Contract end dates from player pages, a few at a time. Players without a saved date come first."""
    path = BASE / "leagues" / league["id"] / "contracts.csv"
    saved = {r["player"]: r for r in read_rows(path)}
    today = datetime.now(timezone.utc).date()
    due = [p for p in members if p not in saved or (today - date.fromisoformat(saved[p]["checked"])).days > 45]
    due.sort(key=lambda p: saved[p]["checked"] if p in saved else "")
    problems = 0
    for pid in due[:limit]:
        try:
            data = page_props(f"{SITE}/players/{pid}")["data"]
            if str(data["id"]) != pid:
                raise ValueError("Unexpected player")
            saved[pid] = {"player": pid, "contract": ((data.get("contractEnd") or {}).get("utcTime") or "")[:10],
                          "checked": today.isoformat()}
        except (OSError, ValueError, KeyError, TypeError) as exc:
            problems += 1
            if problems > 3:
                print(f"::warning::Contract dates unavailable ({exc!r}). Kept the saved dates.")
                break
        sleep(pause)
    write_rows(path, sorted(saved.values(), key=lambda r: int(r["player"])), ["player", "contract", "checked"])
    return {p: r["contract"] or None for p, r in saved.items()}


def season_rows(feed, rows, born, ends):
    """Every squad player and everyone who has played this season, in the columns the scouting model reads."""
    finals = feed["completed"]
    asof = max(f["kickoff_time"] for f in finals)[:10]
    clubs = {c["code"]: c for c in feed["clubs"]}
    games = Counter(f[side] for f in finals for side in ("team_h", "team_a"))
    totals, latest = defaultdict(Counter), {}
    for r in rows:
        total = totals[r["player"]]
        total["appearances"] += 1
        for key in ("start", "minutes", "clean_sheets", "yellow", "red", *STATS, *ATTEMPTS.values()):
            total[key] += float(r[key] or 0)
        latest[r["player"]] = r
    people = {m["id"]: dict(m, team=c["code"], pos=next(k for k, v in POSITIONS.items() if v == m["position"]), status="a")
              for c in feed["clubs"] for m in c["squad"]["players"]}
    for c in feed["clubs"]:
        for report in c["medical"]["players"]:
            people[report["id"]].update(status="d" if report["status"] == "Doubtful" else "i", news=report["note"])
    for pid, r in latest.items():
        # Someone who has left still counts towards the league's totals.
        people.setdefault(pid, {"id": pid, "name": r["name"], "team": int(r["team"]), "pos": r["pos"], "born": None,
                                "nation": None, "status": "u", "news": "No longer in the squad"})
    result = []
    for pid, p in sorted(people.items(), key=lambda x: int(x[0])):
        total, club = totals[pid], clubs[p["team"]]
        minutes = int(total["minutes"])
        value = market_value(p, club["name"], born) if p["born"] else None
        age = round((date.fromisoformat(asof) - date.fromisoformat(p["born"])).days / 365.2425, 3) if p["born"] else None
        record = dict(id=f"{pid}-{SEASON['id']}", player=p["name"], alias=short_label(p["name"]), team=club["name"],
                      pos=p["pos"], age=age if age and 14 <= age <= 50 else None, minutes=minutes,
                      market_m=float(value["market_value_eur"]) / 1_000_000 if value else None,
                      contract_end=ends.get(pid), market_asof=(value["market_value_date"] or SEASON["valuesDate"]) if value else None,
                      club_code=p["team"], kit_code=pid, fotmob_id=pid, status=p["status"], news=p.get("news", ""),
                      nation=p["nation"] or "", asof=asof, gw=max(f["event"] for f in finals), club_matches=games[p["team"]],
                      report_minutes=minutes, starts=int(total["start"]))
        for key in ("goals_scored", "assists", "expected_goals", "expected_assists", "clean_sheets", "saves", "recoveries", "tackles"):
            record[key] = number(total[key])
        for i, action in enumerate(ACTIONS[p["pos"]], 1):
            record[f"s{i}_val"] = round(total[action_column(action)] * 90 / minutes, 3) if minutes else None
        record.setdefault("s6_val", None)
        for name, parts in DETAILS.items():
            record[name] = number(max(0, sum(-total[k[1:]] if k[0] == "-" else total[k] for k in parts)))
        result.append(record)
    return result


def refresh_model(league, feed, rows, contract_limit):
    from build_data import load_players
    folder, output = BASE / "leagues" / league["id"], BASE / "static" / "leagues" / league["id"]
    ends = contracts(league, [m["id"] for c in feed["clubs"] for m in c["squad"]["players"]], contract_limit)
    records = season_rows(feed, rows, market_values(), ends)
    if sum(r["starts"] for r in records) != 22 * len(feed["completed"]):
        raise ValueError("Player starts do not match the completed fixtures")
    write_rows(folder / "season.csv", records, list(records[0]))
    saved = folder / "profile_history.json"
    calibration = json.loads((saved if saved.exists() else BASE / "profile_history.json").read_text(encoding="utf-8"))
    if not saved.exists():
        calibration["history"] = {}  # Run calibrate_profiles.py --league once a season to add last season's rates.
    players = load_players(folder / "season.csv", calibration)
    by_id = {r["id"].split("-")[0]: r for r in records}
    for p in players:
        record = by_id[p["id"]]
        p["nation"] = record["nation"]
        if record["appearances"]:
            p["detail"] = [record[name] for name in DETAILS]
    registry = [{"name": m["name"], "club": c["name"], "group": m["position"], "loan": False, "player": m["id"],
                 "number": m["number"], "nation": m["nation"]} for c in feed["clubs"] for m in c["squad"]["players"]]
    snapshot = dict(schema=1, season=SEASON["label"], league=league["id"], players=players, registry=registry,
                    stability=calibration["validation"], detailKeys=list(DETAILS))
    print("Updated scouting model" if publish(output / "season-v1.json", snapshot) else "Scouting model unchanged")


def match_page(mid, folder=None):
    """A match page, kept in a local folder during long one-off runs so that they can continue after a stop."""
    path = folder / f"{int(mid)}.json.gz" if folder else None
    if path and path.exists():
        with gzip.open(path, "rt", encoding="utf-8") as saved:
            return json.load(saved)
    p = page_props(f"{SITE}/match/{int(mid)}")
    sleep(.6)
    if path:
        kept = {"general": p["general"], "header": p["header"],
                "content": {k: p["content"].get(k) for k in ("matchFacts", "stats", "playerStats", "lineup")}}
        with gzip.open(path, "wt", encoding="utf-8") as out:
            json.dump(kept, out)
    return p


def previous_weeks(league, folder):
    """Last season's player totals by round, for calibration."""
    folder.mkdir(parents=True, exist_ok=True)
    year = int(SEASON["id"]) - 1
    page = page_props(f"{SITE}/leagues/{league['fotmob']}/overview?season={year}-{year + 1}")
    if page["details"]["selectedSeason"] != f"{year}/{year + 1}":
        raise ValueError("Last season is not published")
    weeks, count = defaultdict(list), 0
    for m in page["fixtures"]["allMatches"]:
        if not m["status"].get("finished") or m["status"].get("cancelled"):
            continue
        scores = [int(n) for n in m["status"]["scoreStr"].split("-")]
        game = {"code": int(m["id"]), "event": int(m["round"]), "team_h": int(m["home"]["id"]),
                "team_a": int(m["away"]["id"]), "team_h_score": scores[0], "team_a_score": scores[1],
                "kickoff_time": m["status"]["utcTime"]}
        try:
            rows = appearances(match_page(m["id"], folder), game)
        except (ValueError, KeyError, TypeError) as exc:
            print(f"Skipped {m['id']}: {exc!r}")
            continue
        count += 1
        for r in rows:
            block = Counter(minutes=float(r["minutes"]), event_minutes=float(r["minutes"]))
            for action in set().union(*ACTIONS.values()):
                block[action] = float(r[action_column(action)] or 0)
            weeks[r["player"], r["pos"]].append((int(r["round"]), block))
    if count < .98 * league["clubs"] * (league["clubs"] - 1):
        raise ValueError(f"Expected a full season, saw {count} matches")
    return weeks


def head_to_head(league, feed):
    """League meetings between this season's clubs, from openfootball's public domain results."""
    files = BASE / "leagues" / league["id"] / "names.json"
    names = json.loads(files.read_text(encoding="utf-8"))
    codes = {c["code"] for c in feed["clubs"]}
    pairs, seen = defaultdict(list), set()
    first = league["since"]
    for year in range(first, int(SEASON["id"])):
        url = f"https://raw.githubusercontent.com/openfootball/football.json/master/{year}-{(year + 1) % 100:02}/{league['history']}.json"
        with urlopen(Request(url, headers={"User-Agent": "Touchline-Scouting/1.1"}), timeout=40) as response:
            matches = json.loads(response.read())["matches"]
        # A league can change its size. Cancelled matches are listed without a score.
        size = len({m["team1"] if isinstance(m["team1"], str) else m["team1"]["name"] for m in matches})
        if len(matches) != size * (size - 1):
            raise ValueError(f"Incomplete results for {year}")
        for m in matches:
            score = m.get("score") or {}
            score = score.get("ft") if isinstance(score, dict) else score
            # Clubs outside this season's league are listed as null, so a new spelling is never missed.
            home, away = (names[m[k] if isinstance(m[k], str) else m[k]["name"]] for k in ("team1", "team2"))
            seen.update((home, away))
            if score and home in codes and away in codes:
                pairs[f"{min(home, away)}-{max(home, away)}"].append([m["date"], home, away, *score])
    feed = {"since": f"{first}/{(first + 1) % 100}", "pairs": {k: sorted(v, reverse=True) for k, v in sorted(pairs.items())}}
    path = BASE / "static" / "leagues" / league["id"] / "h2h.json"
    path.write_text(json.dumps(feed, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Included {sum(map(len, pairs.values()))} meetings")
    return codes - seen


def crests(league, feed):
    """Club crests and the league logo, bundled so that they stay sharp and work offline."""
    images = [(f"teamlogo/{c['code']}_large", BASE / "static" / "team-assets" / f"{c['code']}.png") for c in feed["clubs"]]
    images.append((f"leaguelogo/{league['fotmob']}", BASE / "static" / "leagues" / league["id"] / "logo.png"))
    for name, path in images:
        request = Request(f"https://images.fotmob.com/image_resources/logo/{name}.png",
                          headers={"User-Agent": "Touchline-Scouting/1.1"})
        with urlopen(request, timeout=30) as response:
            image = response.read()
        if not image.startswith(b"\x89PNG") or int.from_bytes(image[16:20], "big") < 180:
            raise ValueError(f"Crest {name} is missing or too small")
        path.write_bytes(image)


def model_due(league, feed):
    path = BASE / "static" / "leagues" / league["id"] / "season-v1.json"
    if not path.exists():
        return True
    saved = json.loads(path.read_text(encoding="utf-8"))
    players = {p["id"] for p in saved["players"]}
    starts = sum(p["starts"] for p in saved["players"])
    return (saved["season"] != SEASON["label"] or starts != 22 * len(feed["completed"])
            or any(m["id"] not in players for c in feed["clubs"] for m in c["squad"]["players"])
            or saved["published"][:10] != datetime.now(timezone.utc).date().isoformat())


if __name__ == "__main__":
    others = [name for name, league in LEAGUES.items() if league["id"] != "premier-league"]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("league", choices=others)
    parser.add_argument("--reports", type=int, default=40, help="Most match pages to read in one run")
    parser.add_argument("--contracts", type=int, default=20, help="Most player pages to read in one run")
    parser.add_argument("--cache", type=Path, help="Keep match pages here during a long first run")
    parser.add_argument("--setup", action="store_true", help="Yearly: crests and head-to-head results from earlier seasons")
    args = parser.parse_args()
    chosen = LEAGUES[args.league]
    if args.cache:
        args.cache.mkdir(parents=True, exist_ok=True)
    club_feed, player_rows, warnings = refresh_clubs(chosen, args.reports, datetime.now(timezone.utc), args.cache)
    if args.setup:
        crests(chosen, club_feed)
        newcomers = head_to_head(chosen, club_feed)
        if newcomers:
            print(f"No earlier meetings for clubs {sorted(newcomers)}. Check names.json if that is wrong.")
    complete = len({r["match"] for r in player_rows}) >= len(club_feed["completed"])
    # A yearly run comes after new history or contract dates, so it always rebuilds the model.
    if complete and (args.setup or args.contracts > 20 or model_due(chosen, club_feed)):
        refresh_model(chosen, club_feed, player_rows, args.contracts)
    for warning in warnings:
        print(f"::warning::{warning}")
