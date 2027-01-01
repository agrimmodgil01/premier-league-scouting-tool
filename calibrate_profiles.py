"""Build the frozen history of last season and measure predictive stability on the following season."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import correlation, covariance, median
from urllib.request import urlopen

from refresh_data import ACTIONS, BASE
from season import SEASON

SOURCE = SEASON["previousMatchesUrl"]
THRESHOLDS = (300, 600, 900, 1200)
POSITIONS = {"Goalkeeper": "GK", "Defender": "DF", "Midfielder": "MF", "Forward": "FW"}
FPL = {"saves", "goals_conceded", "clean_sheets", "goals_scored", "assists", "expected_goals",
       "expected_assists", "recoveries", "tackles"}


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def archive(folder, filename, remote):
    path = folder / filename
    if not path.exists():
        with urlopen(SOURCE + "/" + remote, timeout=60) as response:
            path.write_bytes(response.read())
    return read_csv(path)


def read_weeks(folder):
    folder.mkdir(parents=True, exist_ok=True)
    roster = {r["player_id"]: r for r in archive(folder, "players.csv", "players.csv")}
    weeks = defaultdict(list)
    fixtures = set()
    for gw in range(1, 39):
        root = f"By%20Tournament/Premier%20League/GW{gw}/"
        events = defaultdict(Counter)
        seen = set()
        for r in archive(folder, f"gw{gw}.csv", root + "playermatchstats.csv"):
            pid, match = r["player_id"], r["match_id"]
            if (pid, match) in seen or not match.startswith(SEASON["previousMatchPrefix"]):
                raise ValueError(f"Invalid {SEASON['previousLabel']} match row in GW{gw}")
            seen.add((pid, match))
            fixtures.add(match)
            if float(r["minutes_played"] or 0) <= 0:
                continue
            event = events[pid]
            event["event_minutes"] += float(r["minutes_played"])
            for key in set().union(*ACTIONS.values()) - FPL:
                event[key] += float(r[key] or 0)
        for r in archive(folder, f"fpl{gw}.csv", root + "player_gameweek_stats.csv"):
            mins = int(float(r["minutes"] or 0))
            if mins <= 0:
                continue
            pid = r["id"]
            meta = roster[pid]
            pos = POSITIONS[meta["position"]]
            block = Counter(events[pid])
            block["minutes"] = mins
            for key in FPL.intersection(ACTIONS[pos]):
                block[key] = float(r[key] or 0)
            weeks[meta["player_code"], pos].append((gw, block))
    if len(fixtures) != 380:
        raise ValueError(f"Expected all 380 league fixtures, saw {len(fixtures)}")
    # An unrecorded statistic must not become a history of zeros.
    for key in sorted(set().union(*ACTIONS.values()) - FPL):
        if not any(block[key] for blocks in weeks.values() for _, block in blocks):
            raise ValueError(f"The {SEASON['previousLabel']} reports have no {key} for any player.")
    return weeks


def summarize(weeks, pos, limit=None):
    totals = Counter()
    for _, block in weeks:
        totals.update(block)
        if limit and totals["minutes"] >= limit:
            break
    mins, event_mins = totals["minutes"], totals["event_minutes"]
    rates = []
    for key in ACTIONS[pos]:
        denom = mins if key in FPL else event_mins
        covered = key in FPL or abs(event_mins - mins) <= max(10, .05 * mins)
        rates.append(round(90 * totals[key] / denom, 4) if denom and covered else None)
    return dict(minutes=int(mins), rates=rates)


def prior_strength(action, halves, i):
    # Sampling variance of a rate is approximately noise/minutes.
    # Covariance across independent halves estimates between-player variance.
    pairs = [(a["minutes"], b["minutes"], a["rates"][i], b["rates"][i]) for a, b in halves
             if min(a["minutes"], b["minutes"]) >= 300 and None not in (a["rates"][i], b["rates"][i])]
    low, high = 150, 1200
    if action in ("goals_scored", "assists", "expected_goals", "expected_assists"):
        low, high = 600, 1800
    elif action in ("accurate_passes", "gk_accurate_passes", "gk_accurate_long_balls"):
        low, high = 90, 450
    if len(pairs) < 3:
        return high
    variance = covariance([p[2] for p in pairs], [p[3] for p in pairs])
    noise = sum((x-y)**2 for _, _, x, y in pairs) / sum(1/m+1/n for m, n, _, _ in pairs)
    return round(min(high, max(low, noise / variance))) if variance > 0 else high


def build(weeks, source=BASE / "season.csv", destination=BASE / "profile_history.json"):
    history = {code: dict(pos=pos, **summarize(blocks, pos)) for (code, pos), blocks in weeks.items()}
    strengths = {}
    for pos, actions in ACTIONS.items():
        halves = [(summarize([w for w in blocks if w[0] % 2], pos),
                   summarize([w for w in blocks if not w[0] % 2], pos))
                  for (_, group), blocks in weeks.items() if group == pos]
        strengths[pos] = [prior_strength(action, halves, i) for i, action in enumerate(actions)]

    current = read_csv(source)
    scores = {t: defaultdict(list) for t in THRESHOLDS}
    counts = Counter()
    for r in current:
        code, pos = r["kit_code"], r["pos"]
        if int(r["minutes"]) < 300 or (code,pos) not in weeks or history[code]["minutes"] < max(THRESHOLDS):
            continue
        counts[pos] += 1
        predictors = {t: summarize(weeks[code,pos],pos,t)["rates"] for t in THRESHOLDS}
        for i in range(len(ACTIONS[pos])):
            actual = r[f"s{i+1}_val"]
            if not actual or any(v[i] is None for v in predictors.values()):
                continue
            for t in THRESHOLDS:
                scores[t][pos,i].append((predictors[t][i], float(actual)))

    # Compare the same player pairs and the same nonconstant position/stat cells at every threshold.
    by_cell = {}
    for key in scores[300]:
        correlations = []
        for t in THRESHOLDS:
            pairs = scores[t][key]
            if len(pairs) < 10 or min(len(set(col)) for col in zip(*pairs)) < 2:
                break
            x, y = zip(*pairs)
            correlations.append(correlation(x, y))
        if len(correlations) == len(THRESHOLDS):
            by_cell[key] = correlations
    if by_cell:
        stability = [median(cell[i] for cell in by_cell.values()) for i in range(len(THRESHOLDS))]
        # Choose the lowest threshold within 0.03 Pearson r of the best tested.
        default = next(t for t, r in zip(THRESHOLDS, stability) if r >= max(stability)-.03)
        report = dict(asof=current[0]["asof"], matched=dict(counts), cells=len(by_cell), default=default,
                      medianR={t:round(r,4) for t,r in zip(THRESHOLDS,stability)},
                      byMetric={pos+"."+ACTIONS[pos][i]: [round(v,4) for v in values] for (pos,i),values in sorted(by_cell.items())})
    else:
        # Too few minutes this season to compare yet. Keep the last measured thresholds.
        saved = destination if destination.exists() else BASE / "profile_history.json"
        report = json.loads(saved.read_text(encoding="utf-8"))["validation"]
    output = dict(history=history, priorMinutes=strengths, validation=report)
    destination.write_text(json.dumps(output, ensure_ascii=False, separators=(",",":"),allow_nan=False),encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k!="byMetric"}))
    print("Prior minutes", strengths)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache_dir", type=Path, help="Directory for last season's downloaded reports")
    parser.add_argument("--league", help="A league from dist/season.js. The default is the Premier League")
    args = parser.parse_args()
    if args.league:
        from refresh_league import LEAGUES, previous_weeks
        folder = BASE / "leagues" / args.league
        folder.mkdir(parents=True, exist_ok=True)
        build(previous_weeks(LEAGUES[args.league], args.cache_dir), folder / "season.csv", folder / "profile_history.json")
    else:
        build(read_weeks(args.cache_dir))
