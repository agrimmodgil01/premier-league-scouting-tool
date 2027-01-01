"""Run the whole season refresh on a small synthetic league, including players who change clubs."""
import csv
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import refresh_data as rd

# Sample data is from 2026, whatever season the site is on.
SAMPLE_SEASON = dict(id="2026", firstMonth="2026-08", endMonth="2027-07", matchPrefix="26-27-prem-")
BORN = "2000-01-01"
MATCH_FIELDS = ("match_id", "player_id", "minutes_played", "accurate_passes", "chances_created", "interceptions",
                "clearances", "blocks", "shots_on_target", "successful_dribbles", "gk_accurate_passes",
                "gk_accurate_long_balls")


def table(rows):
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


class League:
    """Twenty clubs of eleven players after one round of matches. Player 1 starts at club 1."""

    def __init__(self):
        self.teams = [dict(id=i, code=100 + i, name=f"Club {i}") for i in range(1, 21)]
        self.players = [dict(
            id=pid, code=5000 + pid, team=(pid - 1) // 11 + 1, element_type=min(4, (pid - 1) % 11 // 3 + 1),
            web_name=f"P{pid}", known_name="", first_name="Player", second_name=f"N{pid}", birth_date=BORN,
            minutes=90, status="a", news="", starts=1, goals_scored=0, assists=0, expected_goals="0.10",
            expected_assists="0.10", clean_sheets=0, saves=1, goals_conceded=1, recoveries=3, tackles=2)
            for pid in range(1, 221)]
        self.fixtures = [dict(event=1, team_h=i, team_a=i + 1, finished=True, started=True, minutes=90,
                              kickoff_time="2026-12-20T15:00:00Z") for i in range(1, 21, 2)]
        self.market = [dict(player_id=p["id"], source_club=p["team"], fetch_date="2026-10-05", tm_id=9000 + p["id"],
                            market_value_eur="20000000.0", contract_until="2028-06-30", dob_tm=BORN,
                            tm_name=f"Player N{p['id']}") for p in self.players]
        self.november = [dict(player_id=1, name="Nobody", club="Elsewhere", league="Other", date_of_birth=BORN,
                              market_value_eur="", market_value_date="")]

    def refresh(self):
        profiles = [dict(player_id=p["id"], code=p["code"], key_transfermarkt=9000 + p["id"], key_fotmob="")
                    for p in self.players]
        reports = [dict.fromkeys(MATCH_FIELDS, 5) | dict(match_id=f"26-27-prem-{(p['id'] - 1) // 22}",
                                                         player_id=p["id"], minutes_played=90) for p in self.players]
        register = "".join(f"<h4>{t['name']}</h4><p>25 Squad players</p><p>Senior, A</p><p>U21 players</p><p>Young, B</p>"
                           for t in self.teams) + "<h4>End</h4>"
        sources = {
            "fpl.json": json.dumps(dict(events=[dict(deadline_time="2026-08-21")], teams=self.teams, elements=self.players)),
            "fixtures.json": json.dumps(self.fixtures), "gw1.csv": table(reports), "players.csv": table(profiles),
            "market.csv": table(self.market), "values.csv": table(self.november), "registrations.html": register}
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            for name, text in sources.items():
                (folder / (rd.FILE_PREFIX + name)).write_text(text, encoding="utf-8")
            with patch.object(rd, "BASE", folder), patch("builtins.print"):
                rd.refresh(folder)
            with (folder / "season.csv").open(encoding="utf-8", newline="") as rows:
                return {int(r["kit_code"]) - 5000: r for r in csv.DictReader(rows)}


class RefreshTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(rd.SEASON, SAMPLE_SEASON))
        self.enterContext(patch.multiple(rd, VALUES="export", VALUES_DATE="2026-11-19"))
        self.league = League()

    def move(self, club=2):
        self.league.players[0]["team"] = club

    def export(self, **changes):
        self.league.november = [dict(player_id=9001, name="Player N1", club="Club 1", league="Premier League",
                                     date_of_birth=BORN, market_value_eur="31000000", market_value_date="2026-11-10") | changes]

    def check(self, row, value, contract, asof):
        self.assertEqual((row["market_m"], row["contract_end"], row["market_asof"]), (value, contract, asof))

    def test_settled_player_keeps_value_and_contract(self):
        rows = self.league.refresh()
        self.assertEqual(len(rows), 220)
        self.check(rows[1], "20.0", "2028-06-30", "2026-10-05")

    def test_transfer_keeps_the_dated_value_but_not_the_old_contract(self):
        self.move()
        rows = self.league.refresh()
        self.assertEqual(rows[1]["team"], "Club 2")
        self.assertEqual(rows[1]["player"], "Player N1")
        self.check(rows[1], "20.0", "", "2026-10-05")
        self.check(rows[2], "20.0", "2028-06-30", "2026-10-05")

    def test_new_club_record_replaces_the_old_one(self):
        self.move()
        self.league.market.append(self.league.market[0] | dict(source_club=2, fetch_date="2026-12-10",
                                                               market_value_eur="25000000", contract_until="2031-06-30"))
        self.check(self.league.refresh()[1], "25.0", "2031-06-30", "2026-12-10")

    def test_transfer_uses_the_newer_november_value(self):
        self.move()
        self.export()
        self.check(self.league.refresh()[1], "31.0", "", "2026-11-10")
        self.league.market = self.league.market[1:]
        self.check(self.league.refresh()[1], "31.0", "", "2026-11-10")

    def test_mismatched_birth_dates_never_lend_a_value(self):
        self.move()
        self.league.market[0]["dob_tm"] = "1990-05-05"
        self.export(date_of_birth="1990-05-05")
        self.check(self.league.refresh()[1], "", "", "")
        self.league.players[0]["birth_date"] = None
        self.check(self.league.refresh()[1], "", "", "")

    def test_season_without_a_later_value_export(self):
        self.export()
        with patch.multiple(rd, VALUES=None, VALUES_DATE=None):
            self.check(self.league.refresh()[1], "20.0", "2028-06-30", "2026-10-05")

    def test_refresh_waits_for_unfinished_matches(self):
        self.league.fixtures.append(dict(self.league.fixtures[0], finished=False))
        with self.assertRaises(rd.AwaitingMatchData):
            self.league.refresh()


if __name__ == "__main__":
    unittest.main()
