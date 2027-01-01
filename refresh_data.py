"""Build the season squad database from the official roster and published match and market records."""
import argparse
import csv
import io
import json
import math
import html
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from time import sleep

from season import SEASON

BASE = Path(__file__).resolve().parent
FPL = "https://fantasy.premierleague.com/api"
CATALOGUE = SEASON["catalogueUrl"]
MATCHES = SEASON["matchesUrl"] + "/By%20Tournament/Premier%20League"
LEAGUE = f"https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v2/competitions/8/seasons/{SEASON['id']}"
FILE_PREFIX = "touchline-" + SEASON["key"][2:].replace("-", "") + "-"
POSITIONS = {1: "GK", 2: "DF", 3: "MF", 4: "FW"}
CLUB_NAMES = {"Leeds": "Leeds United", "Man City": "Manchester City", "Man Utd": "Manchester United",
              "Spurs": "Tottenham Hotspur", "Brighton": "Brighton and Hove Albion",
              "Newcastle": "Newcastle United", "Nott'm Forest": "Nottingham Forest"}
# Official FPL totals can cover a player even when the match-event supplier has no record.
ACTIONS = {"GK": ("saves", "goals_conceded", "clean_sheets", "gk_accurate_passes", "gk_accurate_long_balls"),
           "DF": ("tackles", "interceptions", "clearances", "blocks", "recoveries", "accurate_passes"),
           "MF": ("accurate_passes", "chances_created", "expected_assists", "interceptions", "tackles", "recoveries"),
           "FW": ("goals_scored", "assists", "expected_goals", "shots_on_target", "chances_created", "successful_dribbles")}
REPORTED = ("accurate_passes", "chances_created", "interceptions", "clearances", "blocks",
            "shots_on_target", "gk_accurate_passes", "gk_accurate_long_balls")


def read_source(folder, name, url):
    if folder:
        return (folder / (FILE_PREFIX + name)).read_text(encoding="utf-8-sig")
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "Touchline-Scouting/1.1"}), timeout=40) as response:
                return response.read().decode("utf-8-sig")
        except (URLError, TimeoutError) as exc:
            if attempt == 2 or isinstance(exc, HTTPError) and exc.code not in (408, 429, 500, 502, 503, 504):
                raise
            sleep(2 ** (attempt + 1))


class AwaitingMatchData(Exception):
    """The next consistent snapshot is not available yet."""


def full_time(f):
    return f.get("finished") is True or (
        f.get("finished_provisional") is True and f.get("started") is True and f.get("minutes") == 90)


def completed_games(fixtures, players):
    played = [f for f in fixtures if full_time(f)]
    # A live roster can include starts from a match still in progress, or lag the final whistle.
    if not played or sum(p["starts"] for p in players) != 22 * len(played):
        raise AwaitingMatchData("Waiting for official player totals to match completed fixtures.")
    if any(f.get("started") and not full_time(f) for f in fixtures):
        raise AwaitingMatchData("The fitted model needs a consistent whole-league snapshot.")
    return played


def csv_rows(text):
    return csv.DictReader(io.StringIO(text))


REGISTER = SEASON["registerUrl"]
# A later one-off export of market values. Set valuesUrl to null while a season has none.
VALUES, VALUES_DATE = SEASON["valuesUrl"], SEASON["valuesDate"]


def normalized(name):
    return "".join(c for c in unicodedata.normalize("NFKD", name.casefold()) if c.isalnum())


def club_name(raw):
    name = raw.removeprefix("AFC ").removesuffix(" AFC").removesuffix(" FC").replace("&", "and").strip()
    return CLUB_NAMES.get(name, name)


def registrations(page, players, records):
    aliases = defaultdict(set)
    for p, record in zip(players, records):
        for name in (record["player"], p["first_name"] + " " + p["second_name"], p["known_name"]):
            if name:
                aliases[record["team"], normalized(name)].add(str(p["id"]))

    def plain(markup):
        return " ".join(html.unescape(re.sub(r"<[^>]*>", "", markup)).split())

    result = []
    heads = list(re.finditer(r"<h[3-6]\b[^>]*>(.*?)</h[3-6]>", page, re.S | re.I))
    for heading, following in zip(heads, heads[1:]):
        club = club_name(plain(heading[1]))
        section = page[heading.end():following.start()]
        if "25 Squad players" not in section:
            continue
        group = None
        for line in re.split(r"<br\s*/?>|</?p\b[^>]*>", section, flags=re.I):
            line = plain(line)
            if not line:
                continue
            if "Squad players" in line:
                group = "Senior"
                continue
            if "U21 players" in line:
                group = "Under-21"
                continue
            if not group:
                continue
            loan = "(loan)" in line.lower()
            name = re.sub(r"\s*\(loan\)|\*", "", line, flags=re.I).strip()
            family, comma, given = name.partition(",")
            display = (given.strip()+" "+family).strip() if comma else name
            keys = [display]
            if given.strip():
                keys.append(given.split()[0] + " " + family)
            ids = set().union(*(aliases[club, normalized(k)] for k in keys))
            result.append(dict(name=display, club=club, group=group, loan=loan,
                               player=next(iter(ids)) if len(ids)==1 else None))
    expected = {r["team"] for r in records}
    for group in ("Senior", "Under-21"):
        if {r["club"] for r in result if r["group"] == group} != expected:
            raise ValueError(f"Incomplete official {group} register.")
    return result


def saved_register(records, error):
    """The last good register, for when the league site refuses the page. Player statistics do not depend on it."""
    path = BASE / "registrations.json"
    # A moved page needs a new address in dist/season.js, so that must still fail.
    if isinstance(error, HTTPError) and error.code in (404, 410) or not path.exists():
        raise error
    register = json.loads(path.read_text(encoding="utf-8"))
    if {r["club"] for r in register} != {r["team"] for r in records}:
        raise error  # Saved for another season's clubs.
    print(f"::warning::Squad register unavailable ({error}). Kept the last good copy.")
    # Registrations belong to a club, so unlink anyone who has since left it.
    clubs = {r["id"].split("-")[0]: r["team"] for r in records}
    return [r if clubs.get(r["player"]) == r["club"] else dict(r, player=None) for r in register]


def market_record(p, profile, market):
    """The player's record at their current club, or their latest one from before a transfer.

    A value describes the player, so it survives a move. A contract belongs to the old club, so it does not.
    """
    if not profile:
        return {}
    current = market.get((p["id"], str(p["team"])))
    if current:
        return current
    earlier = [r for (pid, _), r in market.items()
               if pid == p["id"] and p["birth_date"] and r["dob_tm"] == p["birth_date"]]
    return dict(max(earlier, key=lambda r: r["fetch_date"]), contract_until=None) if earlier else {}


def minutes_agree(a, b):
    return abs(a - b) <= max(10, b * .05)


def dribble_rates(players, read, saved):
    """Forwards' completed dribbles per 90 from the league. The match reports stopped recording them.

    A player keeps their last published rate while the league has no matching record for them.
    """
    rates, error = {}, None
    for p in players:
        pid, minutes = p["id"], p["minutes"]
        if POSITIONS[p["element_type"]] != "FW" or not minutes:
            continue
        rates[pid] = saved.get(pid)
        if error:
            continue
        try:
            stats = json.loads(read(f"league-{p['code']}.json", f"{LEAGUE}/players/{p['code']}/stats"))["stats"]
            played = float(stats["timePlayed"])
        except HTTPError as exc:
            if exc.code != 404:
                error = exc
            continue
        except (OSError, ValueError, KeyError) as exc:
            error = exc  # Do not repeat slow retries for every player.
            continue
        if played and minutes_agree(played, minutes):
            # The league leaves out a statistic the player has never recorded.
            rates[pid] = float(stats.get("successfulDribbles") or 0) * 90 / played
    if error:
        print(f"::warning::League dribble counts unavailable ({error}). Kept the last published rates.")
    return rates


def refresh(folder=None):
    def read(name, url):
        return read_source(folder, name, url)

    roster = json.loads(read("fpl.json", f"{FPL}/bootstrap-static/"))
    fixtures = json.loads(read("fixtures.json", f"{FPL}/fixtures/"))
    if not roster["events"][0]["deadline_time"].startswith(SEASON["firstMonth"]):
        raise ValueError("The FPL roster is for a different season.")
    clubs = {t["id"]: t for t in roster["teams"]}
    players = roster["elements"]
    if len(clubs) != 20 or {p["team"] for p in players} != set(clubs) or len({p["id"] for p in players}) != len(players):
        raise ValueError("Incomplete or duplicate roster.")
    played = completed_games(fixtures, players)
    games = Counter(f[side] for f in played for side in ("team_h","team_a"))
    asof = max(f["kickoff_time"] for f in played)[:10]
    saved_dribbles = {}
    if (BASE / "season.csv").exists():
        with (BASE / "season.csv").open(encoding="utf-8-sig", newline="") as previous:
            old = list(csv.DictReader(previous))
            published = old[0]["asof"] if old else ""
        if asof < published or 22 * len(played) < sum(int(p["starts"]) for p in old):
            raise ValueError(f"Match feed regressed from {published} to {asof}.")
        saved_dribbles = {int(r["id"].split("-")[0]): float(r["s6_val"]) for r in old if r["pos"] == "FW" and r["s6_val"]}
    totals = defaultdict(Counter)
    match_minutes = Counter()
    for gw, expected in sorted(Counter(f["event"] for f in played).items()):
        matches, seen = set(), set()
        try:
            reports = read(f"gw{gw}.csv", f"{MATCHES}/GW{gw}/playermatchstats.csv")
        except HTTPError as exc:
            if exc.code == 404 and gw == max(f["event"] for f in played):
                raise AwaitingMatchData(f"Waiting for GW{gw} reports.") from exc
            raise
        for row in csv_rows(reports):
            mid, pid = row["match_id"], int(row["player_id"])
            if not mid.startswith(SEASON["matchPrefix"]) or (mid, pid) in seen:
                raise ValueError(f"Invalid match record in GW{gw}")
            seen.add((mid, pid))
            matches.add(mid)
            mins = float(row["minutes_played"] or 0)
            if mins:
                match_minutes[pid] += mins
                for key in REPORTED:
                    totals[pid][key] += float(row[key] or 0)
        if len(matches) < expected:
            raise AwaitingMatchData(f"GW{gw} has {len(matches)} of {expected} match reports.")
        if len(matches) != expected:
            raise ValueError(f"GW{gw} has {len(matches)} match reports for {expected} completed fixtures.")
    for key in REPORTED:
        if not any(t[key] for t in totals.values()):
            print(f"::warning::The match reports have no {key} for any player this season.")
    dribbles = dribble_rates(players, read, saved_dribbles)
    profiles = {int(r["player_id"]): r for r in csv_rows(read("players.csv", f"{CATALOGUE}/players.csv"))}
    market = {}
    for r in csv_rows(read("market.csv", f"{CATALOGUE}/market.csv")):
        key = (int(r["player_id"]), r["source_club"])
        if r["fetch_date"] <= asof and (key not in market or market[key]["fetch_date"] < r["fetch_date"]):
            market[key] = r

    value_rows = csv_rows(read("values.csv", VALUES)) if VALUES else []
    exported = {r["player_id"]: r for r in value_rows if r["league"] == "Premier League"}
    named = defaultdict(list)
    for r in exported.values():
        named[club_name(r["club"]), normalized(r["name"])].append(r)

    results = []
    for p in players:
        pid, minutes, pos = p["id"], p["minutes"], POSITIONS[p["element_type"]]
        profile = profiles.get(pid, {})
        if profile and profile["code"] != str(p["code"]):
            raise ValueError(f"Player identity changed for {pid}")
        tm = market_record(p, profile, market)
        dob = p["birth_date"] or tm.get("dob_tm")
        age = round((date.fromisoformat(asof) - date.fromisoformat(dob)).days / 365.2425, 3) if dob else None
        if age is not None and (not 14 <= age <= 50 or tm.get("dob_tm") and tm["dob_tm"] != dob):
            age = None
        club = clubs[p["team"]]
        value = float(tm.get("market_value_eur") or 0) / 1_000_000
        name = tm.get("tm_name") or p["known_name"] or (p["first_name"] + " " + p["second_name"]).strip()
        team = club_name(club["name"])
        lookup_id = tm.get("tm_id") or profile.get("key_transfermarkt")
        newer = exported.get(lookup_id)
        # A Transfermarkt ID and date of birth identify a player who has changed clubs since the export.
        same_person = bool(newer and p["birth_date"] and newer["date_of_birth"] == p["birth_date"])
        if not newer:
            candidates = named[team, normalized(name)]
            if len(candidates) == 1 and candidates[0]["date_of_birth"] == dob:
                newer = candidates[0]
        value_date = tm.get("fetch_date")
        tm_id = tm.get("tm_id")
        if (newer and (club_name(newer["club"]) == team or same_person) and newer["market_value_eur"]
                and (not value_date or value_date <= VALUES_DATE) and asof >= VALUES_DATE):
            value = float(newer["market_value_eur"]) / 1_000_000
            value_date = newer["market_value_date"] or VALUES_DATE
            tm_id = newer["player_id"]
            if not tm:
                name = newer["name"]
        rec = dict(id=f"{pid}-{SEASON['id']}-PL", player=name, alias=p["web_name"], team=CLUB_NAMES.get(club["name"],club["name"]),
                   pos=pos, age=age, minutes=minutes, market_m=value or None, contract_end=tm.get("contract_until"),
                   market_asof=value_date, transfermarkt_id=tm_id, club_code=club["code"],
                   kit_code=p["code"], fotmob_id=profile.get("key_fotmob"), status=p["status"], news=p["news"],
                   asof=asof, gw=max(f["event"] for f in played), club_matches=games[p["team"]],
                   report_minutes=match_minutes[pid])
        for k in ("starts","goals_scored","assists","expected_goals","expected_assists","clean_sheets","saves","recoveries","tackles"):
            rec[k] = p[k]
        for i, key in enumerate(ACTIONS[pos], 1):
            if key in p:
                rate = float(p[key]) * 90 / minutes if minutes else None
            elif key == "successful_dribbles":
                rate = dribbles.get(pid)
            elif minutes and match_minutes[pid] and minutes_agree(match_minutes[pid], minutes):
                rate = totals[pid][key] * 90 / match_minutes[pid]
            else:
                rate = None
            rec[f"s{i}_val"] = round(rate, 3) if rate is not None else None
        rec.setdefault("s6_val", None)
        results.append(rec)
    if not market or not any(r["market_m"] for r in results) or not all(math.isfinite(float(r["minutes"])) for r in results):
        raise ValueError("Missing valuations or invalid season minutes.")
    try:
        register = registrations(read("registrations.html", REGISTER), players, results)
    except (URLError, TimeoutError) as exc:
        register = saved_register(results, exc)
    with NamedTemporaryFile("w", encoding="utf-8", dir=BASE, delete=False) as reg:
        json.dump(register, reg, ensure_ascii=False, separators=(",", ":"))
    Path(reg.name).replace(BASE / "registrations.json")
    with NamedTemporaryFile("w", encoding="utf-8", newline="", dir=BASE, delete=False) as out:
        writer = csv.DictWriter(out, fieldnames=list(results[0]))
        writer.writeheader()
        writer.writerows(results)
    Path(out.name).replace(BASE / "season.csv")
    print(f"{len(results)} players across {len(clubs)} clubs; {len(played)} matches through {asof}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, help=f"Read previously downloaded {FILE_PREFIX}* source files")
    parser.add_argument("--scheduled", action="store_true", help="Wait for the next run when a match or report is pending")
    args = parser.parse_args()
    try:
        refresh(args.source_dir)
    except AwaitingMatchData as exc:
        if not args.scheduled:
            raise SystemExit(str(exc))
        print(f"Refresh deferred: {exc}")
