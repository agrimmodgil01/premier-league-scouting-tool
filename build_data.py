"""Fit role clusters and held-out values, then produce the static site snapshot."""
import csv
import json
import math
import statistics
from pathlib import Path
from itertools import permutations

from sklearn.cluster import KMeans
from threadpoolctl import threadpool_limits

BASE = Path(__file__).resolve().parent
RIDGE = 8
METRICS = {
    "GK": ["Saves", "Goals conceded", "Clean sheets", "Accurate passes", "Accurate long balls"],
    "DF": ["Tackles", "Interceptions", "Clearances", "Blocks", "Ball recoveries", "Accurate passes"],
    "MF": ["Accurate passes", "Chances created", "Expected assists", "Interceptions", "Tackles", "Ball recoveries"],
    "FW": ["Goals", "Assists", "Expected goals", "Shots on target", "Big chances created", "Dribbles won"],
}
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
            (sum(p["stats"][i] < v for p in group) + sum(p["stats"][i] == v for p in group) / 2) / len(group)
            for i, v in enumerate(player["stats"])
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
    return [age, age * age, math.log(player["minutes"]), *player["stats"]]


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


def load_players(source_path=BASE / "season.csv"):
    players = []
    # FotMob IDs mapped to Premier League photo codes (Reep Register and 2025/26 FPL roster).
    portrait_ids = json.loads((BASE / "portrait_ids.json").read_text(encoding="utf-8"))
    with source_path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            minutes = int(row["minutes"])
            if minutes < 900 or not row["market_m"] or float(row["market_m"]) <= 0:
                continue
            stats = [float(row[f"s{i}_val"]) for i in range(1, 7)]
            if row["pos"] == "GK":
                stats[2] = round(stats[2] * 90 / minutes, 3)
                stats.pop()  # Team minute share measures workload, not playing style.
            player_id = row["id"].split("-")[0]
            players.append(dict(id=player_id, kitPhotoId=portrait_ids.get(player_id), name=row["player"],
                                club=row["team"], pos=row["pos"], age=float(row["age"]),
                                minutes=minutes, value=float(row["market_m"]), stats=stats,
                                contract=row.get("contract_end") or None))
    for pos in METRICS:
        add_profiles([p for p in players if p["pos"] == pos])
    for player in players:
        peers = [p for p in players if p["pos"] == player["pos"] and p is not player]
        player["estimate"] = round(fit_predict(peers, player), 3)
    return players


def main():
    players = load_players()
    (BASE / "dist").mkdir(exist_ok=True)
    (BASE / "dist" / "players.js").write_text(
        "const players = " + json.dumps(players, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8")


if __name__ == "__main__":
    main()
