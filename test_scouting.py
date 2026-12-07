import unittest

from build_data import METRICS, load_players
from refresh_data import club_key, contract_index, match_contract
from scouting import replacements, valuation_flag


class ScoutingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.players = load_players()
        cls.ref = next(p for p in cls.players if p["name"] == "Rodri")

    def test_cohort_and_profiles(self):
        self.assertEqual(len(self.players), len({p["id"] for p in self.players}))
        for group, labels in METRICS.items():
            peers = [p for p in self.players if p["pos"] == group]
            self.assertEqual(3, len({p["style"] for p in peers}))
            for p in peers:
                self.assertGreaterEqual(p["minutes"], 900)
                self.assertEqual(len(labels), len(p["percentiles"]))
                self.assertTrue(all(0 < v < 1 for v in p["percentiles"]))
                self.assertGreater(p["estimate"], 0)

    def test_known_queries(self):
        all_matches = replacements(self.players, self.ref)
        self.assertEqual(all_matches[0][0]["name"], "Curtis Jones")
        self.assertTrue(all(a[1] >= b[1] for a,b in zip(all_matches, all_matches[1:])))
        result = replacements(self.players, self.ref, max_value=30, strict_budget=True, under_age=25)
        self.assertEqual(result[0][0]["name"], "Lewis Miley")
        self.assertTrue(all(p["id"] != self.ref["id"] and p["pos"] == "MF" and p["age"] < 25 and
                            p["value"] < 30 for p, _ in result))

    def test_filter_boundaries(self):
        base = dict(self.ref, id="candidate", age=24.99, minutes=1800, value=30, contract="2027-06-30")
        limits = dict(under_age=25, min_minutes=1800, max_value=30, expiry="2027-06-30", same_style=True)
        self.assertEqual(1, len(replacements([base], self.ref, **limits)))
        self.assertFalse(replacements([base], self.ref, **limits, strict_budget=True))
        for changes in [dict(age=25), dict(minutes=1799), dict(contract=None), dict(contract="2027-07-01"),
                        dict(style="different"), dict(pos="GK"), dict(id=self.ref["id"]), dict(value=30.1)]:
            self.assertFalse(replacements([dict(base, **changes)], self.ref, **limits))
        for price, flag in [(80, "Overvalued"), (100,"Within range"), (120,"Undervalued")]:
            self.assertEqual(flag, valuation_flag(dict(value=100, estimate=price)))

    def test_contract_join_requires_unique_name_and_club(self):
        row = dict(name="André", current_club_name="Fulham FC", last_season="2025",
                   current_club_domestic_competition_id="GB1", contract_expiration_date="2028-06-30", player_id="1")
        player = dict(player="Andre", team="Fulham")
        self.assertEqual(club_key("Brighton & Hove Albion"), club_key("Brighton and Hove Albion"))
        self.assertEqual(match_contract(player, contract_index([row]))[0], "2028-06-30")
        self.assertEqual(match_contract(player, contract_index([row, row])), ("", ""))
        self.assertEqual(match_contract(dict(player, team="Chelsea"), contract_index([row])), ("", ""))


if __name__ == "__main__":
    unittest.main()
