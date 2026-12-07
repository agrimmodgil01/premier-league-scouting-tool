"""Refresh the fixed 2025/26 cohort and join a season-end contract snapshot."""
import argparse
import csv
import gzip
import io
import math
import unicodedata
from collections import defaultdict
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

BASE = Path(__file__).resolve().parent
PERFORMANCE = "https://raw.githubusercontent.com/shubhs1111/player-value-analyzer/main/dashboard_v2/players.csv"
CONTRACTS = "https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/players.csv.gz"
STATS = [f"s{i}_val" for i in range(1, 7)]
FIELDS = ["id", "player", "team", "pos", "age", "minutes", "market_m", *STATS]


def read_input(path, url):
    if path:
        return Path(path).read_bytes()
    with urlopen(url, timeout=90) as response:
        return response.read()


def normalize(text):
    text = unicodedata.normalize("NFKD", text.casefold().replace("&", "and"))
    return "".join(c for c in text if c.isalnum())


def club_key(name):
    words = [w for w in name.split() if w.upper() not in {"AFC", "FC"}]
    return normalize(" ".join(words))


def contract_index(records):
    by_name = defaultdict(list)
    for row in records:
        if row["last_season"] == "2025" and row["current_club_domestic_competition_id"] == "GB1":
            by_name[(normalize(row["name"]), club_key(row["current_club_name"]))].append(row)
    return by_name


def match_contract(row, index):
    matches = index.get((normalize(row["player"]), club_key(row["team"])), [])
    if len(matches) != 1 or not matches[0]["contract_expiration_date"]:
        return "", ""
    match = matches[0]
    expiry = date.fromisoformat(match["contract_expiration_date"][:10])
    return expiry.isoformat(), match["player_id"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--performance", help="Local upstream CSV or previously filtered season CSV")
    parser.add_argument("--contracts", help="Local Transfermarkt players.csv.gz")
    args = parser.parse_args()
    perf = csv.DictReader(io.StringIO(read_input(args.performance, PERFORMANCE).decode("utf-8-sig")))
    compressed = read_input(args.contracts, CONTRACTS)
    contracts = contract_index(csv.DictReader(io.StringIO(gzip.decompress(compressed).decode("utf-8-sig"))))
    cohort = []
    ids = set()
    for row in perf:
        if row.get("season", "2025/26") != "2025/26" or not row["id"].endswith("-2025-PL"):
            continue
        if int(row["minutes"]) < 900 or not row["market_m"] or float(row["market_m"]) <= 0:
            continue
        if row["id"] in ids or not all(math.isfinite(float(row[k])) for k in ["age", "market_m", *STATS]):
            raise ValueError(f"Invalid player record {row['id']}")
        ids.add(row["id"])
        record = {k: row[k] for k in FIELDS}
        record["contract_end"], record["transfermarkt_id"] = match_contract(row, contracts)
        cohort.append(record)
    if {p["pos"] for p in cohort} != {"GK", "DF", "MF", "FW"} or not any(p["contract_end"] for p in cohort):
        raise ValueError("Incomplete source data. The saved season has been retained.")
    target = BASE / "season.csv"
    with NamedTemporaryFile("w", newline="", encoding="utf-8", dir=BASE, delete=False) as out:
        writer = csv.DictWriter(out, fieldnames=[*FIELDS, "contract_end", "transfermarkt_id"])
        writer.writeheader()
        writer.writerows(cohort)
    Path(out.name).replace(target)
    print(f"{len(cohort)} players, {sum(bool(p['contract_end']) for p in cohort)} known contract dates")


if __name__ == "__main__":
    main()
