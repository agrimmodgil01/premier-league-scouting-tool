"""Serve the original Touchline interface with the current season's fitted models."""
import base64
import json
from pathlib import Path

import streamlit as st
from refresh_clubs import fetch, FPL

ASSETS = Path(__file__).resolve().parent / "dist"
THEME_SCRIPT = (ASSETS / "themes.js").read_text(encoding="utf-8")
THEMES = {club["id"]: club for club in json.loads(THEME_SCRIPT.strip().removeprefix("const teamThemes = ").removesuffix(";"))}
st.set_page_config(page_title="Touchline. · Premier League scouting", page_icon=str(ASSETS / "touchline-icon.png"), layout="wide")


def data_url(path: Path, mime_type: str) -> str:
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


def dashboard():
    page = (ASSETS / "index.html").read_text(encoding="utf-8")
    page = page.replace('<script src="themes.js"></script>', f"<script>{THEME_SCRIPT}</script>")
    appearance = (ASSETS / "theme-appearance.js").read_text(encoding="utf-8")
    page = page.replace('<script src="theme-appearance.js"></script>', f"<script>{appearance}</script>")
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
        if (data.choices.includes(theme) && theme !== data.current) setStateValue('theme', theme);
    };
    window.addEventListener('message', receive);
    dashboardWindow()?.postMessage('touchline-read-theme', '*');
    return () => window.removeEventListener('message', receive);
}
""")


@st.fragment
def browser_icon():
    current = st.session_state.get("icon_listener", {}).get("theme", "default")
    theme_listener(key="icon_listener", data={"current": current, "choices": ["default", *THEMES]},
                   default={"theme": "default"}, on_theme_change=lambda: None)
    club = THEMES.get(current)
    icon = ASSETS / "touchline-icon.png"
    if club:
        icon = (ASSETS / "touchline-united.svg" if club["code"] == 1 else
                ASSETS.parent / "static" / "team-assets" / f"{club['code']}.svg")
    st.set_page_config(page_icon=str(icon))


@st.cache_data(ttl=25, show_spinner=False)
def live_fixtures():
    # Share a single league request across open dashboards. Omit fantasy player statistics.
    fields = ("code", "kickoff_time", "team_h", "team_a", "team_h_score", "team_a_score",
              "started", "minutes", "finished", "finished_provisional")
    try:
        return [{key: f.get(key) for key in fields} for f in fetch(f"{FPL}/fixtures/")]
    except (OSError, ValueError, TypeError, AttributeError):
        return []


results_listener = st.components.v2.component("touchline_results", js="""
export default function({data, setStateValue}) {
    const dashboard = () => document.querySelector('iframe[title="Touchline. scouting dashboard"]')?.contentWindow;
    const receive = event => {
        if (event.source === dashboard() && event.data?.type === 'touchline-check-results' &&
            Number.isSafeInteger(event.data.request)) setStateValue('request', event.data.request);
    };
    window.addEventListener('message', receive);
    dashboard()?.postMessage({type:'touchline-results', ...data}, '*');
    return () => window.removeEventListener('message', receive);
}
""")


@st.fragment
def result_updates():
    request = st.session_state.get("results_listener", {}).get("request", 0)
    results_listener(key="results_listener", data={"request": request, "fixtures": live_fixtures() if request else []},
                     default={"request": 0}, on_request_change=lambda: None)


st.iframe(dashboard(), height="stretch", alt="Touchline. scouting dashboard")
with st.container(key="favicon_sync"):
    browser_icon()
    result_updates()
