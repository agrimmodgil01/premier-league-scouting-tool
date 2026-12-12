"""Serve the original Touchline interface with the current season's fitted models."""
import base64
from pathlib import Path

import streamlit as st

ASSETS = Path(__file__).resolve().parent / "dist"
st.set_page_config(page_title="Touchline. · Premier League scouting", page_icon=str(ASSETS / "touchline-icon.png"), layout="wide")


def data_url(path: Path, mime_type: str) -> str:
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


def dashboard():
    page = (ASSETS / "index.html").read_text(encoding="utf-8")
    css = (ASSETS / "style.css").read_text(encoding="utf-8")
    script = (ASSETS / "app.js").read_text(encoding="utf-8")
    for filename, mime in [("display.ttf", "font/ttf"), ("sans.ttf", "font/ttf"),
                           ("stadium.jpg", "image/jpeg"), ("old-trafford-panorama.jpg", "image/jpeg"),
                           ("old-trafford-stands.jpg", "image/jpeg"), ("manchester-united-crest.png", "image/png")]:
        css = css.replace(f"url({filename})", f"url({data_url(ASSETS / filename, mime)})")
    # Both entry points serve the same fitted, validated season snapshot.
    snapshot = (ASSETS / "players.js").read_text(encoding="utf-8")
    clubs = (ASSETS / "clubs-v1.json").read_text(encoding="utf-8").replace("<", "\\u003c")
    club_script = (ASSETS / "clubs.js").read_text(encoding="utf-8")
    page = page.replace('href="touchline-icon.png"', f'href="{data_url(ASSETS / "touchline-icon.png", "image/png")}"')
    page = page.replace('data-united="touchline-united.svg"', f'data-united="{data_url(ASSETS / "touchline-united.svg", "image/svg+xml")}"')
    page = page.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    page = page.replace('<script defer src="players.js"></script>', "")
    page = page.replace('<script defer src="clubs.js"></script>', "")
    page = page.replace('<script defer src="app.js"></script>', "")
    return page.replace("</body>", f'<script type="application/json" id="clubSnapshot">{clubs}</script>'
                        f"<script>{snapshot}</script><script>{club_script}</script><script>{script}</script></body>")


st.html("""<style>
[data-testid="stHeader"] { display: none; }
[data-testid="stAppViewContainer"], [data-testid="stApp"] { background: #0f1214; }
[data-testid="stMainBlockContainer"] { padding: 0; max-width: 100%; }
.st-key-favicon_sync { display: none; }
iframe[title="Touchline. scouting dashboard"] { display: block; height: 100dvh; border: 0; }
</style>""")
theme_listener = st.components.v2.component("touchline_theme_listener", js="""
export default function({data, setStateValue}) {
    const dashboardWindow = () => document.querySelector('iframe[title="Touchline. scouting dashboard"]')?.contentWindow;
    const receive = event => {
        if (event.source !== dashboardWindow() || event.data?.type !== 'touchline-theme') return;
        const theme = event.data.theme;
        if (['default', 'manchester-united'].includes(theme) && theme !== data) setStateValue('theme', theme);
    };
    window.addEventListener('message', receive);
    dashboardWindow()?.postMessage('touchline-read-theme', '*');
    return () => window.removeEventListener('message', receive);
}
""")


@st.fragment
def browser_icon():
    current = st.session_state.get("icon_listener", {}).get("theme", "default")
    theme_listener(key="icon_listener", data=current, default={"theme": "default"}, on_theme_change=lambda: None)
    filename = "touchline-united.svg" if current == "manchester-united" else "touchline-icon.png"
    st.set_page_config(page_icon=str(ASSETS / filename))


st.iframe(dashboard(), height="stretch", alt="Touchline. scouting dashboard")
with st.container(key="favicon_sync"):
    browser_icon()
