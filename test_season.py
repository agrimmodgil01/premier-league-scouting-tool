"""Season settings must agree with each other and live only in dist/season.js."""
import json
import re
import subprocess
import unittest
from pathlib import Path

from season import SEASON

BASE = Path(__file__).resolve().parent
# Android's saved-settings file keeps its original name so that an update never resets alerts.
ALLOWED = {"android/app/src/main/java/com/agrimmodgil/touchline/MatchAlerts.java": ['"match-alerts-2026"']}
GENERATED = {"dist/season.js", "dist/players.js", "dist/h2h.js"}


class SeasonTests(unittest.TestCase):
    def test_settings_describe_one_season(self):
        year = int(SEASON["id"])
        short, last = f"{(year + 1) % 100:02}", f"{year % 100:02}"
        self.assertEqual(SEASON["label"], f"{year}/{short}")
        self.assertEqual(SEASON["previousLabel"], f"{year - 1}/{last}")
        self.assertEqual(SEASON["key"], f"{year}-{short}")
        self.assertEqual(SEASON["matchPrefix"], f"{last}-{short}-prem-")
        self.assertEqual(SEASON["previousMatchPrefix"], f"{(year - 1) % 100:02}-{last}-prem-")
        self.assertEqual((SEASON["firstMonth"], SEASON["endMonth"]), (f"{year}-08", f"{year + 1}-07"))
        self.assertTrue(SEASON["matchesUrl"].endswith(f"/{year}-{year + 1}"))
        self.assertTrue(SEASON["previousMatchesUrl"].endswith(f"/{year - 1}-{year}"))
        self.assertEqual(len(set(SEASON["teamCodes"])), 20)
        self.assertEqual(SEASON["leagues"][0]["id"], "premier-league")  # Older saved choices and alerts belong to it.
        self.assertEqual(len({league["fotmob"] for league in SEASON["leagues"]}), len(SEASON["leagues"]))
        for league in SEASON["leagues"]:
            for window in league["windows"]:
                self.assertLess(window["opens"], window["closes"])
                self.assertRegex(window["opens"], r"^\d{4}-\d\d-\d\d$")
                self.assertRegex(window["closes"], r"^\d{4}-\d\d-\d\d(T\d\d:\d\dZ)?$")
                self.assertTrue(f"{year}-06" < window["opens"] and window["closes"] < f"{year + 1}-03")
        self.assertEqual(bool(SEASON["valuesUrl"]), bool(SEASON["valuesDate"]))

    def test_published_feeds_match_the_settings(self):
        for name in ("season-v1.json", "clubs-v1.json"):
            self.assertEqual(json.loads((BASE / "dist" / name).read_text(encoding="utf-8"))["season"], SEASON["label"])

    def test_every_club_has_a_theme_a_stadium_and_images(self):
        themes = json.loads((BASE / "dist/themes.js").read_text(encoding="utf-8").strip()
                            .removeprefix("const teamThemes = ").removesuffix(";"))
        venues = (BASE / "dist/preview.js").read_text(encoding="utf-8").split("const venueData={")[1].split("};")[0]
        codes = sorted(SEASON["teamCodes"])
        self.assertEqual(sorted(t["code"] for t in themes if t["league"] == "premier-league"), codes)
        for league in SEASON["leagues"][1:]:
            feed = json.loads((BASE / "static/leagues" / league["id"] / "clubs-v1.json").read_text(encoding="utf-8"))
            self.assertEqual({t["code"]: t["name"] for t in themes if t["league"] == league["id"]},
                             {c["code"]: c["name"] for c in feed["clubs"]})
        self.assertEqual(len({t["id"] for t in themes}), len(themes))
        self.assertEqual(sorted(map(int, re.findall(r"^\s*(\d+)\s*:", venues, re.M))), codes)
        for theme in themes:
            images = [theme["crest"]]
            if theme["code"] != 1:  # The stylesheet and the page supply Manchester United's images.
                images.append(f"team-assets/{theme['code']}.svg")
            if theme["league"] == "premier-league" or "photo" in theme:
                images.append(theme["photo"])
                if theme["code"] != 1:
                    credit = theme["credit"]
                    self.assertTrue(credit["source"].startswith("https://commons.wikimedia.org/wiki/File:"))
                    self.assertTrue(credit["licenseUrl"].startswith("https://creativecommons.org/"), theme["name"])
                    self.assertTrue(credit["author"] and credit["license"], theme["name"])
            for image in images:
                self.assertTrue((BASE / "static" / image).is_file() or (BASE / "dist" / image).is_file(), image)

    def test_no_season_is_hardcoded_elsewhere(self):
        files = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=BASE, check=True,
                               capture_output=True, text=True).stdout.split("\n")
        code = re.compile(r"\.(py|js|mjs|java|gradle|yml)$|^dist/index\.html$")
        found = []
        for name in files:
            if (not code.search(name) or name in GENERATED or "test" in Path(name).name.lower()
                    or not (BASE / name).is_file()):
                continue
            for number, line in enumerate((BASE / name).read_text(encoding="utf-8").splitlines(), 1):
                for text in ALLOWED.get(name, []):
                    line = line.replace(text, "")
                if re.search(r"\b20(2[5-9]|3\d)\b|\b(2[5-9]|3\d)-(2[6-9]|3\d)-prem", line):
                    found.append(f"{name}:{number}: {line.strip()[:120]}")
        self.assertEqual(found, [], "Move these to dist/season.js")


if __name__ == "__main__":
    unittest.main()
