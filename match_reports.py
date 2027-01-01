"""Compact full-time reports from public FotMob match pages, linked by league fixture."""
import csv
import json
import re
from datetime import datetime
from urllib.request import Request, urlopen

from refresh_data import MATCHES

STAT_KEYS = {"BallPossesion": "Possession (%)", "expected_goals": "Expected goals", "total_shots": "Shots",
             "ShotsOnTarget": "Shots on target", "corners": "Corners", "fouls": "Fouls committed",
             "yellow_cards": "Yellow cards", "red_cards": "Red cards"}


def read(url):
    request = Request(url, headers={"User-Agent": "Touchline-Scouting/1.7"})
    with urlopen(request, timeout=25) as response:
        return response.read().decode("utf-8-sig")


def fixture_index(week):
    rows = csv.DictReader(read(f"{MATCHES}/GW{int(week)}/fixtures.csv").splitlines())
    return {(int(float(r["home_team"])), int(float(r["away_team"])), r["kickoff_time"][:10]):
            str(int(float(r["fotmob_id"]))) for r in rows if r.get("fotmob_id") and r["fotmob_id"] != "nan"}


def page_props(url):
    """The data behind a public FotMob page."""
    found = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', read(url), re.S)
    if not found:
        raise ValueError("Page data not published")
    return json.loads(found[1])["props"]["pageProps"]


def team_lineup(side, player_stats, changes, own_ids=False):
    def player(p):
        blocks = player_stats.get(str(p["id"]), {}).get("stats", [])
        fouls = next((s["stat"].get("value") for b in blocks for s in b["stats"].values()
                      if s.get("key") == "fouls"), None)
        pid = str(p["id"])
        return {"name": p["name"], "fotmob": pid, "opta": pid if own_ids else str(player_stats.get(pid, {}).get("optaId") or ""),
                **changes.get(pid, {}), "number": p.get("shirtNumber"), "rating": (p.get("performance") or {}).get("rating"),
                "captain": bool(p.get("isCaptain")), "fouls": fouls}
    starters = side["starters"]
    sizes = [1] + list(map(int, side["formation"].split("-")))
    if len(starters) != 11 or sum(sizes) != 11:
        raise ValueError("Incomplete starting XI")
    rows, start = [], 0
    for size in sizes:
        rows.append([player(p) for p in reversed(starters[start:start+size])])
        start += size
    return {"formation": side["formation"], "rows": rows, "bench": [player(p) for p in side["subs"]]}


def match_report(mid, date, scores):
    return build_report(page_props(f"https://www.fotmob.com/match/{int(mid)}"), mid, date, scores)


def build_report(p, mid, date, scores, own_ids=False):
    """A compact report. Leagues without Opta player codes identify players by their FotMob ID instead."""
    general, content = p["general"], p["content"]
    day = datetime.strptime(general["matchTimeUTC"], "%a, %b %d, %Y, %H:%M UTC").date().isoformat()
    if str(general["matchId"]) != mid or day != date or [int(t["score"]) for t in p["header"]["teams"]] != scores:
        raise ValueError("Report does not match the completed fixture")
    stats = {}
    for group in content["stats"]["Periods"]["All"]["stats"]:
        for s in group["stats"]:
            if s["key"] in STAT_KEYS and len(s["stats"]) == 2:
                stats[STAT_KEYS[s["key"]]] = s["stats"]
    events = []
    changes = {}
    for e in content["matchFacts"]["events"]["events"]:
        kind = e["type"]
        if kind not in ("Goal", "Card", "Substitution", "MissedPenalty", "VAR"):
            continue
        detail = e.get("nameStr") or (e.get("player") or {}).get("name") or ""
        minute = str(e["time"]) + ("+"+str(e["overloadTime"]) if e.get("overloadTime") else "")
        if kind == "Substitution":
            on, off = e["swap"]
            changes.setdefault(str(on["id"]), {})["subOn"] = minute
            changes.setdefault(str(off["id"]), {})["subOff"] = minute
            detail = f'{on["name"]} on · {off["name"]} off'
        elif kind == "Card":
            kind = {"Yellow":"Yellow card", "Red":"Red card", "YellowRed":"Second yellow card"}.get(e.get("card"), e.get("card") or "Card")
        elif kind == "Goal":
            kind = "Own goal" if e.get("ownGoal") else "Goal"
            if e.get("goalDescription"):
                detail += " · " + e["goalDescription"]
            if e.get("assistStr"):
                detail += " · " + e["assistStr"]
        elif kind == "MissedPenalty":
            kind = "Missed penalty"
        events.append({"time": minute, "home": e.get("isHome"), "kind": kind, "detail": detail})
    player_stats = content.get("playerStats") or {}
    return {"source": mid, "version": 2, "home": team_lineup(content["lineup"]["homeTeam"], player_stats, changes, own_ids),
            "away": team_lineup(content["lineup"]["awayTeam"], player_stats, changes, own_ids), "events": events, "stats": stats}
