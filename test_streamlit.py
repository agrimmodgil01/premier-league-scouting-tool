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


if __name__ == "__main__":
    unittest.main()
