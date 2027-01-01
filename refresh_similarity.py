"""Build the player similarity feed for all five leagues: static/leagues/similarity-v1.json.

refresh_league.py saves every appearance outside England. This script does the same for the Premier League from the same
public match pages, each read once. calibrate_similarity.py makes the saved history and model that it starts from.
"""
import argparse
import json
from datetime import datetime, timezone

import numpy as np

import similarity as sim
from refresh_league import (BASE, COLUMNS, LEAGUES, SITE, appearances, match_page, page_props, publish, read_rows,
                            schedule, write_rows)
from season import SEASON

OUTPUT = BASE / "static" / "leagues" / "similarity-v1.json"
HOME = SEASON["leagues"][0]
AREAS = ("Finishing", "Creating", "Carrying", "Passing", "Defending", "Duels")
KEEPER_AREAS = ("Shot stopping", "Crosses", "Sweeping", "Short passing", "Long passing")


def refresh_home(limit, load=page_props, read=match_page):
    """Add the Premier League's newly finished matches. A source problem keeps what is saved."""
    path = BASE / "leagues" / HOME["id"] / "appearances.csv"
    rows, problems = read_rows(path), []
    saved = {r["match"] for r in rows}
    try:
        finals = [f for f in schedule(load(f"{SITE}/leagues/{HOME['fotmob']}/overview"), HOME)[0] if f.get("finished")]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return rows, [f"Premier League results: {exc!r}"]
    for f in finals:
        if str(f["code"]) in saved:
            continue
        if limit <= 0:
            problems.append("More Premier League matches remain for the next run")
            break
        limit -= 1
        try:
            page = read(f["code"])
            if int(page["general"]["leagueId"]) != HOME["fotmob"]:
                raise ValueError("Report is for another competition")
            rows += [{k: str(v) for k, v in r.items()} for r in appearances(page, f)]
        except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
            problems.append(f"Match {f['code']}: {exc!r}")
    rows.sort(key=lambda r: (r["date"], int(r["match"])))
    write_rows(path, rows, COLUMNS)
    return rows, problems


def read_history():
    rows = read_rows(BASE / "similarity" / "history.csv")
    return [dict(r, **{k: float(r[k]) for k in sim.NUMBERS}) for r in rows]


def build_feed(leagues, history, model, snapshots, colours=None):
    """Every rated player's profile, with the facts the finder filters on."""
    until = max(np.datetime64(r["date"]) for rows in leagues.values() for r in rows)
    seasons, averages, active = [], [], {}
    for league, rows in leagues.items():
        season, average = sim.totals(rows, until)
        seasons.append((season, 1))
        averages.append(average)
        for pid, p in season.items():
            active.setdefault(pid, []).append((p["minutes"], league))
    through = max(np.datetime64(r["date"]) for r in history)
    age = .5 ** ((until - through).astype(int) / sim.HALF_LIFE)
    for league in {r["league"] for r in history}:
        # Last season's minutes count towards the sample, but are not this season's minutes.
        seasons.append(({r["player"]: {k: r[k] for k in (*sim.TEXT, *sim.NUMBERS)} | {"minutes": 0}
                         for r in history if r["league"] == league}, age))
    people = {pid: p for pid, p in sim.combine(*seasons).items() if pid in active}
    usual = {c: float(np.mean([a[c] for a in averages])) for c in sim.COUNTS}

    strength = model["strength"]
    levels = {pid: sim.level(p, sum(m * strength[name] for m, name in active[pid]) / sum(m for m, _ in active[pid]))
              for pid, p in people.items()}
    known = {}
    for league, snapshot in snapshots.items():
        for p in snapshot["players"]:
            known[league, p["kit"]] = p
    pools, players = {}, []
    for pool, (ids, table) in sim.profiles(people).items():
        keys = sim.features(pool)
        mean, deviation = table.mean(0), table.std(0) + 1e-9
        z = sim.standardise(table, (mean, deviation))
        info = sim.KEEPER if pool == "GK" else {**sim.OUTFIELD, **sim.SHARES}
        metrics = []
        for i, key in enumerate(keys):
            if key in sim.PLACE:
                metrics.append({"key": key, "group": "Position", "label": key.title(), "hidden": True})
                continue
            share = key in sim.SHARES
            factor = usual[info[key][2]] / usual[info[key][3]] if share else 1 if key in sim.SIGNED else usual[key]
            metrics.append({"key": key, "label": info[key][0], "group": info[key][1], "mean": round(float(mean[i]), 4),
                            "sd": round(float(deviation[i]), 4), "factor": round(factor, 4),
                            **({"percent": key != "shot_quality"} if share else {"root": key not in sim.SIGNED}),
                            **({"hidden": True} if key in sim.HIDDEN else {}),
                            **({"neutral": True} if key in sim.NEUTRAL else {})})
        pools[pool] = {**model["pools"][pool], "metrics": metrics, "areas": KEEPER_AREAS if pool == "GK" else AREAS}
        # A level is a place among everyone with the same position in the five leagues.
        ranked = {pos: sorted(levels[p] for p in ids if people[p]["pos"] == pos) for pos in sim.POOLS}
        for pid, row, raw in zip(ids, z, table):
            p = people[pid]
            place = dict(zip(keys, raw))
            order = ranked[p["pos"]]
            shared = {"fotmob": pid, "pool": pool, "pos": p["pos"], "role": sim.role(pool, [place.get(k) for k in sim.PLACE]),
                      "minutes": int(p["minutes"]), "weightedMinutes": round(p["weight"]),
                      "confidence": "Low sample" if p["weight"] < 600 else "Moderate sample" if p["weight"] < 1200 else "Larger sample",
                      # Past ratings say almost nothing about a keeper's next ones.
                      "level": None if pool == "GK" else max(1, min(99, round(100 * np.searchsorted(order, levels[pid]) / len(order)))),
                      "z": [round(float(v) * 100) for v in row]}
            for league in leagues:
                s = known.get((league, p["opta"] if league == HOME["id"] else pid))
                if s:
                    players.append({**{k: s[k] for k in ("id", "name", "club", "clubCode", "kit", "age", "value", "contract",
                                                         "status", "style")}, "league": league, **shared})
    return {"schema": 1, "season": SEASON["label"], "through": str(until), "pools": pools, "strength": strength,
            "tests": model["tests"], "movers": model["movers"], "colours": colours or {},
            "players": sorted(players, key=lambda p: (p["league"], int(p["id"])))}


def main(limit, every):
    rows, problems = refresh_home(limit)
    for problem in problems:
        print(f"::warning::{problem}")
    leagues = {name: read_rows(BASE / "leagues" / name / "appearances.csv") if name != HOME["id"] else rows for name in LEAGUES}
    if OUTPUT.exists():
        # The feed is large, so a busy afternoon is published in a few steps.
        saved = json.loads(OUTPUT.read_text(encoding="utf-8"))
        age = datetime.now(timezone.utc) - datetime.fromisoformat(saved["published"])
        if saved["season"] == SEASON["label"] and age.total_seconds() < every * 3600:
            print("Similarity feed is recent")
            return
    model = json.loads((BASE / "similarity" / "model.json").read_text(encoding="utf-8"))
    snapshots = {name: json.loads((BASE / ("dist" if name == HOME["id"] else f"static/leagues/{name}") / "season-v1.json")
                                  .read_text(encoding="utf-8")) for name in LEAGUES}
    clubs = [c for name in LEAGUES if name != HOME["id"] for c in json.loads(
        (BASE / "static" / "leagues" / name / "clubs-v1.json").read_text(encoding="utf-8"))["clubs"]]
    feed = build_feed(leagues, read_history(), model, snapshots, {str(c["code"]): c["color"] for c in clubs if c.get("color")})
    if len(feed["players"]) < 800:
        raise ValueError(f"Only {len(feed['players'])} players have a profile")
    print("Updated similarity feed" if publish(OUTPUT, feed) else "Similarity feed unchanged")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reports", type=int, default=40, help="Most match pages to read in one run")
    parser.add_argument("--every", type=float, default=3, help="Hours between published feeds")
    args = parser.parse_args()
    main(args.reports, args.every)
