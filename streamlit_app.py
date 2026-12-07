import math
import statistics
from datetime import date

import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from build_data import BASE, METRICS, load_players
from scouting import replacements, valuation_flag

st.set_page_config(page_title="Touchline · Premier League scouting", layout="wide")


@st.cache_data(show_spinner="Fitting position models…")
def season(data_revision):
    return load_players()


def comparison(reference, candidate):
    labels = METRICS[reference["pos"]]
    radar, bars = go.Figure(), go.Figure()
    for player, color in [(reference, "#51ad77"), (candidate, "#a88bed")]:
        pct = [100 * v for v in player["percentiles"]]
        radar.add_scatterpolar(name=player["name"], theta=labels + labels[:1], r=pct + pct[:1],
                               line_color=color, fill="toself", opacity=0.75,
                               hovertemplate="%{theta} · %{r:.0f} percentile<extra>%{fullData.name}</extra>")
        bars.add_bar(name=player["name"], x=pct, y=labels, orientation="h", marker_color=color,
                     customdata=player["stats"], hovertemplate="%{y} · %{customdata:.2f}/90 · %{x:.0f} percentile<extra>%{fullData.name}</extra>")
    radar.update_layout(polar=dict(radialaxis=dict(range=[0, 100], dtick=25)))
    bars.update_layout(barmode="group", xaxis=dict(title="Position percentile", range=[0, 100]),
                       yaxis=dict(autorange="reversed", automargin=True))
    for col, figure, title in zip(st.columns(2), [radar, bars], ["Playing style", "Position percentiles"]):
        col.subheader(title)
        figure.update_layout(height=370, margin=dict(l=40, r=40, t=35, b=40),
                             legend=dict(orientation="h", y=-0.16))
        col.plotly_chart(figure, width="stretch")
    with st.expander("Compare per-90 rates"):
        st.dataframe(pd.DataFrame({"Action": labels, reference["name"]: reference["stats"],
                                   candidate["name"]: candidate["stats"]}), hide_index=True, width="stretch")


players = season((BASE / "season.csv").stat().st_mtime_ns)
st.sidebar.title("Touchline")
view = st.sidebar.radio("Workspace", ["Similarity finder", "Value estimator"])
st.caption("PREMIER LEAGUE  /  2025–26")
st.title(view)
if view == "Similarity finder":
    by_id = {p["id"]: p for p in sorted(players, key=lambda p: p["name"])}
    options = list(by_id)
    reference_id = st.sidebar.selectbox("Reference player", options,
        index=next(i for i, key in enumerate(options) if by_id[key]["name"] == "Rodri"),
        format_func=lambda key: f"{by_id[key]['name']} · {by_id[key]['club']}")
    ref = by_id[reference_id]
    st.sidebar.subheader("Candidate filters")
    age = st.sidebar.number_input("Age under (years)", 16, 45, 45)
    minutes = st.sidebar.number_input("Minimum minutes", 900, 3600, 900, step=90)
    budget = st.sidebar.number_input("Budget (€m)", 0.0, 500.0, value=None, placeholder="Any budget")
    strict = st.sidebar.checkbox("Strictly below budget", value=True)
    expiry = st.sidebar.date_input("Contract expires by", value=None, format="YYYY-MM-DD",
                                   min_value=date(2025, 1, 1), max_value=date(2040, 12, 31))
    cheaper = st.sidebar.checkbox("Cheaper than reference", True)
    same = st.sidebar.checkbox("Match reference style cluster")
    limit = st.sidebar.selectbox("Shortlist size", [5, 10, 20, 50], index=1)
    found = replacements(players, ref, under_age=age, min_minutes=minutes,
                         max_value=budget if budget is not None else math.inf,
                         expiry=expiry.isoformat() if expiry else None,
                         cheaper=cheaper, same_style=same, strict_budget=strict)
    st.subheader(ref["name"])
    st.write(f"{ref['club']} · {ref['pos']} · {ref['style']}")
    for col, label, value in zip(st.columns(4), ["Age", "Minutes", "Market value", "Contract expiry"],
            [int(ref["age"]), f"{ref['minutes']:,}", f"€{ref['value']:g}m", ref["contract"] or "Unknown"]):
        col.metric(label, value)
    st.subheader("Ranked replacements")
    st.caption(f"{len(found)} eligible candidates · Sorted by cosine similarity")
    if found:
        shortlist = found[:limit]
        rows = [{"Player": p["name"], "Club": p["club"], "Match (%)": round(100 * score, 1),
                 "Value (€m)": p["value"], "Savings (€m)": round(ref["value"] - p["value"], 2),
                 "Age": int(p["age"]), "Minutes": p["minutes"], "Contract expiry": p["contract"] or "Unknown",
                 "Style profile": p["style"]} for p, score in shortlist]
        st.dataframe(rows, hide_index=True, width="stretch")
        candidate_id = st.selectbox("Compare against reference", [p["id"] for p, _ in shortlist],
                                    format_func=lambda key: by_id[key]["name"])
        comparison(ref, by_id[candidate_id])
    else:
        st.info("No players meet these filters. Widen the budget, age limit or contract window.")
else:
    st.write("Compare recorded market values with estimates fitted on other players in the same position.")
    pos = st.sidebar.selectbox("Position", ["All", *METRICS])
    flag = st.sidebar.selectbox("Valuation flag", ["All", "Undervalued", "Overvalued", "Within range"])
    query = st.text_input("Search player or club").casefold().strip()
    rows = [{"Player": p["name"], "Club": p["club"], "Position": p["pos"], "Market (€m)": p["value"],
             "Model (€m)": round(p["estimate"], 1), "Difference (€m)": round(p["estimate"] - p["value"], 1),
             "Flag": valuation_flag(p)} for p in players if pos in ("All", p["pos"])
            and flag in ("All", valuation_flag(p)) and query in (p["name"]+" "+p["club"]).casefold()]
    rows.sort(key=lambda r: r["Difference (€m)"], reverse=flag != "Overvalued")
    if rows:
        st.dataframe(rows, hide_index=True, width="stretch")
    else:
        st.info("No players match this search.")
    error = statistics.median(abs(p["estimate"]/p["value"]-1) for p in players)
    st.caption(f"Flags start at a 20% gap. Median held-out absolute percentage error is {error:.0%}.")

with st.expander("Data and methodology"):
    known = sum(bool(p["contract"]) for p in players)
    st.write(f"{len(players)} players recorded at least 900 league minutes. Similarity uses within-position "
             "percentiles of per-90 rates. Three k-means clusters per position describe playing styles. "
             "The valuation model uses age, age squared, minutes and performance in a leave-one-player-out ridge regression.")
    st.write(f"Contract dates cover {known} players. The expiry filter excludes unknown dates. "
             "Dates describe contracts in the source snapshot and may have changed since the season.")
    st.markdown("[Performance and market values](https://github.com/shubhs1111/player-value-analyzer) · "
                "[Transfermarkt contract data](https://github.com/dcaribou/transfermarkt-datasets)")
