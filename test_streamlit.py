"""The backup inlines every dashboard file. A file it misses fails only in production."""
import re
import unittest
from pathlib import Path

from streamlit.testing.v1 import AppTest

BASE = Path(__file__).resolve().parent


class StreamlitTests(unittest.TestCase):
    def test_every_dashboard_script_is_inlined(self):
        app = AppTest.from_file(str(BASE / "streamlit_app.py"), default_timeout=60).run()
        self.assertFalse(app.exception)
        frames = [e.proto for e in app.main if e.type == "iframe"]
        self.assertEqual(len(frames), 1)
        page = frames[0].srcdoc
        self.assertEqual(re.findall(r'<script[^>]+src="([^"]+)"', page), [])
        self.assertNotIn('rel="stylesheet"', page)
        source = (BASE / "dist/index.html").read_text(encoding="utf-8")
        order = [page.index((BASE / "dist" / name).read_text(encoding="utf-8").strip()[:400])
                 for name in re.findall(r'<script[^>]+src="([^"]+)"', source)]
        self.assertEqual(order, sorted(order))

    def test_pages_are_only_read_for_the_listed_leagues(self):
        source = (BASE / "streamlit_app.py").read_text(encoding="utf-8")
        scope = {"SEASON": {"leagues": [{"fotmob": 47}, {"fotmob": 87}]}, "re": re, "league_page": lambda n: f"league {n}",
                 "quick_scores": lambda n: f"scores {n}", "transfer_news": lambda path: f"news {path}",
                 "match_payload": lambda n: {"general": {"leagueId": 87 if n == "5868133" else 42}}}
        exec(source[source.index("def live_page("):source.index("# Leagues outside England read one page")], scope)
        self.assertEqual(scope["live_page"]("league/87"), "league 87")
        self.assertEqual(scope["live_page"]("scores/87"), "scores 87")
        for path in ("transfers/47", "transfers/87", "rumours/espn", "player/501568"):
            self.assertEqual(scope["live_page"](path), "news " + path)
        self.assertEqual(scope["live_page"]("match/5868133")["general"]["leagueId"], 87)
        for path in ("scores/47", "league/47", "league/88", "league/x", "match/5868134", "match/../x", "table", "",
                     "transfers/88", "rumours/../x", "rumours/",
                     "player/0", "player/123456789", "player/1/2"):
            self.assertIsNone(scope["live_page"](path), path)


if __name__ == "__main__":
    unittest.main()
