import json
import unittest

from build_data import BASE, METRICS, adjusted_rate, load_players
from scouting import replacements, valuation_flag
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
        cls.ref = next(p for p in cls.players if p["name"] == "Declan Rice")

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

    def test_known_queries(self):
        all_matches = replacements(self.players, self.ref)
        self.assertTrue(all_matches)
        self.assertTrue(all(a[1] >= b[1] for a,b in zip(all_matches, all_matches[1:])))
        result = replacements(self.players, self.ref, max_value=30, strict_budget=True, under_age=25)
        self.assertTrue(result)
        self.assertTrue(all(p["id"] != self.ref["id"] and p["pos"] == "MF" and p["age"] < 25 and
                            p["value"] < 30 for p, _ in result))

    def test_filter_boundaries(self):
        base = dict(self.ref, id="candidate", age=24.99, weightedMinutes=1800, value=30, contract="2027-06-30")
        limits = dict(under_age=25, min_minutes=1800, max_value=30, expiry="2027-06-30", same_style=True)
        self.assertEqual(1, len(replacements([base], self.ref, **limits)))
        self.assertFalse(replacements([base], self.ref, **limits, strict_budget=True))
        for changes in [dict(age=25), dict(weightedMinutes=1799), dict(contract=None), dict(contract="2027-07-01"),
                        dict(style="different"), dict(pos="GK"), dict(id=self.ref["id"]), dict(value=30.1)]:
            self.assertFalse(replacements([dict(base, **changes)], self.ref, **limits))
        for price, flag in [(80, "Overvalued"), (100,"Within range"), (120,"Undervalued")]:
            self.assertEqual(flag, valuation_flag(dict(value=100, estimate=price)))

    def test_full_roster_and_missing_observations(self):
        self.assertEqual(len({p["club"] for p in self.players}), 20)
        unused = [p for p in self.players if p["minutes"] == 0]
        self.assertTrue(unused)
        for p in unused:
            self.assertTrue(all(rate is None for rate in p["stats"]))
            self.assertIsNone(p["estimate"])
            self.assertFalse(replacements(self.players, p))
        self.assertEqual(valuation_flag(dict(value=None, estimate=None)), "Unrated")
        self.assertTrue(any(0 < p["minutes"] < 900 and any(v is not None for v in p["stats"]) for p in self.players))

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
