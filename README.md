# Touchline · Premier League Scouting Tool

Search the 2025/26 Premier League for a cheaper replacement, inspect the per-90 actions behind a match, and compare market values with model estimates. The snapshot covers 329 players from 20 clubs who played at least 900 league minutes.

## Try a scouting brief

Select **Rodri**, set **Age under** to **25** and **Budget (€m)** to **30**, and keep **Strictly below budget** enabled. Newcastle’s **Lewis Miley** leads the shortlist at **92.0%** similarity and **€25m**, half Rodri’s recorded value. Open the comparison to inspect the radar, percentile bars and individual rates. Optional filters narrow candidates by minutes, contract end date and style cluster.

## Run locally

Use Python 3.14 and run these commands from the repository directory.

```sh
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS or Linux
# source .venv/bin/activate
python -m pip install -r requirements.txt
python -m streamlit run streamlit_app.py
```

The application reads the committed season CSV and fits its models once per data revision. The deployed app uses the same input as the tests. Community Cloud settings are branch `main`, entrypoint `streamlit_app.py`, and Python 3.14.

## Data and refresh

The performance snapshot contains FotMob-derived rates and end-of-season Transfermarkt market values in millions of euros. The published export applies minutes-based shrinkage to performance features. The charts use these supplied rates, so values may differ from a raw season leaderboard. Goalkeeper clean sheets are converted to a per-90 rate. [Historical performance export](https://github.com/shubhs1111/player-value-analyzer)

Contracts come from the Transfermarkt player snapshot. The join requires a unique accent-normalized name and matching club in the 2025 season. It recovers **297 of 329** dates. An expiry filter excludes the 32 unknowns. Club moves and extensions can change dates after the snapshot. [Contract data and collection status](https://github.com/dcaribou/transfermarkt-datasets)

```sh
python refresh_data.py
python -m unittest -v test_scouting
```

The refresh command makes one request to each published data export and rebuilds the fixed 2025/26 cohort. It also accepts local files through `--performance` and `--contracts`. It validates the replacement CSV before replacing the saved snapshot.

## Similarity, roles and valuation

Each position has its own action vector. Midfielders use accurate passes, chances created, expected assists, interceptions, tackles and recoveries per 90. A tied value gets the midpoint of its within-position percentile interval. Cosine similarity ranks eligible players by profile shape. A 90% score describes the angle between vectors and has no interpretation as a probability of transfer success.

K-means fits three groups separately within each position using 20 initializations and a fixed seed. Centroids receive distinct labels according to which assignment best matches predefined action groups. For midfield, those groups are chance creation, ball winning, and passing and recovery. Filtering candidates leaves the underlying peer population and percentiles fixed.

Position-specific ridge regressions estimate log market value from age, age squared, log minutes and action rates. Every prediction holds out the player being valued, including when calculating feature means and scales. A 20% difference from the recorded valuation triggers a flag. The median held-out absolute percentage error is **30%** on this snapshot. This measures same-season agreement with market estimates. Forecasting actual fees would require transfer outcomes and validation on later seasons.

## Qualitative validation

With the cheaper-only filter, **Curtis Jones** ranks first for Rodri at **98.8%**. Both rank highly for passing, but their adjusted accurate-pass rates still differ, at 63.67 and 74.80 per 90 respectively. With a €10m ceiling, **Granit Xhaka** leads at **97.5%**. His passing from deep in Sunderland’s midfield pairing makes him a plausible film-review candidate, while his 45.28 passes per 90 illustrate how much team context a similar profile shape can obscure. This is a check against published tactical analysis. Independent scout ratings and tracking measures such as positioning under pressure would provide a stronger evaluation. [Premier League analysis of Xhaka](https://www.premierleague.com/en/news/4431438/analysis-granit-xhaka-role-in-sunderland-brilliant-start-to-2025-26-season)
