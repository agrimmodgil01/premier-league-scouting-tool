"""Every app change must come with a version that installed phones accept as an update."""
import unittest

from check_app_version import problem, version

OLD, NEW = (58, "1.32.1"), (59, "1.33.0")


class AppVersionTests(unittest.TestCase):
    def test_reads_gradle(self):
        self.assertEqual(version("  versionCode 58\n  versionName '1.32.1'\n"), OLD)

    def test_app_changes_need_a_new_version(self):
        self.assertIn("dist/app.js", problem(OLD, OLD, ["dist/app.js"]))
        self.assertIsNone(problem(NEW, OLD, ["dist/app.js"]))

    def test_published_data_and_tests_do_not(self):
        self.assertIsNone(problem(OLD, OLD, ["dist/players.js", "dist/clubs-v1.json", "android/app/src/test/X.java",
                                             "static/leagues/laliga/season-v1.json"]))

    def test_version_code_must_rise(self):
        self.assertIn("higher than 58", problem((58, "1.33.0"), OLD, []))


if __name__ == "__main__":
    unittest.main()
