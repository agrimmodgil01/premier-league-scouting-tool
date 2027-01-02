"""Build one small feed with every league's fixtures, results and table, for the All leagues view and the Android widgets."""
import json
from pathlib import Path

from refresh_league import publish
from season import SEASON

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "static" / "leagues" / "schedule-v1.json"


def rows(feed):
    """Each match as [code, matchweek, home, away, kickoff, provisional] plus both scores once it has ended."""
    club = {int(team): code for team, code in feed["fplTeams"].items()}
    out = []
    for f in [*feed["completed"], *feed["upcoming"]]:
        row = [f["code"], f["event"], club[f["team_h"]], club[f["team_a"]], f["kickoff_time"],
               int(bool(f.get("provisional_start_time")))]
        out.append(row + [f["team_h_score"], f["team_a_score"]] if f.get("finished") else row)
    return sorted(out, key=lambda row: (row[4] or "~", row[0]))


def schedule(load):
    """The feed without its publication time. `load` returns a league's club feed."""
    leagues = []
    for league in SEASON["leagues"]:
        feed = load(league["id"])
        if feed["season"] != SEASON["label"]:
            raise ValueError(f"The {league['name']} club feed is from another season")
        leagues.append({"id": league["id"], "clubs": [[c["code"], c["name"]] for c in feed["clubs"]], "matches": rows(feed),
                        "table": [[r["code"], r["position"], r["points"]] for r in feed["standings"]["rows"]]})
    return {"schema": 1, "season": SEASON["label"], "leagues": leagues}


def saved(league):
    home = league == SEASON["leagues"][0]["id"]
    path = BASE / "dist" / "clubs-v1.json" if home else BASE / "static" / "leagues" / league / "clubs-v1.json"
    return json.loads(path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    print("Updated schedule" if publish(OUTPUT, schedule(saved)) else "Schedule unchanged")
