"""Fit role clusters and held-out values, then produce the static site snapshot."""
from datetime import datetime, timezone
import csv
import json
import math
import statistics
from pathlib import Path
from itertools import permutations

from sklearn.cluster import KMeans
from threadpoolctl import threadpool_limits

from season import SEASON

BASE = Path(__file__).resolve().parent
RIDGE = 8
METRICS = {
    "GK": ["Saves", "Goals conceded", "Clean sheets", "Accurate passes", "Accurate long balls"],
    "DF": ["Tackles", "Interceptions", "Clearances", "Blocks", "Ball recoveries", "Accurate passes"],
    "MF": ["Accurate passes", "Chances created", "Expected assists", "Interceptions", "Tackles", "Ball recoveries"],
    "FW": ["Goals", "Assists", "Expected goals", "Shots on target", "Chances created", "Dribbles won"],
}
# Season totals for the player leaders, kept under their FPL names. Zeros are left out to keep the feed small.
TOTALS = ("expected_goals", "expected_assists", "clean_sheets", "saves", "tackles", "recoveries")
# Each label describes a set of measured actions. Assign names to fitted centroids
# by maximizing the combined mean percentile on these dimensions.
STYLE_AXES = {
    "GK": {"High save volume": [0], "Short distribution": [3], "Long distribution": [4]},
    "DF": {"Box defending": [2, 3], "Ball recovery": [0, 1, 4], "Passing defender": [5]},
    "MF": {"Chance creation": [1, 2], "Ball winning": [3, 4], "Passing and recovery": [0, 5]},
    "FW": {"Shot generation": [0, 2, 3], "Chance creation": [1, 4], "Dribbling forward": [5]},
}


def add_profiles(group):
    axes = STYLE_AXES[group[0]["pos"]]
    for player in group:
        player["percentiles"] = [
            (sum(p["profileRates"][i] < v for p in group) + sum(p["profileRates"][i] == v for p in group) / 2) / len(group)
            for i, v in enumerate(player["profileRates"])
        ]
    with threadpool_limits(limits=1):
        model = KMeans(n_clusters=len(axes), n_init=20, random_state=42).fit([p["percentiles"] for p in group])
    def affinity(labels):
        return sum(statistics.mean(center[i] for i in axes[label])
                   for center, label in zip(model.cluster_centers_, labels))
    labels = max(permutations(axes), key=affinity)
    for player, cluster in zip(group, model.labels_):
        player["style"] = labels[cluster]


def features(player):
    age = player["age"] - 26
    return [age, age * age, math.log(player["minutes"]), *player["profileRates"]]


def fit_predict(training, target):
    """Standardized ridge regression on log value, with an unpenalized intercept."""
    rows = [features(p) for p in training]
    cols = list(zip(*rows))
    means = [statistics.mean(col) for col in cols]
    scales = [statistics.pstdev(col) or 1 for col in cols]

    def transform(row):
        return [(v - m) / s for v, m, s in zip(row, means, scales)]

    x = [transform(row) for row in rows]
    y = [math.log(p["value"]) for p in training]
    intercept = statistics.mean(y)
    columns = list(zip(*x))
    matrix = []
    for i, col in enumerate(columns):
        cross = [sum(a*b for a, b in zip(col, other)) for other in columns]
        cross[i] += RIDGE
        matrix.append(cross + [sum(a*(b-intercept) for a, b in zip(col, y))])
    for i, pivot in enumerate(matrix):
        scale = pivot[i]
        pivot[:] = [v / scale for v in pivot]
        for j, row in enumerate(matrix):
            if i != j:
                factor = row[i]
                row[:] = [v-factor*w for v, w in zip(row, pivot)]
    return math.exp(intercept + sum(r[-1]*v for r, v in zip(matrix, transform(features(target)))))


def adjusted_rate(current, minutes, previous, last_minutes, mean, prior_minutes):
    old_weight = last_minutes / 2 if previous is not None else 0
    return (minutes * current + old_weight * (previous or 0) + prior_minutes * mean) / (minutes + old_weight + prior_minutes)


def build_profiles(players, calibration):
    for pos, labels in METRICS.items():
        group = [p for p in players if p["pos"] == pos]
        means = []
        for i in range(len(labels)):
            observations = [p for p in group if p["minutes"] > 0 and p["stats"][i] is not None]
            exposure = sum(p["minutes"] for p in observations)
            means.append(sum(p["stats"][i] * p["minutes"] for p in observations) / exposure if exposure else None)
        for player in group:
            history = calibration["history"].get(player["kit"])
            if history and history["pos"] != pos:
                history = None
            last_minutes = history["minutes"] if history else 0
            minutes = player["minutes"]
            weighted = minutes + last_minutes / 2
            player.update(previousMinutes=last_minutes, weightedMinutes=weighted, profileRates=None,
                          confidence="Unrated")
            if minutes <= 0 or weighted < 300 or None in player["stats"] or None in means:
                continue
            player["profileRates"] = [
                round(adjusted_rate(v, minutes, history["rates"][i] if history else None, last_minutes,
                                    means[i], calibration["priorMinutes"][pos][i]), 4)
                for i, v in enumerate(player["stats"])]
            player["confidence"] = "Low sample" if weighted < 600 else "Moderate sample" if weighted < 1200 else "Larger sample"
        eligible = [p for p in group if p["profileRates"] is not None]
        if len(eligible) < len(STYLE_AXES[pos]):
            continue
        add_profiles(eligible)
        training = [p for p in eligible if p["value"] and p["age"] is not None]
        for player in eligible:
            peers = [p for p in training if p is not player]
            if player["age"] is not None and len(peers) >= len(labels) + 4:
                player["estimate"] = round(fit_predict(peers, player), 3)


def load_players(source_path=BASE / "season.csv", calibration=None):
    players = []
    with source_path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            minutes = int(row["minutes"])
            pos = row["pos"]
            stats = [float(row[f"s{i}_val"]) if row[f"s{i}_val"] else None for i in range(1, len(METRICS[pos])+1)]
            players.append(dict(id=row["id"].split("-")[0], name=row["player"], alias=row["alias"], club=row["team"],
                                pos=pos, age=float(row["age"]) if row["age"] else None, minutes=minutes,
                                value=float(row["market_m"]) if row["market_m"] else None,
                                contract=row["contract_end"] or None, marketDate=row["market_asof"] or None,
                                kit=row["kit_code"], fotmob=row["fotmob_id"] or None, clubCode=int(row["club_code"]),
                                stats=stats, percentiles=None, estimate=None, style=None, status=row["status"],
                                news=row["news"], asof=row["asof"], gw=int(row["gw"]), clubMatches=int(row["club_matches"]),
                                reportMinutes=float(row["report_minutes"]),
                                starts=int(row["starts"]), goals=int(row["goals_scored"]), assists=int(row["assists"]),
                                totals={k: round(float(row[k]), 2) for k in TOTALS if float(row[k] or 0)}))
    build_profiles(players, calibration or json.loads((BASE / "profile_history.json").read_text(encoding="utf-8")))
    return players


def main():
    assets = BASE / "dist"
    assets.mkdir(exist_ok=True)
    path = assets / "season-v1.json"
    snapshot = dict(schema=1, season=SEASON["label"], players=load_players(),
                    registry=json.loads((BASE / "registrations.json").read_text(encoding="utf-8")))
    snapshot["stability"] = json.loads((BASE / "profile_history.json").read_text(encoding="utf-8"))["validation"]
    previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    previous_time = previous.pop("published", None)
    snapshot["published"] = previous_time if previous_time and previous == snapshot else datetime.now(timezone.utc).isoformat(timespec="seconds")
    payload = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    path.write_text(payload, encoding="utf-8")
    # Local file previews and offline installs can start without fetching JSON.
    bundled = payload.replace("<", r"\u003c")
    (assets / "players.js").write_text("const bundledSnapshot = " + bundled + ";\n", encoding="utf-8")


if __name__ == "__main__":
    main()
