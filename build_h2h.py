"""Build the Premier League archive up to last season from a local League_Results.csv."""
import csv
import json
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

from season import SEASON

DIST = Path(__file__).parent / "dist"
ALIASES = {"AFC Bournemouth": "Bournemouth", "Brighton & Hove Albion": "Brighton and Hove Albion"}


def build(path):
    this_season = int(SEASON["id"])
    clubs = json.loads((DIST / "clubs-v1.json").read_text(encoding="utf-8"))["clubs"]
    codes = {club["name"]: club["code"] for club in clubs}
    seasons = defaultdict(set)
    pairs = defaultdict(list)
    seen = set()
    with open(path, encoding="utf-8-sig", newline="") as data:
        for row in csv.DictReader(data):
            if row["Division"] != "Premier League" or row["Expunged"] != "0":
                continue
            year = int(row["Season"][:4])
            if not 1992 <= year < this_season:
                continue
            home, away = (ALIASES.get(row[k], row[k]) for k in ("HomeTeam", "AwayTeam"))
            h, a = int(row["hGoal"]), int(row["aGoal"])
            day = date.fromisoformat(row["Date"])
            if (home, away) in seasons[year] or home == away or min(h, a) < 0 or day.year not in (year, year + 1):
                raise ValueError(f"Invalid fixture on {day} in {year}")
            seasons[year].add((home, away))
            seen.update((home, away))
            if home in codes and away in codes:
                left, right = codes[home], codes[away]
                key = f"{min(left, right)}-{max(left, right)}"
                pairs[key].append([day.isoformat(), left, right, h, a])
    if codes.keys() - seen or any(len(seasons[y]) != (462 if y < 1995 else 380) for y in range(1992, this_season)):
        raise ValueError("Check club names and completeness of the Premier League archive")
    entries = [f'  "{key}":' + json.dumps(sorted(rows, reverse=True), separators=(",", ":"))
               for key, rows in sorted(pairs.items())]
    credit = ("// English Football League Data by Sean Elvidge, filtered and reformatted by build_h2h.py\n"
              "// https://github.com/seanelvidge/England-football-results · https://creativecommons.org/licenses/by/4.0/\n")
    (DIST / "h2h.js").write_text(credit + "const leagueHistory = {\n" + ",\n".join(entries) + "\n};\n",
                                encoding="utf-8")
    print(f"Included {sum(map(len, pairs.values()))} meetings across {len(pairs)} pairs")


if __name__ == "__main__":
    build(sys.argv[1])
