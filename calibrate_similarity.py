"""Once a year: save last season's profiles for every league and learn how to compare players.

Reads each of last season's match pages once, and shares its folder with calibrate_profiles.py --league. The comparison itself is
learned only after this season has enough matches, by looking for the same players in both seasons. Until then the
saved model stays in use, so run this again in winter.
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

import similarity as sim
from refresh_league import BASE, LEAGUES, SITE, appearances, match_page, page_props, read_rows, write_rows
from season import SEASON

FOLDER = BASE / "similarity"
HISTORY = ["league", "player", *sim.TEXT, *sim.NUMBERS]


def last_season(league, folder):
    """Every appearance of last season."""
    folder.mkdir(parents=True, exist_ok=True)
    year = int(SEASON["id"]) - 1
    page = page_props(f"{SITE}/leagues/{league['fotmob']}/overview?season={year}-{year + 1}")
    if page["details"]["selectedSeason"] != f"{year}/{year + 1}":
        raise ValueError("Last season is not published")
    rows, count = [], 0
    for m in page["fixtures"]["allMatches"]:
        if not m["status"].get("finished") or m["status"].get("cancelled"):
            continue
        scores = [int(n) for n in m["status"]["scoreStr"].split("-")]
        game = {"code": int(m["id"]), "event": int(m["round"]), "team_h": int(m["home"]["id"]),
                "team_a": int(m["away"]["id"]), "team_h_score": scores[0], "team_a_score": scores[1],
                "kickoff_time": m["status"]["utcTime"]}
        try:
            rows += [{k: str(v) for k, v in r.items()} for r in appearances(match_page(m["id"], folder), game)]
            count += 1
        except (ValueError, KeyError, TypeError) as exc:
            print(f"Skipped {m['id']}: {exc!r}")
    if count < 300:
        raise ValueError(f"Expected a full season, saw {count} matches")
    return rows


def season_profiles(leagues, until, choose=lambda r: True):
    parts = []
    for league, rows in leagues.items():
        season, _ = sim.totals([r for r in rows if choose(r)], until)
        for p in season.values():
            p["league"] = league
        parts.append(season)
    return parts


def merge(parts):
    """One entry per player, keeping the league where they played most."""
    people = sim.combine(*[(p, 1) for p in parts])
    for pid, total in people.items():
        total["league"] = max((p[pid] for p in parts if pid in p), key=lambda p: p["minutes"])["league"]
    return people


def halves(leagues):
    """Split each club's matches into alternate halves, so both see the same coach, form and opponents."""
    half = {}
    for rows in leagues.values():
        played = defaultdict(set)
        for r in rows:
            played[r["team"]].add((r["date"], r["match"]))
        for team, games in played.items():
            half.update({(team, match): i % 2 for i, (_, match) in enumerate(sorted(games))})
    return half


def paired(a, b, pool, choose=lambda pid: True):
    """The same players in two sets of profiles, each on its own scale."""
    (left, x), (right, y) = a[pool], b[pool]
    x, y, place = sim.standardise(x), sim.standardise(y), {p: i for i, p in enumerate(right)}
    both = [(i, place[p]) for i, p in enumerate(left) if p in place and choose(p)]
    i, j = zip(*both)
    return x[list(i)], y[list(j)]


def recognised(a, b, pool, matrix, choose, groups):
    """How often a player is among the five closest to their own profile in another set of matches."""
    (left, x), (right, y) = a[pool], b[pool]
    d, place = sim.distances(sim.standardise(x), sim.standardise(y), matrix), {p: i for i, p in enumerate(right)}
    found = defaultdict(list)
    for i, p in enumerate(left):
        if p in place and choose(p):
            for name, members in groups.items():
                if p in members:
                    found[name].append(int((d[i] < d[i, place[p]]).sum()) < 5)
    return found


def build_model(before, now):
    until_before = max(np.datetime64(r["date"]) for rows in before.values() for r in rows)
    until = max(np.datetime64(r["date"]) for rows in now.values() for r in rows)
    half = halves(before)
    sides = [merge(season_profiles(before, until_before, lambda r, s=s: half[r["team"], r["match"]] == s)) for s in (0, 1)]
    old, new = merge(season_profiles(before, until_before)), merge(season_profiles(now, until))
    small = [sim.profiles(s) for s in sides]
    first, second = (sim.profiles(s, 450) for s in sides)
    past, present = sim.profiles(old, 800), sim.profiles(new, 550)
    strength, movers = sim.league_strength(old, new, list(LEAGUES))
    same = {p for p in old if p in new}
    groups = {"sameClub": {p for p in same if old[p]["team"] == new[p]["team"]},
              "newClub": {p for p in same if old[p]["team"] != new[p]["team"]}}
    pools, tests = {}, defaultdict(list)
    for pool in present:
        # Learn from half of the players, test on the others, then learn from everyone for the published model.
        for fold in (0, 1):
            other = lambda p, f=fold: int(p) % 2 == f
            matrix = sim.learn([paired(first, second, pool, other), paired(past, present, pool, other)])
            if pool != "GK":
                sample = lambda p: min(s[p]["weight"] for s in sides)
                sizes = {"sample" + str(low): {p for p in sides[0] if p in sides[1] and low <= sample(p) < high}
                         for low, high in ((300, 600), (600, 900), (900, 9999))}
                for name, hits in recognised(*small, pool, matrix, lambda p, f=fold: int(p) % 2 != f, sizes).items():
                    tests[name] += hits
            for name, hits in recognised(past, present, pool, matrix, lambda p, f=fold: int(p) % 2 != f, groups).items():
                tests[name if pool != "GK" else "keepers"] += hits
        matrix = sim.learn([paired(first, second, pool), paired(past, present, pool)])
        matrix /= np.trace(matrix) / len(matrix)
        x, y = paired(past, present, pool)
        table = sim.standardise(present[pool][1])
        apart = sim.distances(table, table, matrix)[np.triu_indices(len(table), 1)]
        size, power = sim.score_curve(np.sqrt(np.einsum("ij,jk,ik->i", *(lambda d: (d, matrix, d))(
            np.clip(x, -sim.CLIP, sim.CLIP) - np.clip(y, -sim.CLIP, sim.CLIP)))), apart)
        pools[pool] = {"matrix": [[round(float(v), 3) for v in row] for row in matrix], "size": round(size, 4), "power": round(power, 4)}
    return {"season": SEASON["label"], "through": str(until), "strength": strength, "movers": movers, "pools": pools,
            "tests": {k: {"players": len(v), "top5": round(sum(v) / len(v), 3)} for k, v in tests.items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache_dir", type=Path, help="Folder for last season's match pages")
    args = parser.parse_args()
    before = {name: last_season(league, args.cache_dir) for name, league in LEAGUES.items()}
    until = max(np.datetime64(r["date"]) for rows in before.values() for r in rows)
    saved = []
    for name, rows in before.items():
        season, _ = sim.totals(rows, until)
        saved += [dict(p, league=name, player=pid) for pid, p in sorted(season.items(), key=lambda x: int(x[0]))]
    saved = [{k: round(r[k], 3) if isinstance(r[k], float) else r[k] for k in HISTORY} for r in saved]
    write_rows(FOLDER / "history.csv", saved, HISTORY)
    print(f"Saved {len(saved)} profiles through {until}")
    now = {name: read_rows(BASE / "leagues" / name / "appearances.csv") for name in LEAGUES}
    if min(len({r["match"] for r in rows}) for rows in now.values()) < 90:
        print("This season is too short to learn from. Kept the saved model. Run this again in winter.")
    else:
        model = build_model(before, now)
        (FOLDER / "model.json").write_text(json.dumps(model, separators=(",", ":")) + "\n", encoding="utf-8")
        print({k: v for k, v in model.items() if k != "pools"}, {k: (v["size"], v["power"]) for k, v in model["pools"].items()})
