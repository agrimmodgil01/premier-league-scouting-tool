"""Leagues outside England: reading their pages and the published feeds."""
import copy
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import build_schedule
import refresh_league as leagues
from match_reports import build_report
from season import SEASON

BASE = Path(__file__).resolve().parent
SAVED = json.loads((BASE / "android/app/src/test/resources/league-page.json").read_text(encoding="utf-8"))
GAME = {"code": 5868133, "event": 14, "team_h": 8634, "team_a": 10205, "team_h_score": 3, "team_a_score": 2,
        "kickoff_time": SAVED["header"]["status"]["utcTime"]}


def match_page():
    """The saved page with a full match for each starter and the recorded substitutions."""
    page = copy.deepcopy(SAVED)
    swaps = [(e["time"], e["swap"]) for e in page["content"]["matchFacts"]["events"]["events"] if e["type"] == "Substitution"]
    played, changes = {}, {}
    for side in ("homeTeam", "awayTeam"):
        for p in page["content"]["lineup"][side]["starters"]:
            played[str(p["id"])] = 90
    for minute, (on, off) in swaps:
        played[str(off["id"])], played[str(on["id"])] = minute, 90 - minute
        changes[str(off["id"])] = [{"type": "subOut", "time": minute}]
        changes[str(on["id"])] = [{"type": "subIn", "time": minute}]
    page["content"]["playerStats"] = {pid: {"stats": [{"stats": {
        "Minutes": {"key": "minutes_played", "stat": {"value": n}},
        "Passes": {"key": "accurate_passes", "stat": {"value": 30, "total": 40}}}}]} for pid, n in played.items()}
    for side in ("homeTeam", "awayTeam"):
        team = page["content"]["lineup"][side]
        for p in team["starters"] + team["subs"]:
            p["usualPlayingPositionId"] = 0 if p is team["starters"][0] else 2
            p["performance"] = {"substitutionEvents": changes.get(str(p["id"]), [])}
    return page


def league_page(league):
    """A full double round robin in which every match is still to come."""
    size = league["clubs"]
    clubs = [{"id": str(100 + i), "name": f"Club {i}"} for i in range(size)]
    matches = []
    for i in range(size):
        for j in range(size):
            if i != j:
                n = len(matches)
                when = f"{SEASON['id']}-09-{1 + n % 28:02}T{n % 24:02}:{n % 60:02}:00.000Z"
                matches.append({"id": str(7000000 + n), "round": 1 + n % league["rounds"], "home": clubs[i], "away": clubs[j],
                                "status": {"utcTime": when, "started": False, "finished": False, "cancelled": False}})
    return {"details": {"id": league["fotmob"]}, "fixtures": {"allMatches": matches}}


class LeagueTests(unittest.TestCase):
    def test_the_schedule_of_all_leagues_matches_every_club_feed(self):
        built = build_schedule.schedule(build_schedule.saved)
        self.assertEqual([entry["id"] for entry in built["leagues"]], [league["id"] for league in SEASON["leagues"]])
        for entry, league in zip(built["leagues"], SEASON["leagues"]):
            clubs = {code for code, _ in entry["clubs"]}
            self.assertEqual(len(clubs), league["clubs"])
            self.assertEqual(len({m[0] for m in entry["matches"]}), league["clubs"] * (league["clubs"] - 1))
            self.assertEqual({row[0] for row in entry["table"]}, clubs)
            self.assertTrue(all({m[2], m[3]} <= clubs and len(m) in (6, 8) for m in entry["matches"]))

        def older(league):
            return dict(build_schedule.saved(league), season="1999/00")
        self.assertRaises(ValueError, build_schedule.schedule, older)

    def test_one_row_per_player_with_goals_against_while_on_the_pitch(self):
        rows = {r["name"]: r for r in leagues.appearances(match_page(), GAME)}
        self.assertEqual(sum(r["start"] for r in rows.values()), 22)
        self.assertEqual((rows["Joan García"]["pos"], rows["Joan García"]["clean_sheets"]), ("GK", 0))
        self.assertEqual((rows["Joan García"]["accurate_passes"], rows["Joan García"]["passes"]), (30, 40))
        self.assertEqual((rows["Pau Navarro"]["yellow"], rows["Pau Navarro"]["red"]), (1, 1))
        self.assertEqual(rows["Raphinha"]["yellow"], 1)
        self.assertNotIn("Wojciech Szczęsny", rows)  # An unused substitute has no row.

    def test_a_report_that_disagrees_with_the_score_is_rejected(self):
        with self.assertRaises(ValueError):
            leagues.appearances(match_page(), dict(GAME, team_h_score=2))
        page = match_page()
        page["content"]["lineup"]["homeTeam"]["starters"].pop()
        with self.assertRaises(ValueError):
            leagues.appearances(page, GAME)

    def test_reports_identify_players_by_their_own_league_ids(self):
        page = match_page()
        page["general"]["matchTimeUTC"] = datetime.fromisoformat(GAME["kickoff_time"]).strftime("%a, %b %d, %Y, %H:%M UTC")
        page["content"]["stats"] = {"Periods": {"All": {"stats": [{"stats": [
            {"key": "BallPossesion", "stats": [60, 40]}, {"key": "total_shots", "stats": [14, 9]}]}]}}}
        report = build_report(page, "5868133", GAME["kickoff_time"][:10], [3, 2], own_ids=True)
        self.assertEqual(report["home"]["rows"][0][0]["opta"], report["home"]["rows"][0][0]["fotmob"])

    def test_final_whistle_converts_norwegian_time(self):
        self.assertEqual(leagues.final_whistle(SAVED, GAME["kickoff_time"]), SAVED["header"]["status"]["utcTime"][:11] + "15:00:34Z")
        self.assertIsNone(leagues.final_whistle(SAVED, "2026-11-22T15:00:00Z"))

    def test_schedule_checks_the_league_and_marks_undated_rounds(self):
        league = leagues.LEAGUES["laliga"]
        page = league_page(league)
        fixtures, clubs = leagues.schedule(page, league)
        self.assertEqual((len(fixtures), len(clubs)), (380, 20))
        self.assertFalse(any(f["provisional_start_time"] for f in fixtures))
        for m in page["fixtures"]["allMatches"]:
            if m["round"] == 5:
                m["status"]["utcTime"] = f"{SEASON['id']}-10-10T19:00:00.000Z"
        page["fixtures"]["allMatches"][0]["status"]["cancelled"] = True
        fixtures, _ = leagues.schedule(page, league)
        self.assertTrue(all(f["provisional_start_time"] == (f["event"] == 5) for f in fixtures))
        self.assertIsNone(next(f for f in fixtures if f["code"] == 7000000)["kickoff_time"])
        page["fixtures"]["allMatches"].pop()
        with self.assertRaises(ValueError):
            leagues.schedule(page, league)
        with self.assertRaises(ValueError):
            leagues.schedule(dict(page, details={"id": 47}), league)

    def test_a_match_moved_forward_does_not_advance_the_matchweek(self):
        league = {"clubs": 20}
        played = [{"event": 17}] * 10 + [{"event": 23}] * 2
        self.assertEqual(leagues.round_reached(played, league), 17)
        self.assertEqual(leagues.round_reached([{"event": 1}], league), 1)
        self.assertEqual(leagues.round_reached([], league), 0)

    def test_leagues_share_one_download_of_the_market_values(self):
        page = unittest.mock.MagicMock()
        page.__enter__.return_value.read.return_value = "date_of_birth,name\n2000-01-02,José\n".encode()
        with TemporaryDirectory() as folder, patch.object(leagues, "urlopen", return_value=page) as download:
            first, second = leagues.market_values(folder), leagues.market_values(folder)
        self.assertEqual(first["2000-01-02"][0]["name"], "José")
        self.assertEqual(first, second)
        download.assert_called_once()

    def test_market_values_need_a_name_as_well_as_a_birthday(self):
        row = {"name": "Alex Gomez", "club": "Sevilla", "market_value_eur": "5000000", "date_of_birth": "2000-01-01"}
        born = {"2000-01-01": [row, dict(row, name="Someone Else", club="Lens")]}
        player = {"name": "Álex Gómez", "born": "2000-01-01"}
        self.assertEqual(leagues.market_value(player, "Sevilla", born), row)
        self.assertIsNone(leagues.market_value({"name": "Different Person", "born": "2000-01-01"}, "Sevilla", born))

    def test_feeds_are_rewritten_only_when_something_changes(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "feed.json"
            self.assertTrue(leagues.publish(path, {"a": 1}))
            before = path.read_bytes()
            self.assertFalse(leagues.publish(path, {"a": 1}))
            self.assertEqual(path.read_bytes(), before)
            self.assertTrue(leagues.publish(path, {"a": 2}))

    def test_a_failed_club_page_keeps_the_last_squad(self):
        league = leagues.LEAGUES["laliga"]
        feed = json.loads((BASE / "static/leagues/laliga/clubs-v1.json").read_text(encoding="utf-8"))
        names = {c["code"]: c["name"] for c in feed["clubs"]}
        fixtures = feed["completed"] + feed["upcoming"]
        table = {k: feed["standings"][k] for k in ("rows", "zones")}
        with TemporaryDirectory() as folder:
            target = Path(folder)
            for part in ("leagues/laliga/appearances.csv", "static/leagues/laliga/clubs-v1.json"):
                (target / part).parent.mkdir(parents=True, exist_ok=True)
                (target / part).write_bytes((BASE / part).read_bytes())
            with patch.object(leagues, "BASE", target), patch.object(leagues, "schedule", return_value=(fixtures, names)), \
                    patch.object(leagues, "standings", return_value=table), patch.object(leagues, "squad", side_effect=OSError("offline")):
                updated, rows, problems = leagues.refresh_clubs(
                    league, 0, datetime(2100, 1, 1, tzinfo=timezone.utc), pause=0, load=lambda url: {})
        self.assertEqual(len(problems), 20)
        self.assertEqual([c["squad"] for c in updated["clubs"]], [c["squad"] for c in feed["clubs"]])
        self.assertEqual(len({r["match"] for r in rows}), len(feed["completed"]))


class PublishedLeagueTests(unittest.TestCase):
    def test_every_league_has_feeds_crests_and_matching_totals(self):
        for league in SEASON["leagues"][1:]:
            folder = BASE / "static/leagues" / league["id"]
            clubs = json.loads((folder / "clubs-v1.json").read_text(encoding="utf-8"))
            season = json.loads((folder / "season-v1.json").read_text(encoding="utf-8"))
            self.assertEqual((clubs["league"], season["league"]), (league["id"], league["id"]))
            self.assertEqual((clubs["season"], season["season"]), (SEASON["label"], SEASON["label"]))
            self.assertEqual(len(clubs["clubs"]), league["clubs"])
            self.assertEqual(len(clubs["completed"]) + len(clubs["upcoming"]), league["clubs"] * (league["clubs"] - 1))
            self.assertEqual(json.loads((folder / "h2h.json").read_text(encoding="utf-8")).keys(), {"since", "pairs"})
            codes = {c["code"] for c in clubs["clubs"]}
            self.assertTrue(all(p["clubCode"] in codes for p in season["players"]))
            self.assertTrue(all(len(p["detail"]) == len(season["detailKeys"]) for p in season["players"] if "detail" in p))
            for image in [folder / "logo.png", *(BASE / f"static/team-assets/{code}.png" for code in codes)]:
                data = image.read_bytes()
                self.assertGreaterEqual(int.from_bytes(data[16:20], "big"), 180, image)


if __name__ == "__main__":
    unittest.main()
