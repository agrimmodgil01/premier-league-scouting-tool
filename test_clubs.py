"""Protection against incorrect formation placement and lost club-news updates."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import refresh_clubs as rc

# Sample data is from 2026, whatever season the site is on.
SAMPLE_SEASON = dict(id="2026", firstMonth="2026-08", endMonth="2027-07", matchPrefix="26-27-prem-")


class ClubTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(rc.SEASON, SAMPLE_SEASON))

    def test_final_whistles_cache_finished_games_and_retry_missing_times(self):
        games = [dict(code=i, kickoff_time="2026-12-12T15:00:00Z") for i in range(4)]
        first, second = "2026-12-12T16:58:00Z", "2026-12-12T16:55:00Z"
        events = [{"eventType":"FIRST_HALF_END", "isoTimestampUtc":"2026-12-12T15:50:00Z"},
                  {"eventType":"SECOND_HALF_END", "isoTimestampUtc":second}]
        bad = [dict(events[-1], isoTimestampUtc="2026-12-13T16:55:00Z")]
        with patch.object(rc, "sleep"), patch.object(rc, "fetch", side_effect=[events, bad, []]) as fetch:
            result = rc.final_whistles(games, {"0":first})
            self.assertEqual(fetch.call_count, 3)
            self.assertEqual(result, {"0":first, "1":second})

    def test_offline_schedule_has_no_live_scores(self):
        data = json.loads(rc.OUTPUT.read_text(encoding="utf8"))
        upcoming = data["upcoming"]
        self.assertEqual(len(upcoming), len({f["code"] for f in upcoming}))
        for f in upcoming:
            self.assertNotIn("started", f)
            self.assertNotIn("team_h_score", f)
            self.assertIn(str(f["team_h"]), data["fplTeams"])
            self.assertIn(str(f["team_a"]), data["fplTeams"])
            self.assertNotEqual(f["team_h"], f["team_a"])

    def test_full_time_before_fantasy_settlement(self):
        game = dict(code=100, team_h=1, team_a=2, team_h_score=0, team_a_score=0,
                    kickoff_time="2026-12-12T15:00:00Z", started=True, minutes=90,
                    finished=False, finished_provisional=True)
        teams = {1:3, 2:7}
        games = [game, dict(game, code=101, finished_provisional=False),
                 dict(game, code=102, minutes=75), dict(game, code=103, started=False)]
        result = rc.recent_fixtures(games, teams, {})
        self.assertEqual(result, {3:[game], 7:[game]})
        confirmed = dict(game, finished=True, team_h_score=1)
        self.assertEqual(rc.recent_fixtures([confirmed], teams, {})[7], [confirmed])
        with self.assertRaises(ValueError):
            rc.recent_fixtures([dict(game, team_a_score=None)], teams, {})
        with self.assertRaises(ValueError):
            rc.recent_fixtures([], teams, {3:{"form":[{"id":"100"}]}})

    def test_recent_fixture_reports(self):
        data = json.loads(rc.OUTPUT.read_text(encoding="utf8"))
        for c in data["clubs"]:
            form = c["form"]
            self.assertEqual(len(form), len({m["id"] for m in form}))
            self.assertLessEqual(len(form), 5)
            self.assertEqual([m["date"] for m in form], sorted((m["date"] for m in form), reverse=True))
            for m in form:
                self.assertIn(c["code"], [m["home"], m["away"]])
                report = data["matchReports"].get(m["id"])
                if report:
                    self.assertEqual(report["scores"], m["scores"])
                    for side in ("home", "away"):
                        self.assertEqual(sum(map(len, report[side]["rows"])), 11)

    def test_table_keeps_official_points_and_requires_all_clubs(self):
        entries = [{"team":{"id":str(i)}, "overall":{"played":1, "won":0, "drawn":1, "lost":0,
                    "position":i, "points":1 if i < 20 else -2, "goalsFor":0, "goalsAgainst":0}}
                   for i in range(1,21)]
        source = {"season":{"id":"2026"}, "competition":{"id":"8"}, "live":False,
                  "matchweek":1, "tables":[{"entries":entries}]}
        with patch.object(rc, "fetch", return_value=source):
            self.assertEqual(rc.standings(range(1,21))["rows"][-1]["points"], -2)
            entries.pop()
            with self.assertRaises(ValueError):
                rc.standings(range(1,21))

    def test_bundled_clubs(self):
        clubs = json.loads(rc.OUTPUT.read_text(encoding="utf8"))["clubs"]
        self.assertEqual(len({c["code"] for c in clubs}), 20)
        for c in clubs:
            self.assertTrue(c["manager"]["name"])
            self.assertGreaterEqual(len(c["squad"]["players"]), 11)
            self.assertTrue(c["matches"])
            self.assertEqual(c["matches"], sorted(c["matches"], key=lambda m: (m["date"], m["id"]), reverse=True))
            for match in c["matches"]:
                rows = match["rows"]
                self.assertEqual([len(row) for row in rows], [1]+list(map(int, match["formation"].split("-"))))
                self.assertEqual(len({p["id"] for row in rows for p in row}), 11)

    def test_availability_clears_recovered_players(self):
        p = dict(removed=False, status="d", news="Ankle injury", known_name="Example", opta_code="p321",
                 news_added="2026-12-03T10:00:00Z", team=8)
        source = dict(events=[{"deadline_time":"2026-08-21"}], teams=[{"id":8, "code":42}], elements=[p])
        self.assertEqual(rc.reports(source, [42])[1][42][0]["status"], "Doubtful")
        self.assertEqual(rc.reports(source, [42])[1][42][0]["id"], "321")
        for status in ("a", "s", "u"):
            p["status"] = status
            self.assertEqual(rc.reports(source, [42])[1][42], [])

    def test_manager_table_preserves_interim(self):
        page = '<table><tr><th>Team</th><th>Manager</th></tr><tr><td>Brighton &amp; Hove Albion</td><td><a href="/wiki/Jane_Doe_(footballer)">Jane Doe</a> (interim)<sup>[12]</sup></td></tr></table>'
        self.assertEqual(rc.managers(page, ["Brighton and Hove Albion"]), {"Brighton and Hove Albion":
                         {"name":"Jane Doe (interim)", "article":"Jane Doe (footballer)"}})

    def test_publish_manager_and_recovery_during_lineup_outage(self):
        previous = json.loads(rc.OUTPUT.read_text(encoding="utf8"))
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "clubs.json"
            output.write_text(json.dumps(previous), encoding="utf8")
            names = {c["name"]: {"name": c["manager"]["name"], "article": None} for c in previous["clubs"]}
            club = previous["clubs"][0]
            names[club["name"]] = {"name": "Interim manager", "article": None}
            codes = {c["code"]: c["code"] for c in previous["clubs"]}
            medical = {c["code"]: [] for c in previous["clubs"]}
            squads = {c["code"]: c["squad"]["players"] for c in previous["clubs"]}
            def fetch(url, **kwargs):
                if url.endswith("/fixtures/"):
                    raise OSError("offline")
            with patch.object(rc, "OUTPUT", output), patch.object(rc, "managers", return_value=names), \
                 patch.object(rc, "fetch", side_effect=fetch), \
                 patch.object(rc, "reports", return_value=(codes, medical)), patch.object(rc, "squad", side_effect=squads.get):
                with self.assertRaises(SystemExit):
                    rc.refresh()
            latest = json.loads(output.read_text(encoding="utf8"))["clubs"][0]
            self.assertEqual(latest["manager"]["name"], "Interim manager")
            self.assertNotIn("photo", latest["manager"])
            self.assertEqual(latest["medical"]["players"], [])
            self.assertEqual(latest["matches"], club["matches"])
