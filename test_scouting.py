import csv
import json
import unittest

from build_data import BASE, METRICS, TOTALS, adjusted_rate, load_players
from refresh_data import AwaitingMatchData, completed_games


class ScoutingTests(unittest.TestCase):
    def test_model_matches_official_starts(self):
        game = dict(finished=False, finished_provisional=True, minutes=90, started=True)
        players = [dict(starts=1)]*22
        self.assertEqual(completed_games([game], players), [game])
        with self.assertRaises(AwaitingMatchData):
            completed_games([game], players[:-1])
        with self.assertRaises(AwaitingMatchData):
            completed_games([game,dict(game,finished_provisional=False)], players)
        club_counts = {p["clubCode"]:p["clubMatches"] for p in self.players}
        self.assertEqual(sum(club_counts.values())*11,sum(p["starts"] for p in self.players))

    @classmethod
    def setUpClass(cls):
        cls.players = load_players()

    def test_cohort_and_profiles(self):
        self.assertEqual(len(self.players), len({p["id"] for p in self.players}))
        for group, labels in METRICS.items():
            peers = [p for p in self.players if p["pos"] == group and p["percentiles"]]
            self.assertEqual(3, len({p["style"] for p in peers}))
            for p in peers:
                self.assertGreaterEqual(p["weightedMinutes"], 300)
                self.assertGreater(p["minutes"], 0)
                self.assertEqual(len(labels), len(p["percentiles"]))
                self.assertTrue(all(0 < v < 1 for v in p["percentiles"]))
                if p["estimate"] is not None:
                    self.assertGreater(p["estimate"], 0)

    def test_full_roster_and_missing_observations(self):
        self.assertEqual(len({p["club"] for p in self.players}), 20)
        unused = [p for p in self.players if p["minutes"] == 0]
        self.assertTrue(unused)
        for p in unused:
            self.assertTrue(all(rate is None for rate in p["stats"]))
            self.assertIsNone(p["estimate"])
            self.assertIsNone(p["percentiles"])
        self.assertTrue(any(0 < p["minutes"] < 900 and any(v is not None for v in p["stats"]) for p in self.players))

    def test_published_totals_match_the_season_data(self):
        with (BASE / "season.csv").open(encoding="utf-8-sig", newline="") as source:
            rows = {row["id"].split("-")[0]: row for row in csv.DictReader(source)}
        for player in self.players:
            for key in TOTALS:
                self.assertAlmostEqual(player["totals"].get(key, 0), float(rows[player["id"]][key] or 0), places=2)

    def test_pooled_rates_and_missing_history(self):
        self.assertAlmostEqual(adjusted_rate(4, 600, 2, 1500, 1, 300), (600*4+750*2+300)/1650)
        self.assertAlmostEqual(adjusted_rate(4, 450, None, 1500, 2, 450), 3)
        self.assertGreater(adjusted_rate(4, 450, None, 0, 1, 90), adjusted_rate(4, 450, None, 0, 1, 900))
        for p in self.players:
            self.assertEqual(p["weightedMinutes"], p["minutes"] + p["previousMinutes"]/2)
            if p["percentiles"] and p["weightedMinutes"] < 600:
                self.assertEqual(p["confidence"], "Low sample")
        self.assertTrue(any(p["estimate"] and p["minutes"] < 900 <= p["weightedMinutes"] for p in self.players))

    def test_register_links(self):
        lookup = {p["id"]: p for p in self.players}
        rows = json.loads((BASE / "registrations.json").read_text(encoding="utf-8"))
        for group in ("Senior", "Under-21"):
            self.assertEqual(len({r["club"] for r in rows if r["group"] == group}), 20)
        self.assertEqual(len(rows), len({(r["name"],r["club"]) for r in rows}))
        for r in rows:
            if r["player"]:
                self.assertEqual(lookup[r["player"]]["club"],r["club"])


if __name__ == "__main__":
    unittest.main()
