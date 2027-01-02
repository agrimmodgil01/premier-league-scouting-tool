# Farpost · Football companion and scouting tool

[Open Farpost.](https://touchline-pl.pages.dev/) · [Streamlit backup](https://touchline-pl-scouting.streamlit.app/)

Cloudflare Pages deploys the dashboard from `main`. A [Cloudflare Worker](cloudflare/README.md) serves live match data. The backup uses the same dashboard with its own Streamlit data handlers and may need to wake up after inactivity.

Search the 2026/27 Premier League roster for replacement players, compare position-specific per-90 actions and inspect market value estimates. The dashboard footer shows the latest published match date. The coverage counts and scouting example below describe the 6 December 2026 snapshot.

## Leagues

Use the league button beside the logo to switch between the Premier League, LaLiga, the Bundesliga, Serie A and Ligue 1. Every tab then shows that league, and the app reopens on your last choice. Match alerts keep working for every league you follow.

Choose **All leagues** to see every league's fixtures, live scores and results on one page, a day at a time. Select a match to open it, or a league's name to go to that league. Squads, Table, Transfers and Scout keep showing the league you chose last.

The leagues outside England work the same way with different sources. Squads, injuries, results, match statistics and live scores come from public [FotMob](https://www.fotmob.com/) pages, which can update later than the Premier League's own feed. Squad lists replace the official register, which only the Premier League publishes. Commentary is written from the recorded events and shots. Player totals update with the next data refresh after full time. Head-to-head results start in 2012/13 (2013/14 for Serie A and 2014/15 for Ligue 1) and come from [openfootball](https://github.com/openfootball/football.json), which is in the public domain. The [league refresh](https://github.com/agrimmodgil01/premier-league-scouting-tool/actions/workflows/league-data.yml) runs hourly, and every ten minutes from 12:00 to 23:59 UTC.

FotMob renews a match page about every ten minutes. During a match, a second free source brings the score sooner, for the league on screen and for Android alerts:

| League | Quicker scores |
| --- | --- |
| Premier League | Not needed. The league's own feed is read every few seconds |
| Bundesliga | [OpenLigaDB](https://www.openligadb.de/), checked every 30 seconds. Volunteers enter its data, which is licensed under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) |
| LaLiga, Serie A, Ligue 1 | [Highlightly](https://highlightly.net/), checked every 95 seconds. It needs a free key, see the [Cloudflare guide](cloudflare/README.md) |

Goal scorers, lineups and statistics still come from FotMob, and so do scorers' names in match alerts. Whichever source changed last sets the score, so an older copy cannot undo a goal but a goal disallowed by VAR still comes off. If a source is down, or its free requests for the day are used up, FotMob's pages carry on alone.

The sections below describe the Premier League unless they say otherwise.

## My club

**Fixtures** opens on your club: its next or live match, place, points and form, other matches, player fitness, a short table and transfer news that names it. The club is the one of your theme until you pick another with **Change club**. **All matches** brings back the full list, and Farpost remembers which of the two you used last.

On Android, **Home screen widgets** at the bottom of that page adds any of three widgets for the same club, each wide or small:

- **Scoreboard:** the kickoff time, then the score with each team's scorers under its name
- **Club card:** the next match or result, place, points and form in the club's colours
- **Matchday list:** your match first, then others of that day or matchweek

Tap a match to open it. During a match the widgets read new scores about once a minute, or sooner for a match whose alerts you follow. Android may hold updates back while the screen is off and catches up when you wake the phone.

## Upcoming fixtures

Capacity uses the [Premier League’s 2026/27 stadium guide](https://www.premierleague.com/en/news/4725666), including seasonal seating restrictions. [Open-Meteo](https://open-meteo.com/en/docs) provides the weather under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Farpost uses the stadium coordinates and the nearest 15-minute forecast to kickoff in UTC, rounds temperatures to whole degrees Celsius and converts weather codes to short labels. The preview caches forecasts for 15 minutes. Coverage extends up to 16 days including today, depending on availability.

Select a scheduled fixture and use Preview, H2H or Table. Swipe on touchscreens or use the tabs and arrow keys. Times follow the device time zone. Preview uses each club's last five completed Premier League results, scored from that club's perspective. Venue details come from the league match feed, with the usual home ground labelled separately when unconfirmed. The schedule and standings use the same automatic checks as Fixtures and Table.

H2H covers the Premier League from 1992/93. Current results are combined with a filtered and reformatted extract of [English Football League Data](https://github.com/seanelvidge/England-football-results), compiled and maintained by Sean Elvidge and licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). To rebuild the through-2025/26 archive for the 2026/27 clubs, download League_Results.csv from that project and run `python build_h2h.py League_Results.csv`.

## Coverage

The similarity finder and value estimator let you search all 679 official FPL roster entries from 20 clubs, including 213 players with zero minutes. A player who has left may remain listed under their last league club. The profile details show the FPL availability and news. Of the 466 players with minutes, 463 have a complete set of position-specific rates. The three remaining players have their available official totals. The Value estimator’s **Include full roster** switch also shows unranked players. At the default 900 weighted minutes, 267 players qualify, up from 135 with the previous current-season cutoff. At 300 weighted minutes, 378 qualify.

The **Squad register** contains all 1,576 entries from the league’s published post-summer registration lists, including 461 senior registrations and 1,115 under-21 players and scholars. Search by registered name or club, or filter by list. These counts overlap with the FPL roster. A Details button links a registration to a scouting profile when club and name identify one player unambiguously. [Official squad lists](https://www.premierleague.com/en/news/4706139)

Market values are available for 539 players and contract expiry dates for 516. Dates and values are independent observations. Missing values display as a dash or “Unknown”. A player who moves between league clubs keeps their last dated market value, while the contract stays unknown until the source lists the new one. Fantasy prices are never used for transfer valuations. Club, age and availability reflect their respective sources.

## Player leaders

Open **Table** and choose **Players** to rank players by goals, assists, expected goals, expected assists, clean sheets, saves, tackles or ball recoveries. Filter by club or position, and select a player for their details. Equal totals share a rank. Every total uses the official FPL count, so assists can differ from other sources, and a clean sheet needs at least 60 minutes. Totals update after full time.

## Transfers

Open **Transfers** for the league on screen. A card above the tabs counts down to the day the window closes.

- **Rumours** lists transfer stories from the last three weeks. Each one names its outlet and its writer where the source gives one, keeps the original headline and opens the full story on the outlet's own page. Stories about the whole market follow under **Across Europe**.
- **Confirmed** shows the latest 100 deals as player cards in club colours, with the fee, FotMob's market value and the length of the deal. **Loans** lists the loans among them. Select a player in either view to open the [player screen](#player-screen).
- **By club** counts each club's signings, departures and stories since the month before the window opened. Select a club for the details.

| Source | Used for |
| --- | --- |
| [ESPN](https://www.espn.com/espn/news/story?page=rssinfo) | Its public news feed |
| BBC Sport | Its public football news feed |
| The Athletic, with David Ornstein and its Aston Villa, Everton and Newcastle reporters | Verified Bluesky accounts |
| The Guardian | Verified Bluesky account |
| The Independent, by Miguel Delaney and Richard Jolly | Their verified Bluesky accounts |
| Transfermarkt | Its Bluesky account, named after its own web address. Last seven days only, because its round-ups change daily |
| kicker (German) | Verified Bluesky account, for the Bundesliga |
| Diario AS (Spanish) | Verified Bluesky account, for LaLiga |
| [FotMob](https://www.fotmob.com/) | Confirmed deals and loans |

The website checks each source about every five minutes, and the Android app and Streamlit read the result from it. A word filter picks out transfer stories, so one can be missed or misplaced. Headlines belong to their outlets.

## Player screen

Select any player in a lineup, on the pitch or the bench, to see their season. This works on Squads, in match previews and in live or finished matches. The player tables and the **Confirmed** and **Loans** transfers open the same screen. Swipe, or use the arrows, to move through the same list, and use Back to return to where you were.

Goals, assists, expected goals and assists, clean sheets, saves, tackles and recoveries match the player leaders. Other season stats come from the Premier League when the screen opens. Average ratings and recent appearances use the saved match reports. The bars compare adjusted per-90 rates with others in the same position.

A player in a transfer who has left the league, or is new to it, is not in the season data. Their screen shows the deal at once, then this season's totals, last five games and details from their [FotMob](https://www.fotmob.com) page.

## Minutes, confidence and stabilization

Both scouting views share a 300–1,800 weighted-minute slider, initially 900. Rankings require a current appearance and complete current position-specific rates. Past Premier League minutes contribute at half weight only when the stable Opta player code and FPL position group match. For example, 600 current minutes and 1,500 last season give 1,350 weighted minutes. Players with no comparable history use current data alone. The badges describe sample size: below 600 weighted minutes is low, 600 to below 1,200 is moderate, and 1,200 or more is larger. Unranked players remain available through the full roster.

Each action rate is an empirical-Bayes estimate. Multiply each season’s per-90 rate by its weighted minutes, add the current position’s minutes-weighted mean multiplied by the action’s prior minutes, then divide by the sum of those weights. A missing historical action contributes zero exposure to that action. Ranking, roles and regression use these adjusted rates; the rate table preserves current observations alongside the adjusted figures.

Prior strengths are estimated on odd/even 2025/26 gameweeks. For each position and action, squared differences between the halves estimate sampling noise, and covariance between halves estimates between-player variance. Their ratio gives prior minutes. Bounds are 90–450 for passing volume and long distribution, 600–1,800 for goals, fantasy assists, xG and xA, and 150–1,200 for other actions. These bounds are modeling choices. For forwards, the fitted priors are 1,361 for goals and 1,800 for assists. For midfield passing, the prior is 90.

### Threshold validation

The same 177 returning players had at least 1,200 minutes in 2025/26, 300 in 2026/27 through 6 December, and the same position in both seasons. Within each player, historical rates use whole gameweeks up to the first crossing of the threshold. The target is the next season’s observed rate. We summarize Pearson correlations across 22 nonconstant position/action pairs with at least ten matched players per pair. The four thresholds use identical players within each pair.

| Historical minutes | Median next-season correlation | Current profiles at this weighted cutoff |
| ---: | ---: | ---: |
| 300 | 0.369 | 378 |
| 600 | 0.415 | 329 |
| 900 | 0.489 | 267 |
| 1,200 | 0.520 | 214 |

The stability preset chooses the lowest tested threshold within 0.03 of the best median correlation. That rule selects 1,200, the highest threshold tested. A plateau beyond it has not been established. The default of 900 keeps broader coverage. Results concern repeatability of performance measures in returning players, not transfer-fee prediction. Only 11 forwards qualified for validation. The archive and thresholds stay fixed during the two-hour live refresh.

To reproduce the calibration, use the 6 December season CSV from commit 8653430 and run `python calibrate_profiles.py <cache-directory>`, followed by `python build_data.py`. The script downloads and caches the 38 gameweeks and player-code crosswalk and writes history, action-specific priors, and per-action validation results into `profile_history.json`. [Historical match and FPL data](https://github.com/olbauday/FPL-Core-Insights/tree/main/data/2025-2026)

## Similarity finder

Select a player and the finder ranks those who play the same way, in one league or in all five. It uses what players did in their matches, and nothing from market values or reputation.

| Part | How it works |
| --- | --- |
| Profile | 30 actions per 90 minutes and 7 shares, such as line-breaking passes, duels won and touches in the box. Goalkeepers have 16 actions of their own. Every action is relative to the league's average |
| Place | Where a player starts on the lineup drawing: how far up, how wide and on which side. Midfielders and forwards share one pool, because sources disagree about wingers |
| Recency | A match counts half after 180 days. Last season fills in small samples, and 300 minutes of average play are added to everyone |
| Style match | A Mahalanobis distance learned from players seen in two separate sets of matches. Steady actions count more, and actions that always move together count once. 90% is typical for one player compared with their own earlier matches, and 25% for two random players |
| Level | Average match rating against the league's average, plus the league's strength, as a place among the same position in five leagues. Strength comes from 110 players who changed league. Goalkeepers have no level, because their ratings do not repeat |
| Confidence | From the less seen player's weighted minutes: low under 600, medium under 900, high from 900 |

**How accurate it is.** Each profile from last season was compared with everyone's profile from this season. A good measure of style should find the same player again. Players used to learn the comparison were never used to test it.

| Test, in the top five of all five leagues | Players | Result |
| --- | ---: | ---: |
| Same club a season later | 459 | 73% |
| After a change of club | 127 | 47% |
| Goalkeepers | 66 | 50% |

The previous version, six percentiles compared by cosine, found 18% and 11% in the same kind of test. Adjusting for possession and for the strength of each opponent was tested too. Neither predicted a player's next matches better, so neither is used. Match data cannot show runs without the ball, sprint speed or how a player fits a coach's plan.

`refresh_similarity.py` updates `static/leagues/similarity-v1.json` at most every three hours, after new matches. `calibrate_similarity.py` learns the comparison once or twice a season. `similarity.py` holds the calculations.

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

The roster, season minutes, starts, goals, fantasy assists, expected goals and assists, recoveries, tackles and goalkeeper totals come from the [official FPL feed](https://fantasy.premierleague.com/api/bootstrap-static/). Remaining position-specific actions use Premier League match reports from [FPL Core Insights](https://github.com/olbauday/FPL-Core-Insights). Forwards' dribbles come from the Premier League, because the match reports stopped recording them. Each rate uses minutes from the same provider as its numerator. Missing match-event coverage leaves a rate unknown. Zero minutes leave all rates undefined.

Transfermarkt contract and value observations are linked by FPL player and club in [pl-catalogue](https://github.com/oladeeayo/pl-catalogue), a compilation for non-commercial use. The [19 November Transfermarkt export](https://huggingface.co/datasets/minmaxxxer/transfermarkt-player-market-values-2026-11) supplies newer observed values where identities and clubs match. The profile shows the reported valuation date or snapshot date. Contracts in this snapshot come from October. No unavailable contract or market value is estimated as a source fact.

The similarity finder has [its own section](#similarity-finder). The radar on the ideal player page and the bars on the player screen use within-position percentiles. Three k-means clusters per position describe playing style. Position-specific ridge regressions use age, squared age, log minutes and per-90 actions to estimate log market value. Each prediction holds out the player being valued. The model flags a difference of at least 20% from a recorded value. The median held-out absolute percentage error is about 34% on this snapshot. Small early-season position groups limit precision.

## Fixtures and live scores

On the website and Android 1.12.0+, open **Fixtures** to see live matches and the remaining schedule. The top of the page shows the match in play or the next kickoff at its ground, and wide screens add the league table beside the schedule. **Results** includes every completed Premier League match this season. Both lists support club and matchweek filters. Kickoffs use the device's local time zone. The FPL fixture feed supplies scores and match minutes. A scheduled kickoff alone does not mark a match as live.

Open a live match or a result for **Lineups**, **Timeline** and **Stats**. While a match is live, Farpost checks its scoreboard every second on the Fixtures screen and checks live team stats in an open match. The clock uses the league’s half-start timestamps. The league caches its score and timeline for around five seconds and team stats for around 30 seconds. Actual updates can take longer. FotMob ratings and full reports refresh separately every 30 seconds, with confirmed league lineups as a backup.

Open **Fixtures → Team alerts** to follow clubs for the season. Use the bell beside a scheduled or live fixture to follow or mute that match. Alerts cover kickoff, goals, penalties, red cards, VAR decisions, half time, the restart and full time when reported. Choices are local to this browser or device. Closing the website stops web alerts.

On Android, alerts also arrive with the phone locked or Farpost closed. Following a first team or match asks for notifications and for battery use without limits, because Android may otherwise pause a check while the phone sleeps. Farpost then wakes the phone for the reminder, two hours before kickoff for lineups, and for the match itself. During play it checks every five seconds, each match on its own, and a quiet ongoing notification shows the score. It starts again if the phone closes it, stops at full time or after four hours, and asks for moved kickoff times every three hours during the last two days. **Fixtures → Team alerts** shows whether anything still needs setting up. **Test with the phone locked** sends three test alerts, after ten seconds, one minute and three minutes, the same way a match does. **Alert history** lists what the phone sent and when tracking started or stopped. Android 15 and later can make alerts that follow each other within two minutes quieter. **Notification cooldown** in Android’s settings turns that off. **Turn off** stops all of this.

Expand the ongoing notification to see simultaneous matches. Goal alerts appear as soon as a goal is read and show the score after it. The scorer and assist are added to the same notification when they arrive. Outside England the alert comes from the quicker score source, and FotMob adds the scorer without a second sound. If that source takes a goal away, **Score corrected** follows once the next reading confirms it. Alerts ask to be shown on the lock screen. Your phone’s lock-screen settings control what appears.

Each kind of alert has its own sound: whistles for the match clock, a crowd cheer for goals, own goals and scored penalties, and separate sounds for penalties, missed penalties, red cards, VAR decisions, lineups and the kickoff reminder. Only a suspended match keeps the phone’s usual sound. Android lists each sound in Farpost’s notification settings and honours silent Match alerts. On the website, keep the dashboard open and interact with it to allow browser audio.

For Windows banners, open **Fixtures → Team alerts → Desktop notifications**, select **Enable**, allow the site in your browser and select **Send test**. Follow a team or match to receive alerts while the window is minimized, a different tab is active or another app has focus. Click a match notification to return to its report. **Turn off** stops desktop banners without changing your follows or in-app alerts. Leave the tab open. Sleeping tabs and browser background limits can delay updates. If banners are missing, check site permissions, Windows notification settings for your browser and Do not disturb.

Under **Fixtures → Team alerts → Test notification sounds**, tap a sound to play or stop it. Previews work without following a team, enabling live tracking or posting a test notification. Android uses the saved notification channel sounds and includes **Other alerts** for the phone’s regular match alert tone. The website previews the bundled clips.

Android’s ordinary background job remains as a slower fallback. No push server is used: the phone reads the feeds itself. Force-stopping the app or losing the connection still prevents alerts.

The match pitch shows starters with red arrows for departures. Open **Bench** for incoming players, including both arrows if a substitute later came off. Each football represents one credited goal and each boot one assist. Own goals are marked on the scoreboard and excluded from player goal totals.

The club refresh retains completed reports as the season progresses. To rebuild fixture links and backfill missing historical reports, run `python refresh_clubs.py --results-only --archive`. This links fixtures by the unique home and away pairing for this league season, then checks the match date and score before storing a completed report.

## Android APK

Download the latest version from [Releases](https://github.com/agrimmodgil01/premier-league-scouting-tool/releases). Merging a new `versionName` to `main` publishes a release automatically.

Every APK must be signed with the same key, or phones refuse the update. Save that keystore, encoded as Base64, in the repository secret `ANDROID_KEYSTORE_BASE64`. An Android Studio `debug.keystore` needs nothing else. For any other keystore, also set `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and, if it differs, `ANDROID_KEY_PASSWORD`. Without the first secret, releases are published without an APK. Add the secret and run the [Android release workflow](https://github.com/agrimmodgil01/premier-league-scouting-tool/actions/workflows/release.yml) to attach it.

Open the android folder in Android Studio, or use the Gradle wrapper with JDK 21 and Android SDK Platform 36.1 installed. On Windows, run the following from the android folder.

```powershell
.\gradlew.bat :app:assembleDebug
```

The installable test build is written to app/build/outputs/apk/debug/app-debug.apk. Transfer it to an Android 8.0 or newer phone and open it in the phone’s file manager. If prompted, allow that app to install unknown apps.

The APK bundles the dist dashboard and season snapshot. Scouting and registration searches work offline. Club crests work offline too. Player photos load online. Android 1.1 and later checks the published JSON feed on opening, on returning to the app, and periodically while in use. It keeps the most recent valid snapshot on the device for offline scouting. For public releases, use Android Studio’s Generate Signed App Bundle or APK action and keep the release signing key for future updates.

## Current squads

Choose **Current squads**, pick a club, then select one of its last five completed Premier League fixtures. Result buttons show wins, draws and losses from the selected club’s perspective. Open a result to see both lineups, benches, player ratings, goals, substitutions, cards and foul totals from the public FotMob match report. Results can appear before the detailed report is available. The pitch uses the league’s recorded formation, starting XI, shirt numbers and captain for that fixture. The current squad comes directly from the [Premier League squad service](https://www.premierleague.com/en/clubs). The manager comes from the [current season personnel table](https://en.wikipedia.org/wiki/2026%E2%80%9327_Premier_League#Personnel_and_kits), which can change between matches. The medical list reflects injured and doubtful players in [official Fantasy Premier League team news](https://fantasy.premierleague.com/player-news). Illness and fitness doubts are included. Suspensions and departures are excluded.

The [hourly club refresh](https://github.com/agrimmodgil01/premier-league-scouting-tool/actions/workflows/club-data.yml) runs independently of the match-stat pipeline. It checks all three sources, tracks verification dates, and publishes changed sections to `dist/clubs-v1.json`. A failed source keeps its previous data and verification date, and the workflow flags the failure. The web app and Android 1.4+ read the same feed on opening, while in use (every 15 minutes), and on reconnect. Android includes an offline snapshot and caches the latest validated update. Source changes become visible after publication and the next client check.

The website and Android 1.10.2+ check the [FPL fixture feed](https://fantasy.premierleague.com/api/fixtures/) from every page on opening, reconnect and return to the foreground. While visible, they check every 30 seconds around matches and every five minutes otherwise. Last Five accepts a full-time result once FPL marks a started 90-minute game provisionally finished or publishes the final score. “Checked” shows the latest successful check in local time. Streamlit shares responses for 25 seconds.

The league table verifies the Premier League’s official standings against completed results. If official positions lag, a provisional table uses those results, carries forward any published points adjustments and orders ties by goal difference, goals scored and then name. Official positions replace it when the totals agree.

Player totals use official FPL season and gameweek records. Finished clubs can update while other games are live. Advanced per-90 actions follow the corresponding FPL Core Insights report. Each check starts from the same fitted snapshot to avoid counting a fixture twice. Adjusted profiles, percentiles and model estimates stay on that snapshot until all reports and starts agree. The matchday workflow requests updates every ten minutes from 11:00 through 23:59 UTC, including a model rebuild when the table is ahead of the snapshot. Schedule and source delays are possible. Run `python refresh_clubs.py --results-only` for just results, reports and standings.
