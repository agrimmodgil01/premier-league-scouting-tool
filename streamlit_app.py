"""Serve the original Touchline interface with the current season's fitted models."""
import base64
import json
import re
from pathlib import Path

import streamlit as st
from refresh_clubs import fetch, FPL, PL
from refresh_data import full_time
from match_reports import read as read_match_page

ASSETS = Path(__file__).resolve().parent / "dist"
THEME_SCRIPT = (ASSETS / "themes.js").read_text(encoding="utf-8")
THEMES = {club["id"]: club for club in json.loads(THEME_SCRIPT.strip().removeprefix("const teamThemes = ").removesuffix(";"))}
st.set_page_config(page_title="Touchline. · Premier League Companion", page_icon=str(ASSETS / "touchline-icon.png"), layout="wide")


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
    modules = ("fulltime.js", "live-alerts.js", "fixtures.js", "commentary.js", "match-centre.js", "h2h.js", "preview.js")
    for name in modules:
        page = page.replace(f'<script defer src="{name}"></script>', "")
    club_script = "\n".join([(ASSETS / name).read_text(encoding="utf-8") for name in modules] + [club_script])
    page = page.replace('href="touchline-icon.png"', f'href="{data_url(ASSETS / "touchline-icon.png", "image/png")}"')
    page = page.replace('data-united="touchline-united.svg"', f'data-united="{data_url(ASSETS / "touchline-united.svg", "image/svg+xml")}"')
    page = page.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    page = page.replace('<script defer src="players.js"></script>', "")
    page = page.replace('<script defer src="clubs.js"></script>', "")
    page = page.replace('<script defer src="app.js"></script>', "")
    sounds = ASSETS.parent / "android/app/src/main/res/raw"
    audio = ""
    for name in ("whistle_kickoff", "whistle_halftime", "whistle_fulltime", "goal_cheer"):
        src = data_url(sounds / f"{name}.mp3", "audio/mpeg")
        audio += f'<audio id="sound-{name}" preload="none" src="{src}"></audio>'
    return page.replace("</body>", audio + f'<script type="application/json" id="clubSnapshot">{clubs}</script>'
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
    fields = ("id", "event", "code", "kickoff_time", "team_h", "team_a", "team_h_score", "team_a_score",
              "started", "minutes", "finished", "finished_provisional", "provisional_start_time")
    try:
        return [{key: f.get(key) for key in fields} |
                ({"stats": f.get("stats", [])} if f.get("started") and not full_time(f) else {})
                for f in fetch(f"{FPL}/fixtures/")]
    except (OSError, ValueError, TypeError, AttributeError):
        return []


@st.cache_data(ttl=25, max_entries=8, show_spinner=False)
def live_source(source, match_count):
    # Key by completed games so a final whistle invalidates the pre-match response.
    try:
        if source == "table":
            return fetch(f"{PL}/api/v5/competitions/8/seasons/2026/standings?live=false")
        if source == "players":
            data = fetch(f"{FPL}/bootstrap-static/")
            if not data["events"][0]["deadline_time"].startswith("2026-08"):
                return None
            fields = ("id", "code", "team", "minutes", "starts", "goals_scored", "assists", "saves",
                      "goals_conceded", "clean_sheets", "recoveries", "tackles", "expected_assists", "expected_goals")
            return {"elements": [{k: p[k] for k in fields} for p in data["elements"]]}
        if isinstance(source, int) and 1 <= source <= 38:
            data = fetch(f"{FPL}/event/{source}/live/")
            return {"elements": [p for p in data["elements"] if p["stats"]["minutes"]]}
    except (OSError, KeyError, IndexError, ValueError, TypeError, AttributeError):
        return None


results_listener = st.components.v2.component("touchline_results", js="""
export default function({data, setStateValue}) {
    const dashboard = () => document.querySelector('iframe[title="Touchline. scouting dashboard"]')?.contentWindow;
    const receive = event => {
        if (event.source === dashboard() && event.data?.type === 'touchline-check-results' &&
            Number.isSafeInteger(event.data.request)) setStateValue('request', {
                time:event.data.request, matches:event.data.matches
            });
    };
    window.addEventListener('message', receive);
    dashboard()?.postMessage({type:'touchline-results', ...data}, '*');
    return () => window.removeEventListener('message', receive);
}
""")


@st.fragment
def result_updates():
    request = st.session_state.get("results_listener", {}).get("request") or {}
    fixtures = live_fixtures() if request else []
    data = {"request": request.get("time", 0), "fixtures": fixtures}
    if fixtures:
        finals = [f for f in fixtures if full_time(f)]
        count = len(finals)
        data["table"] = live_source("table", count)
        if count and count > request.get("matches", 0):
            data["roster"] = live_source("players", count)
            data["week"] = live_source(max(finals, key=lambda f: f["kickoff_time"])["event"], count)
    results_listener(key="results_listener", data=data, default={"request": None}, on_request_change=lambda: None)


def rating_from_stats(player):
    for group in player.get("stats") or []:
        if not isinstance(group, dict) or not isinstance(group.get("stats"), dict):
            continue
        for field in group["stats"].values():
            if isinstance(field, dict) and field.get("key") == "rating_title":
                stat = field.get("stat")
                if isinstance(stat, dict):
                    return stat.get("value")
    return None


@st.cache_data(ttl=22, max_entries=24, show_spinner=False)
def match_payload(source):
    try:
        page = read_match_page(f"https://www.fotmob.com/match/{int(source)}")
        script = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
        props = json.loads(script[1])["props"]["pageProps"]
        data = props["content"]
        return {"general": props["general"], "header": props["header"], "content": {
            "lineup": data.get("lineup"), "stats": data.get("stats"),
            "playerStats": {key: {"optaId": player.get("optaId"), "rating": rating_from_stats(player)}
                            for key, player in (data.get("playerStats") or {}).items() if isinstance(player, dict)},
            "matchFacts": {"events": (data.get("matchFacts") or {}).get("events")}}}
    except (OSError, ValueError, AttributeError, IndexError, KeyError, TypeError):
        return None


@st.cache_data(ttl=8, max_entries=24, show_spinner=False)
def official_lineups(code):
    try:
        return fetch(f"{PL}/api/v3/matches/{int(code)}/lineups")
    except (OSError, ValueError):
        return None


match_listener = st.components.v2.component("touchline_match", js="""
export default function({data, setStateValue}) {
    const dashboard = () => document.querySelector('iframe[title="Touchline. scouting dashboard"]')?.contentWindow;
    const receive = event => {
        if (event.source === dashboard() && event.data?.type === 'touchline-check-match' &&
            Number.isSafeInteger(event.data.request) && /^\\d+$/.test(event.data.id))
            setStateValue('match', {id:event.data.id, request:event.data.request, preview:event.data.preview === true});
    };
    window.addEventListener('message', receive);
    if (data.request) dashboard()?.postMessage({type:'touchline-match', ...data}, '*');
    return () => window.removeEventListener('message', receive);
}
""")


@st.fragment
def match_updates():
    request = st.session_state.get("match_listener", {}).get("match") or {}
    code = request.get("id")
    data = {"id":code, "request":request.get("request"), "preview":request.get("preview") is True}
    if isinstance(code, str) and code.isdigit():
        sources = json.loads((ASSETS / "clubs-v1.json").read_text(encoding="utf8")).get("matchSources", {})
        if code in sources:
            if not data["preview"]:
                data["report"] = match_payload(sources[code])
            data["lineups"] = official_lineups(code)
    match_listener(key="match_listener", data=data, default={"match":None}, on_match_change=lambda:None)


# Keep simultaneous watches separate from the single visible match request.
lineup_listener = st.components.v2.component("touchline_lineup_alerts", js="""
export default function({data, setStateValue}) {
    const dashboard = () => document.querySelector('iframe[title="Touchline. scouting dashboard"]')?.contentWindow;
    const receive = event => {
        if (event.source === dashboard() && event.data?.type === 'touchline-check-lineups' &&
            Number.isSafeInteger(event.data.request) && Array.isArray(event.data.ids))
            setStateValue('watch', {ids:event.data.ids.slice(0,10), request:event.data.request});
    };
    window.addEventListener('message', receive);
    if (data.request) dashboard()?.postMessage({type:'touchline-watched-sheets', ...data}, '*');
    return () => window.removeEventListener('message', receive);
}
""")


@st.fragment
def lineup_alert_updates():
    watch = st.session_state.get("lineup_listener", {}).get("watch") or {}
    data = {"request": watch.get("request"), "sheets": {}}
    if watch.get("ids"):
        sources = json.loads((ASSETS / "clubs-v1.json").read_text(encoding="utf8")).get("matchSources", {})
        for code in watch["ids"][:10]:
            if isinstance(code, str) and code in sources:
                data["sheets"][code] = official_lineups(code)
    lineup_listener(key="lineup_listener", data=data, default={"watch":None}, on_watch_change=lambda:None)


st.iframe(dashboard(), height="stretch", alt="Touchline. scouting dashboard")
with st.container(key="favicon_sync"):
    browser_icon()
    result_updates()
    match_updates()
    lineup_alert_updates()
