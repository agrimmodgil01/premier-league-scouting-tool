import json
import unittest
from unittest.mock import patch

import numpy as np

import refresh_similarity as feed
import similarity as sim
from refresh_league import BASE, COLUMNS, LEAGUES


def row(player, date="2000-03-01", minutes=90, match="1", pos="MF", **actions):
    base = dict.fromkeys(COLUMNS, "1") | {"match": match, "date": date, "player": str(player), "name": f"P{player}",
                                          "team": "1", "pos": pos, "minutes": str(minutes), "rating": "7", "opta": str(player),
                                          "x": "0.5", "y": "0.5"}
    return base | {k: str(v) for k, v in actions.items()}


class ProfileTests(unittest.TestCase):
    def test_recent_matches_count_more_and_every_action_is_relative_to_the_league(self):
        rows = [row(1, "2000-01-01", tackles=0), row(1, "2000-06-29", match="2", tackles=4), row(2, "2000-06-29", match="2", tackles=2)]
        people, average = sim.totals(rows, np.datetime64("2000-06-29"), 180)
        self.assertAlmostEqual(average["tackles"], 2)
        self.assertEqual(people["1"]["minutes"], 180)
        self.assertAlmostEqual(people["1"]["weight"], 135)   # The match 180 days ago counts half.
        self.assertAlmostEqual(people["1"]["tackles"], 2)    # Twice the league's rate, in the newer match only.
        self.assertEqual(people["1"]["date"], "2000-06-29")

    def test_an_action_missing_from_every_report_stops_the_feed(self):
        with self.assertRaisesRegex(ValueError, "line_breaking_passes"):
            sim.totals([row(1, line_breaking_passes="")], np.datetime64("2000-03-01"))

    def test_seasons_blend_without_changing_this_seasons_minutes_or_position(self):
        old, _ = sim.totals([row(1, "1999-05-01", pos="DF")], np.datetime64("1999-05-01"))
        new, _ = sim.totals([row(1, "2000-03-01", pos="MF")], np.datetime64("2000-03-01"))
        old["1"]["minutes"] = 0
        for order in ([(old, .5), (new, 1)], [(new, 1), (old, .5)]):
            p = sim.combine(*order)["1"]
            self.assertEqual((p["minutes"], p["weight"], p["pos"]), (90, 135, "MF"))

    def test_small_samples_move_towards_the_average(self):
        people, _ = sim.totals([row(i, match=str(m), shots=9 if i == 0 else 1) for i in range(20) for m in range(10 if i else 4)],
                               np.datetime64("2000-03-01"))
        ids, table = sim.profiles(people)["AT"]
        shots = dict(zip(ids, table[:, sim.features("AT").index("shots")]))
        seen = people["0"]["shots"] / people["0"]["weight"] * 90
        self.assertTrue(shots["1"] ** 2 < shots["0"] ** 2 < seen)
        self.assertNotIn("99", sim.profiles(people | {"99": dict(people["1"], weight=200)})["AT"][0])

    def test_steady_actions_count_more_and_repeated_ones_only_once(self):
        rng = np.random.default_rng(0)
        true = rng.normal(size=(400, 2))
        seen = lambda: np.c_[true[:, 0] + rng.normal(0, .1, 400), true[:, 1] + rng.normal(0, .9, 400)]
        matrix = sim.learn([(seen(), seen())])
        self.assertGreater(matrix[0, 0], 5 * matrix[1, 1])
        noise = lambda: rng.normal(0, .5, (400, 1))
        twin = lambda: (lambda n: np.hstack([true[:, :1] + n, true[:, :1] + n]))(noise())
        double, single = sim.learn([(twin(), twin())], 0), sim.learn([(twin()[:, :1], twin()[:, :1])], 0)
        self.assertLess(np.ones(2) @ double @ np.ones(2), 1.4 * single[0, 0])

    def test_score_curve_passes_through_both_anchors(self):
        size, power = sim.score_curve([2, 3, 4], [6, 8, 10])
        score = lambda d: np.exp(-(d / size) ** power)
        self.assertAlmostEqual(score(3), .9)
        self.assertAlmostEqual(score(8), .25)

    def test_league_strength_comes_from_players_who_moved(self):
        player = lambda league, rating: {"league": league, "rated": 1000, "rating": 1000 * rating}
        before = {str(i): player("a" if i % 2 else "b", 0) for i in range(40)} | {f"s{i}": player("a", 0) for i in range(9)}
        after = {str(i): player("b" if i % 2 else "a", .2 if i % 2 else -.2) for i in range(40)} | {f"s{i}": player("a", 0) for i in range(9)}
        strength, moved = sim.league_strength(before, after, ["a", "b"])
        self.assertEqual(moved, 40)
        self.assertGreater(strength["a"], strength["b"] + .15)   # Ratings rose after leaving the stronger league a.

    def test_roles_follow_the_place_on_the_lineup_drawing(self):
        for pool, place, name in [("GK", (None, None, None), "Goalkeeper"), ("DF", (.3, .1, .45), "Centre-back"),
                                  ("DF", (.32, .36, .14), "Right back"), ("DF", (.4, .38, .88), "Left wing-back"),
                                  ("AT", (.47, .1, .5), "Defensive midfielder"), ("AT", (.55, .1, .5), "Central midfielder"),
                                  ("AT", (.7, .1, .5), "Attacking midfielder"), ("AT", (.87, .05, .5), "Striker"),
                                  ("AT", (.75, .3, .2), "Right winger"), ("AT", (.75, .3, .5), "Winger")]:
            self.assertEqual(sim.role(pool, place), name)


class FeedTests(unittest.TestCase):
    def test_home_matches_are_read_once_and_a_failed_source_keeps_the_saved_rows(self):
        finals = [{"code": 1, "finished": True}, {"code": 2, "finished": True}, {"code": 3}]
        reads, written = [], []

        def read(code):
            reads.append(code)
            return {"general": {"leagueId": LEAGUES["premier-league"]["fotmob"]}}
        with patch.object(feed, "read_rows", lambda path: [row(1, match="1")]), \
             patch.object(feed, "write_rows", lambda path, rows, columns: written.append(rows)), \
             patch.object(feed, "schedule", return_value=(finals, {})), \
             patch.object(feed, "appearances", return_value=[row(2, match="2")]):
            rows, problems = feed.refresh_home(5, lambda url: {}, read)
            self.assertEqual((reads, [r["match"] for r in rows], problems), ([2], ["1", "2"], []))
            rows, problems = feed.refresh_home(0, lambda url: {}, read)
            self.assertEqual((reads, len(rows), len(problems)), ([2], 1, 1))

            def offline(url):
                raise OSError("offline")
            rows, problems = feed.refresh_home(5, offline, read)
            self.assertEqual((len(rows), len(problems)), (1, 1))

    def test_published_feed_is_complete_and_tests_stay_strong(self):
        data = json.loads((BASE / "static" / "leagues" / "similarity-v1.json").read_text(encoding="utf-8"))
        self.assertEqual({p["league"] for p in data["players"]}, set(LEAGUES))
        self.assertGreater(data["tests"]["sameClub"]["top5"], .6)
        self.assertGreater(data["tests"]["newClub"]["top5"], .3)
        for name, pool in data["pools"].items():
            matrix, size = np.array(pool["matrix"]), len(pool["metrics"])
            self.assertEqual(matrix.shape, (size, size))
            self.assertTrue((np.linalg.eigvalsh((matrix + matrix.T) / 2) > 0).all())
            self.assertEqual([m["key"] for m in pool["metrics"]], sim.features(name))
            self.assertLessEqual(set(pool["areas"]), {m["group"] for m in pool["metrics"]})
        for p in data["players"]:
            self.assertEqual(len(p["z"]), len(data["pools"][p["pool"]]["metrics"]))
            self.assertEqual(p["level"] is None, p["pool"] == "GK")
        self.assertEqual(len({(p["league"], p["id"]) for p in data["players"]}), len(data["players"]))


if __name__ == "__main__":
    unittest.main()
