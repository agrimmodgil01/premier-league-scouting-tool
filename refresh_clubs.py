"""Refresh club information independently of the scouting model and match-stat pipeline."""
import html
import json
import re
import sys
from time import sleep
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlencode, urlsplit
from urllib.request import Request, urlopen

from refresh_data import FPL, club_name, full_time
from match_reports import fixture_index, match_report

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "dist" / "clubs-v1.json"
PL = "https://sdp-prem-prod.premier-league-prod.pulselive.com"
PERSONNEL = "https://en.wikipedia.org/wiki/2026%E2%80%9327_Premier_League"
SEASON = "2026/27"
MATCH_COUNT = 5
TEAM_CODES = dict(enumerate(
    (3, 7, 91, 94, 36, 8, 9, 31, 11, 54, 88, 40, 2, 14, 43, 1, 4, 17, 6, 56), start=1))


def fetch(url, *, markup=False):
    headers = {"User-Agent": "Touchline-Scouting/1.4 (github.com/agrimmodgil01/premier-league-scouting-tool)"}
    if url.startswith(PL):
        headers["Origin"] = "https://www.premierleague.com"
    with urlopen(Request(url, headers=headers), timeout=18) as response:
        data = response.read().decode("utf-8-sig")
    return data if markup else json.loads(data)


def managers(page, clubs):
    def plain(cell):
        cell = re.sub(r"<sup\b[^>]*>.*?</sup>", "", cell, flags=re.I | re.S)
        return " ".join(html.unescape(re.sub("<[^>]+>", "", cell)).split())

    for table in re.findall(r"<table\b[^>]*>(.*?)</table>", page, re.I | re.S):
        headers = [plain(c) for c in re.findall(r"<th\b[^>]*>(.*?)</th>", table, re.I | re.S)]
        if headers[:2] != ["Team", "Manager"]:
            continue
        result = {}
        for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", table, re.I | re.S):
            cells = re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.I | re.S)
            if len(cells) >= 2:
                name = plain(cells[1])
                title = None
                for href, label in re.findall(r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>', cells[1], re.I | re.S):
                    person = plain(label)
                    if person and (name == person or name.startswith(person + " (")):
                        href = html.unescape(href)
                        title = unquote(re.split(r"/wiki/|^\./", href)[-1]).replace("_", " ")
                        break
                result[club_name(plain(cells[0]))] = {"name": name, "article": title}
        if set(result) == set(clubs) and all(m["name"] for m in result.values()):
            return result
    raise ValueError("Incomplete current manager table")


def manager_portraits(current):
    titles = sorted({m["article"] for m in current.values() if m["article"]})
    if not titles:
        return {}
    params = dict(action="query", prop="pageimages", pilicense="free", piprop="thumbnail|name",
                  pithumbsize=160, pilimit="max", redirects=1, titles="|".join(titles), format="json", formatversion=2)
    query = fetch("https://en.wikipedia.org/w/api.php?" + urlencode(params))["query"]
    pages = {p["title"]: p for p in query["pages"]}
    aliases = {r["from"]: r["to"] for r in query.get("normalized", []) + query.get("redirects", [])}
    # Frank's biography currently lacks a lead image. Match by person across club moves.
    photos = {"Thomas Frank (football manager)": {"fotmob": "11238"}}
    for title in titles:
        page = pages.get(aliases.get(title, title), {})
        source = page.get("thumbnail", {}).get("source", "").split("?")[0]
        if urlsplit(source).hostname in ("thumb.wikimedia.org", "upload.wikimedia.org") and "/commons/" in source and page.get("pageimage"):
            photos[title] = {"url": source, "file": page["pageimage"]}
    return photos


def reports(roster, expected):
    if not roster["events"][0]["deadline_time"].startswith("2026-08"):
        raise ValueError("Wrong FPL season")
    mapped = {team["id"]: team["code"] for team in roster["teams"]}
    if set(mapped.values()) != set(expected) or {p["team"] for p in roster["elements"]} != set(mapped):
        raise ValueError("Incomplete FPL availability roster")
    result = {code: [] for code in expected}
    for p in roster["elements"]:
        if p["removed"] or p["status"] not in ("d", "i"):
            continue
        result[mapped[p["team"]]].append({
            "id": str(p.get("opta_code") or p.get("code") or "").removeprefix("p"),
            "name": p["known_name"] or (p["first_name"] + " " + p["second_name"]),
            "status": "Doubtful" if p["status"] == "d" else "Out",
            "note": p["news"] or "No further detail reported", "reported": (p["news_added"] or "")[:10],
        })
    return mapped, result


def squad(code):
    data = fetch(f"{PL}/api/v2/competitions/8/seasons/2026/teams/{code}/squad")
    if str(data["team"]["id"]) != str(code) or str(data["id"]["seasonId"]) != "2026":
        raise ValueError("Unexpected squad identity")
    players = [{"id": str(p["id"]), "name": p["name"]["display"], "number": p.get("shirtNum"),
                "position": p["position"]} for p in data["players"]]
    if len({p["id"] for p in players}) != len(players) or len(players) < 11:
        raise ValueError("Incomplete squad")
    return players


def standings(clubs):
    data = fetch(f"{PL}/api/v5/competitions/8/seasons/2026/standings?live=false")
    if data["season"]["id"] != "2026" or data["competition"]["id"] != "8" or data["live"] is not False:
        raise ValueError("Unexpected standings season, competition or live status")
    rows = []
    for entry in data["tables"][0]["entries"]:
        row = {key: entry["overall"][key] for key in (
            "position", "played", "won", "drawn", "lost", "goalsFor", "goalsAgainst", "points")}
        if any(type(v) is not int or (v < 0 and k != "points") for k, v in row.items()):
            raise ValueError("Invalid standings totals")
        if row["played"] != row["won"] + row["drawn"] + row["lost"] or row["played"] > 38:
            raise ValueError("Inconsistent games played")
        rows.append(dict(row, code=int(entry["team"]["id"])))
    if len(rows) != 20 or {row["code"] for row in rows} != set(clubs):
        raise ValueError("Incomplete standings")
    if any(not 1 <= row["position"] <= 20 for row in rows):
        raise ValueError("Invalid league rank")
    if sum(r["goalsFor"] - r["goalsAgainst"] for r in rows) or sum(r["won"] - r["lost"] for r in rows):
        raise ValueError("Unbalanced league totals")
    week = data["matchweek"]
    if type(week) is not int or not 0 <= week <= 38:
        raise ValueError("Invalid matchweek")
    return {"matchweek": week, "rows": sorted(rows, key=lambda row: row["position"])}


def team_sheet(side):
    players = {str(p["id"]): p for p in side["players"]}
    shape = side["formation"]
    rows = [[str(pid) for pid in row] for row in shape["lineup"]]
    ids = [pid for row in rows for pid in row]
    if len(ids) != 11 or len(set(ids)) != 11 or len(rows[0]) != 1 or not set(ids) <= players.keys():
        raise ValueError("Incomplete starting XI")
    if [len(row) for row in rows[1:]] != [int(n) for n in shape["formation"].split("-")]:
        raise ValueError("Formation and team sheet disagree")
    def marker(pid):
        p = players[pid]
        full = p.get("knownName") or (p["firstName"] + " " + p["lastName"]).strip()
        return {"id": pid, "name": full, "label": p.get("knownName") or p["lastName"] or full,
                "number": p.get("shirtNum"), "captain": bool(p.get("isCaptain"))}
    # The provider orders each row from the team's right to its left. GK is at the foot of our pitch.
    return {"formation": shape["formation"], "rows": [[marker(pid) for pid in reversed(row)] for row in rows]}


def recent_fixtures(fixtures, team_codes, previous):
    # FPL often leaves finished false until fantasy points are settled.
    by_team = defaultdict(list)
    for f in fixtures:
        if not full_time(f):
            continue
        if not "2026-08" <= f["kickoff_time"][:7] <= "2027-06":
            raise ValueError("Wrong fixture season")
        if not all(type(f[k]) is int and f[k] >= 0 for k in ("team_h_score", "team_a_score")):
            raise ValueError("Invalid full-time scores")
        if f["team_h"] == f["team_a"]:
            raise ValueError("Invalid opponents")
        for team in ("team_h", "team_a"):
            by_team[team_codes[f[team]]].append(f)
    for code, club in previous.items():
        games = by_team[code]
        games.sort(key=lambda f: f["kickoff_time"], reverse=True)
        ids = {str(f["code"]) for f in games}
        if len(ids) != len(games) or any(m["id"] not in ids for m in club.get("form", [])):
            raise ValueError("Incomplete or duplicate fixture feed")
        del games[MATCH_COUNT:]
    return by_team


def final_whistles(completed, saved):
    """Record the actual finish order, including games with identical kickoffs."""
    times = {}
    for game in completed:
        mid = str(game["code"])
        if mid in saved:
            times[mid] = saved[mid]
            continue
        try:
            events = fetch(f"{PL}/api/v1/matches/{mid}/timeline")
            end = next((e["isoTimestampUtc"] for e in reversed(events)
                        if e.get("eventType") == "SECOND_HALF_END"), None)
            if end:
                elapsed = datetime.fromisoformat(end) - datetime.fromisoformat(game["kickoff_time"])
                if 90 * 60 <= elapsed.total_seconds() < 6 * 3600:
                    times[mid] = end
        except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
            print(f"Final whistle for {mid} pending: {exc}")
        sleep(.5)
    return times


def refresh(results_only=False, archive=False):
    previous = json.loads(OUTPUT.read_text(encoding="utf8")) if OUTPUT.exists() else {}
    clubs = {c["code"]: c.copy() for c in previous.get("clubs", [])}
    season = json.loads((BASE / "dist/season-v1.json").read_text(encoding="utf8"))
    for player in season["players"]:
        clubs.setdefault(player["clubCode"], {"code": player["clubCode"], "name": player["club"], "matches": []})
    if season["season"] != SEASON or len(clubs) != 20:
        raise ValueError("Invalid club directory")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    verified = now[:10]
    problems = []

    def attempt(label, operation):
        try:
            return operation()
        except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
            problems.append(f"{label}: {exc}")
            return None

    table = current = availability = None
    if not results_only:
        current = attempt("Managers", lambda: managers(fetch(PERSONNEL, markup=True), [c["name"] for c in clubs.values()]))
        availability = attempt("FPL availability", lambda: reports(fetch(f"{FPL}/bootstrap-static/"), clubs))
    photos = attempt("Manager portraits", lambda: manager_portraits(current)) if current else None
    for code, c in ([] if results_only else clubs.items()):
        if current:
            manager = dict(current[c["name"]], verified=verified)
            old = c.get("manager", {})
            photo = (photos or {}).get(manager["article"])
            if photos is None and manager["article"] and old.get("article") == manager["article"]:
                photo = old.get("photo")
            if photo:
                manager["photo"] = photo
            c["manager"] = manager
        if availability:
            c["medical"] = {"players": availability[1][code], "verified": verified}
        members = attempt(f"Squad {code}", lambda: squad(code))
        if members:
            c["squad"] = {"players": members, "verified": verified}

    # FPL fixture team IDs are stable for the season, including during a roster outage.
    team_codes = availability[0] if availability else TEAM_CODES
    fixtures = attempt("Fixture source", lambda: fetch(f"{FPL}/fixtures/"))
    schedule = attempt("Fixtures", lambda: recent_fixtures(fixtures, team_codes, clubs)) if fixtures else None
    if not results_only or schedule:
        table = attempt("Standings", lambda: standings(clubs))
    details = dict(previous.get("matchReports", {}))
    sources = dict(previous.get("matchSources", {}))
    if archive and schedule:
        # Home and away identify one fixture per league season, even after rescheduling.
        lookup = {(team_codes[f["team_h"]],team_codes[f["team_a"]]):str(f["code"]) for f in fixtures}
        for week in range(1,39):
            index = attempt(f"Report index GW{week}", lambda: fixture_index(week))
            for (h,a,_), source in (index or {}).items():
                if (h,a) in lookup:
                    sources[lookup[h,a]] = source
            sleep(.35)
        print(f"Linked {len(sources)} match pages", flush=True)
    indices, tried = {}, set()
    fetched = {}
    for code, recent in (schedule or {}).items():
        c = clubs[code]
        sheets = {m["id"]: m for m in c["matches"]}
        c["form"] = []
        for i, f in enumerate(recent):
            mid = str(f["code"])
            h, a = (team_codes[f[k]] for k in ("team_h", "team_a"))
            date = f["kickoff_time"][:10]
            scores = [f["team_h_score"], f["team_a_score"]]
            c["form"].append(dict(id=mid, date=date, home=h, away=a, scores=scores))
            if mid not in tried and (details.get(mid, {}).get("version") != 2 or details[mid].get("scores") != scores or
                                     not results_only and i == 0 and details[mid].get("checked") != verified):
                tried.add(mid)
                week = f["event"]
                report_id = sources.get(mid)
                if not report_id:
                    if week not in indices:
                        indices[week] = attempt(f"Report index GW{week}", lambda: fixture_index(week)) or {}
                    report_id = indices[week].get((h, a, date))
                    if report_id:
                        sources[mid] = report_id
                report = attempt(f"Report {mid}", lambda: match_report(report_id, date, scores)) if report_id else None
                if report:
                    details[mid] = dict(report, scores=scores, checked=verified)
                elif mid in details and details[mid].get("scores") != scores:
                    del details[mid]
            if (i or results_only) and mid in sheets:
                continue
            if mid not in fetched:
                fetched[mid] = attempt(f"Match {mid}", lambda: fetch(f"{PL}/api/v3/matches/{mid}/lineups"))
            if not fetched[mid]:
                continue
            home = code == team_codes[f["team_h"]]
            side = fetched[mid].get("home_team" if home else "away_team", {})
            if str(side.get("teamId")) != str(code):
                problems.append(f"Wrong or missing team in match {mid}")
                continue
            sheet = attempt(f"Team sheet {code}/{mid}", lambda: team_sheet(side))
            if sheet:
                other = team_codes[f["team_a" if home else "team_h"]]
                sheets[mid] = dict(sheet, id=mid, date=f["kickoff_time"][:10], home=home, opponent=clubs[other]["name"])
        c["matches"] = sorted(sheets.values(), key=lambda m: (m["date"], m["id"]), reverse=True)[:MATCH_COUNT]

    if schedule:
        for f in fixtures:
            mid = str(f["code"])
            if not full_time(f) or mid in tried:
                continue
            scores = [f["team_h_score"],f["team_a_score"]]
            if mid in details and details[mid].get("scores") == scores:
                continue
            details.pop(mid, None)
            if mid in sources and (archive or not results_only):
                report = attempt(f"Archive {mid}", lambda: match_report(sources[mid], f["kickoff_time"][:10], scores))
                if report:
                    details[mid] = dict(report, scores=scores, checked=verified)
                sleep(.8)
    for msg in problems:
        print("Source warning:", msg)
    ready = sorted(clubs.values(), key=lambda c: c["name"])
    if any(not all(c.get(k) for k in ("manager", "medical", "squad", "matches")) for c in ready):
        raise ValueError("Initial feed needs a verified squad, lineup, manager and medical report for every club")
    result = dict(schema=1, season=SEASON, clubs=ready, fplTeams={str(k): v for k, v in team_codes.items()})
    # Bundle the schedule for offline use. In-play status and scores require a fresh check.
    if schedule and len(fixtures) == 380 and len({f["code"] for f in fixtures}) == 380:
        fields = ("code", "event", "team_h", "team_a", "kickoff_time", "provisional_start_time")
        result["upcoming"] = [{k: f.get(k) for k in fields} for f in fixtures if not full_time(f)]
        result["completed"] = [{k:f.get(k) for k in (*fields,"team_h_score","team_a_score")} | {"finished":True}
                               for f in fixtures if full_time(f)]
    elif "upcoming" in previous:
        result["upcoming"] = previous["upcoming"]
        result["completed"] = previous.get("completed", [])
    result["finalWhistles"] = final_whistles(result.get("completed", []), previous.get("finalWhistles", {}))
    result["matchSources"] = sources
    result["matchReports"] = details
    if table:
        result["standings"] = dict(table, verified=verified)
    elif "standings" in previous:
        result["standings"] = previous["standings"]
    old = {k: v for k, v in previous.items() if k != "published"}
    if result != old:
        result["published"] = now
        temp = OUTPUT.with_suffix(".tmp")
        temp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
        temp.replace(OUTPUT)
        print("Updated club feed")
    if problems:
        raise SystemExit("Some sources could not refresh; retained prior verified data for affected sections.")


if __name__ == "__main__":
    refresh(results_only="--results-only" in sys.argv, archive="--archive" in sys.argv)
