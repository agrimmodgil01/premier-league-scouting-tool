# Touchline · Premier League Scouting Tool

Search the 2026/27 Premier League roster for replacement players, compare position-specific per-90 actions and inspect market value estimates. The dashboard footer shows the latest published match date. The coverage counts and scouting example below describe the 6 December 2026 snapshot.

## Coverage

The similarity finder and value estimator let you search all 679 official FPL roster entries from 20 clubs, including 213 players with zero minutes. A player who has left may remain listed under their last league club. The profile details show the FPL availability and news. Of the 466 players with minutes, 463 have a complete set of position-specific rates. The three remaining players have their available official totals. Rankings and role clusters require 900 minutes and a complete profile. 135 players qualify in this snapshot.

The **Squad register** contains all 1,576 entries from the league’s published post-summer registration lists, including 461 senior registrations and 1,115 under-21 players and scholars. Search by registered name or club, or filter by list. These counts overlap with the FPL roster. A Details button links a registration to a scouting profile when club and name identify one player unambiguously. [Official squad lists](https://www.premierleague.com/en/news/4706139)

Market values are available for 539 players and contract expiry dates for 516. Dates and values are independent observations. Missing values display as a dash or “Unknown”. Fantasy prices are never used for transfer valuations. Club, age and availability reflect their respective sources.

## Try a scouting brief

Select **Declan Rice**, set **Age under** to **25** and the strict budget to **€30m**. In this snapshot, **Shea Charles** leads at **87.6%** similarity and **€25m**. Compare the per-90 actions to see where the profiles differ. The similarity score describes the shape of the two profiles. Match footage and team context matter when assessing a replacement.

## Run and refresh

Use Python 3.14 and run the following commands from the repository directory.

```sh
python -m pip install -r requirements.txt
python -m streamlit run streamlit_app.py
```

GitHub Actions checks the source feeds every two hours at minute 23 UTC. The [refresh history](https://github.com/agrimmodgil01/premier-league-scouting-tool/actions/workflows/season-data.yml) shows each run and also offers a manual run. The job publishes changed data and fitted profiles together after validation. A match in progress or a missing game report defers publication. Failed checks retain the last published snapshot. Market and contract data follow their providers’ publication dates. The register uses the published summer list.

To run the same refresh locally:

```sh
python refresh_data.py
python -m unittest -v test_scouting
python build_data.py
```

The final command fits the models from the season CSV and writes the player profiles and official register to dist/players.js. Commit the generated players.js and season-v1.json alongside their input data. Streamlit and the standalone dashboard both serve it. Refresh verifies the season, club coverage, match counts and registration coverage before replacing the snapshot. It can also read the same inputs from disk with `--source-dir`.

## Data and models

The roster, season minutes, starts, goals, fantasy assists, expected goals and assists, recoveries, tackles and goalkeeper totals come from the [official FPL feed](https://fantasy.premierleague.com/api/bootstrap-static/). Remaining position-specific actions use Premier League match reports from [FPL Core Insights](https://github.com/olbauday/FPL-Core-Insights). Each rate uses minutes from the same provider as its numerator. Missing match-event coverage leaves a rate unknown. Zero minutes leave all rates undefined.

Transfermarkt contract and value observations are linked by FPL player and club in [pl-catalogue](https://github.com/oladeeayo/pl-catalogue), a compilation for non-commercial use. The [19 November Transfermarkt export](https://huggingface.co/datasets/minmaxxxer/transfermarkt-player-market-values-2026-11) supplies newer observed values where identities and clubs match. The profile shows the reported valuation date or snapshot date. Contracts in this snapshot come from October. No unavailable contract or market value is estimated as a source fact.

Cosine similarity uses within-position percentiles. Three k-means clusters per position describe playing style. Position-specific ridge regressions use age, squared age, log minutes and per-90 actions to estimate log market value. Each prediction holds out the player being valued. The model flags a difference of at least 20% from a recorded value. The median held-out absolute percentage error is about 33% on this snapshot. Small early-season position groups limit precision.

## Android APK

Open the android folder in Android Studio, or use the Gradle wrapper with JDK 21 and Android SDK Platform 36.1 installed. On Windows, run the following from the android folder.

```powershell
.\gradlew.bat :app:assembleDebug
```

The installable test build is written to app/build/outputs/apk/debug/app-debug.apk. Transfer it to an Android 8.0 or newer phone and open it in the phone’s file manager. If prompted, allow that app to install unknown apps.

The APK bundles the dist dashboard and season snapshot. Scouting and registration searches work offline. Club crests and player photos load online. Android 1.1 and later checks the published JSON feed on opening, on returning to the app, and periodically while in use. It keeps the most recent valid snapshot on the device for offline scouting. For public releases, use Android Studio’s Generate Signed App Bundle or APK action and keep the release signing key for future updates.
