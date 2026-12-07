"""Serve the original Touchline interface with the current season's fitted models."""
import base64
import json
from pathlib import Path

import streamlit as st

from build_data import BASE, load_players

ASSETS = BASE / "dist"
st.set_page_config(page_title="Touchline · Premier League scouting", layout="wide")


def data_url(path: Path, mime_type: str) -> str:
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


@st.cache_data(show_spinner=False)
def season_snapshot(revision: int):
    return load_players()


def dashboard():
    page = (ASSETS / "index.html").read_text(encoding="utf-8")
    css = (ASSETS / "style.css").read_text(encoding="utf-8")
    script = (ASSETS / "app.js").read_text(encoding="utf-8")
    for filename, mime in [("display.ttf", "font/ttf"), ("sans.ttf", "font/ttf"),
                           ("stadium.jpg", "image/jpeg")]:
        css = css.replace(f"url({filename})", f"url({data_url(ASSETS / filename, mime)})")
    script = script.replace("'rodri.png'", json.dumps(data_url(ASSETS / "rodri.png", "image/png")))
    players = season_snapshot((BASE / "season.csv").stat().st_mtime_ns)
    portrait_ids = json.loads((BASE / "portrait_ids.json").read_text(encoding="utf-8"))
    # Escape HTML delimiters before embedding CSV-derived strings in a script.
    payload = json.dumps(players, separators=(",", ":")).replace("<", r"\u003c")
    page = page.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    page = page.replace('<script defer src="players.js"></script>', "")
    page = page.replace('<script defer src="app.js"></script>', "")
    return page.replace("</body>", f"<script>const players={payload};const kitPortraitIds={json.dumps(portrait_ids)};</script><script>{script}</script></body>")


st.html("""<style>
[data-testid="stHeader"] { display: none; }
[data-testid="stAppViewContainer"], [data-testid="stApp"] { background: #0f1214; }
[data-testid="stMainBlockContainer"] { padding: 0; max-width: 100%; }
iframe[title="Touchline scouting dashboard"] { display: block; height: 100dvh; border: 0; }
</style>""")
st.iframe(dashboard(), height="stretch", alt="Touchline scouting dashboard")
