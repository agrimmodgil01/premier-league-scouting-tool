# Farpost

Football companion and scouting tool for the Premier League, LaLiga, the Bundesliga, Serie A and Ligue 1, 2026/27 season. One league is on screen at a time. README.md covers features, data sources and model details.

The app was called Touchline until January 2027. Storage keys, message types, file names, the Android package, launcher names and web addresses still say `touchline`: keep them, or installed apps lose their saved choices and updates.

There is no database or app server. GitHub Actions commits JSON to `main`, and one plain-JavaScript dashboard reads it in three places. **Pushing to `main` deploys** the website and the Streamlit backup.

| Host | Entry point | Live data |
|---|---|---|
| Cloudflare Pages (primary) | `cloudflare/build.mjs` copies `dist/` to `cloudflare/site` | `cloudflare/worker.mjs` serves `/live/*` |
| Streamlit (backup) | `streamlit_app.py` inlines everything into an iframe | `postMessage` to Python fragments |
| Android | WebView over bundled `dist/` and `static/` | `ScoutingActivity.liveData` intercepts `/live/*` |

The browser also calls the league API directly for live scores, timelines and commentary.

## `dist/` is source code

Despite the name, edit it by hand. There is no bundler, framework or npm install. Only these files are generated, so never edit them:

- `season-v1.json`, `players.js`: `build_data.py`
- `static/leagues/similarity-v1.json`, `leagues/premier-league/appearances.csv`: `refresh_similarity.py`
- `similarity/history.csv`, `similarity/model.json`: `calibrate_similarity.py`
- `clubs-v1.json`: `refresh_clubs.py`
- `h2h.js`: `build_h2h.py`
- `static/leagues/schedule-v1.json`: `build_schedule.py`
- `static/leagues/<id>/*.json` and `leagues/<id>/*.csv`: `refresh_league.py`

Scripts are classic scripts sharing one global scope, loaded in the order in `index.html`:

- `season.js`: every season-specific date, ID and source link. Python (`season.py`), the Worker build and Gradle also parse it, so keep it as strict JSON
- `motion.js`: every movement and loading shape. New content is put in place first and the movement is drawn over it, so a tap never waits. Change a page inside `turnPage`, redraw scores inside `drawScores`, write league tables with `drawTable`, and show `skeleton(shape, label)` while something loads. Check `canMove()` before moving anything: it is false for reduced motion. Animate only `transform` and `opacity`, and never read a size after changing the page: both make phones redo the whole page. A tab is drawn inside the tap itself. Views within a page change through `swapView`. Both mark `#content` as `.arriving` for a moment, and `style.css` then skips the parts below the first screen: list any new long section there. Never animate the height of a menu
- `leagues.js`: the league on screen, its switcher, and live data for leagues outside England. `pagePulse`, `pageSheets`, `pageCommentary` and `pageFixtures` turn a FotMob page into the shapes of the Premier League feeds, so the other scripts need no second version
- `themes.js`, `theme-appearance.js`: themes for all 96 clubs, each with its `league` and, in `also`, other names to search by. `press` holds the names that headlines use, and `fotmob` a Premier League club's number there. The picker shows one league at a time. Python and Gradle also parse `themes.js`, so keep it as `const teamThemes = <strict JSON>;`
- `fulltime.js`: final results, projected and historical tables, player totals after full time
- `live-alerts.js`: one-second live polling, clocks, follows, notifications and sounds
- `fixtures.js`: schedule and results page
- `all-leagues.js`: the All leagues choice on the fixtures page, `everyLeague`. It needs only `schedule-v1.json` and the live sources. `onAllLeagues()` says whether it is on screen. Opening a match borrows its league through `openAlertFixture`; other tabs return to `chosenLeague`
- `my-club.js`: the My club view of the fixtures page (`onClubHome()`), the club choice and the chooser for the Android widgets. `myClub()` is the chosen club, or else the theme's. It builds on the shapes of the other pages and has no data of its own
- `commentary.js`, `match-centre.js`: live and finished match dialog
- `preview.js`: upcoming match dialog, weather, head-to-head, predicted lineups
- `clubs.js`: squads page, league table, club feed and result polling
- `scouting.js`: pure similarity, valuation and ideal-fit rules, tested in `test_results.js`. Similarity reads `static/leagues/similarity-v1.json`, which covers all five leagues and loads when the finder opens (`loadStyles` in `app.js`)
- `leaders.js`: Clubs and Players switch on the table page, player leader rankings
- `transfers.js`: transfers page, with rumours, confirmed deals, loans and a board by club. The Worker reads and filters the sources (`outlets`, `isTransfer`), so the filter can improve without an app update. A tapped deal opens the player screen (`showDeal`). Headlines are matched to clubs by `name` and `press` in `themes.js`. Deal cards use the Premier League's 500-pixel photo when `officialPhoto` is sure of the player. FotMob's largest photo has 256 pixels, so keep it at about 118 or it looks blurred
- `player.js`: player screen (`#playerDialog`), stacked above the match dialog. Opens from any `data-player` element in a lineup, from the leaders, valuation and register tables and from transfers. `paintPlayer(true)` draws the card first and the rest a frame later. A transferred player who is not in the season data goes by `fotmob-<id>` and is filled in from `/live/player/<id>`, which the Worker reads from FotMob (`playerPage`)
- `style.css`: glass surfaces come from the tokens in `:root`. Never use `backdrop-filter`: it was ten times as much drawing for every frame of a scroll. Keep panel backgrounds to plain colours with the sheen at the top, and animate without `scale` on anything large: panels are thousands of pixels tall
- Logo: the shapes sit once in `.logo-parts` at the top of `index.html`, and `.mark` and `.name` reuse them. The goalposts and the O take `--logo`, or else `--accent`, so they follow the theme and the league. The same mark is drawn in `launch_mark.xml`, `united_mark.xml` (the template for every club's launcher icon), `alert_icon.xml`, `touchline-icon.png`, `touchline-united.svg` and `static/team-assets/<code>.svg`: change them together
- `menus.js`: every drop-down. Use `picker` or `namedPicker` instead of `<select>`, whose list ignores the theme on phones. The button holds `value` and fires `change`
- `touch.js`: dims every tappable element while a finger is on it, without a fade. It changes only `opacity`: it must never measure, add elements or change classes, because it runs on every tap
- `scroll.js`: what the bars do while a page scrolls. On the way down the heading and the menu become small capsules (`#pagePill`, `#dockPill`, `.away`), on the way up they return, and plain shades fade rows out before they reach a bar. A page's own tabs stay at the top on phones (`.tucked` hides them), and `swapView` then returns to the start of the list. On the match screen `#scorePill` takes the title's place. Keep scrolling free: the listener only compares two numbers, `IntersectionObserver` reports the edges, and classes go on the few elements that move, never on `<html>`
- `warm.js`: draws each page and menu once out of sight after the app opens, so that a first tap is as quick as a later one. `rehearse` takes markup, so keep a page's markup in a function of its own (`clubPage`, `finderPage`) that changes nothing. Keep every step under about 15 ms
- `app.js`: routing (`render`), switching leagues (`setLeague`), dialogs, similarity, ideal player, valuation, register, season feed

## Backend

- `refresh_data.py` writes `season.csv` and `registrations.json`. If the squad register page is refused or offline, it keeps the saved register and prints a workflow warning. It raises `AwaitingMatchData` while a match is live or a report is missing. Forwards' dribbles come from the league API because the match reports lack them; if it is offline, each player keeps their last published rate. After a transfer within the league, a player keeps their dated market value but not the old contract.
- `build_data.py` fits profiles, style clusters and value estimates from `season.csv` and `profile_history.json`.
- `build_schedule.py` writes `schedule-v1.json`, a small list of every league's fixtures, results and table, whenever a club feed changes. The Android widgets read it too.
- `refresh_clubs.py` and `match_reports.py` build the club feed. A failed source keeps its previous data.
- `refresh_league.py <league>` builds everything for a league outside England from public FotMob pages. Never use FotMob's `/api/`: its robots.txt forbids it. Each finished match is read once into `leagues/<id>/appearances.csv`; `leagues/<id>/names.json` maps openfootball club names for head-to-head.
- `similarity.py` holds the playing-style calculations, `refresh_similarity.py` builds the feed after new matches and `calibrate_similarity.py` learns the comparison and tests it. Check any change to the calculations against the `tests` it prints. Players are joined across leagues and seasons by FotMob ID; `opta` links them to the Premier League's own data.
- `shrink_crests.py` makes the 128-pixel crests that lists use, in `static/team-assets/small`. Use `largeClubLabel` where a crest is wider than 32 pixels, or it looks blurred.
- `calibrate_profiles.py` builds `profile_history.json` once per season, or a league's own with `--league`.
- `.github/workflows/`: `season-data.yml` runs every two hours. `club-data.yml` runs hourly, plus every ten minutes from 11:00 to 23:59 UTC. `league-data.yml` refreshes the other leagues on a similar schedule.

## Commands

```sh
python -m pip install -r requirements.txt
python -m unittest -v test_scouting test_clubs test_refresh test_leagues test_similarity test_season test_app_version test_streamlit
node cloudflare/build.mjs                    # required before the worker tests
node --test test_results.js cloudflare/worker.test.mjs
python -m http.server 8765 -d cloudflare/site  # quick preview, /live/* returns 404
```

Production uses Python 3.14 and Node 22 or newer. `.github/workflows/tests.yml` runs every suite on pull requests. Use `wrangler pages dev` (see `cloudflare/README.md`) to preview with live data. Build and test Android from `android/` with `./gradlew :app:assembleDebug :app:testDebugUnitTest`.

## Rules when changing things

- **New script in `dist/`:** add it to `index.html` with `defer`. Streamlit inlines the same list.
- **New or changed `/live/*` data:** update the Worker, `streamlit_app.py` and `ScoutingActivity.java` together.
- **Feed format:** installed Android apps read the JSON on `main` with older code. Add fields, but do not rename or remove them. `applySnapshot` and `validClubs` reject feeds they do not recognise.
- **Alert logic exists twice:** `live-alerts.js` and `MatchAlerts.java` share event keys to avoid duplicate notifications. Change both. The same goes for `pageTimeline` in `leagues.js` and `LeaguePage.java`, and for `scoreSteps` in `live-alerts.js` and `QuickScores.step`, which are tested against the same saved page and readings.
- **Alert sounds:** `MatchSound` in `MatchAlerts.java`, `alertSounds` in `live-alerts.js`, `cloudflare/build.mjs` and `streamlit_app.py` list the same files from `res/raw`. Android never changes the sound of a channel it has created, so give a new recording a new file name and put the old one in `replaces`, which carries over a silenced channel.
- **Goals outside England arrive twice:** first as a bare score, later with a scorer from FotMob. `score|1-0` keys join the two, so the page only completes the notification that is already out. A goal taken away releases its key.
- **Android alerts when closed:** `MatchTracker` is on by default and starts from exact alarms. `USE_EXACT_ALARM` needs no setup, but Google Play allows it only for alarm and calendar apps, so a Play release would have to go back to asking. Post a goal first and look up details afterwards: the league’s feeds can return a copy two minutes old when nobody has asked for a while.
- **Android widgets:** `ClubWidget` draws three widgets, each in two layouts that follow the size on the home screen. `ClubDay` decides what they show, without the network. `{type:'club'}` from the page names the club, `{type:'widget'}` asks the launcher to add one, and `/live/widget/<kind>` is the page's picture of it. A job reads scores once a minute only while one of the shown matches is on, and `MatchTracker` passes on what it reads, always after the alerts. RemoteViews allow few kinds of element, so run `ClubWidgetTest` with `WIDGET_PICTURES=<folder>` to draw every state and look at them.
- **FotMob page age:** FotMob renews a match page every 10 to 13 minutes and a league page about hourly, and no allowed page is faster. Live scores outside England therefore come from match pages. `X-Fresh-Until` (Worker, `ScoutingActivity`) says when to read again, and `pageQuiet`/`LeaguePage.quiet` skip reads around kickoff so that a "not started" copy is not kept. Change both sides together.
- **Two score sources:** outside England, `/live/scores/<league>` (the Worker's `quickScores`) carries scores sooner than FotMob. The app and Streamlit read it from the website, because Highlightly's key is the Cloudflare secret `HIGHLIGHTLY_KEY` and allows 100 requests a day: keep its 95 seconds. On the All leagues page its leagues take turns (`sharing` in `pollScores`), so the page uses no more of that allowance than one league does. `latestScore` shows whichever source changed last; `newestPage` and `LeaguePage.written` drop older copies of a page. Never label a score as delayed.
- **Transfer news:** show a headline exactly as written, with its outlet and a link to the outlet's page. Only add an outlet that allows its headlines to be shown: ESPN's feed rules do, the owner checked the BBC's, and the others post on Bluesky from verified accounts or, for Transfermarkt, one named after its own web address. An outlet's `reporters` count only for links to its `site`. BBC Sport's feed mixes in women's football, which `feedStories` leaves out by position. CBS Sports and Football Italia forbid automated reading. Sky Sports forbids automated reading in its terms. The app and Streamlit read `/live/transfers/*`, `/live/rumours/*` and `/live/player/*` from the website.
- **League code:** use `atHome()` for anything only the Premier League has. `setLeague` swaps state without a reload, so reset any new league-specific global there and check `league` again after every `await`. Bells carry their own league and club codes in `watch`.
- **Adding a league:** follow "Adding a league" in `NEW_SEASON.md`.
- **Tests read source text:** `test_results.js` slices functions out of `dist/*.js` by name, so renaming or moving functions can break it.
- **Dialog order:** Android's back button closes the first open `dialog` in `index.html`, so keep `#menuDialog` first, and `#playerDialog` and `#leagueDialog` ahead of `#dialog`.
- **Never add a match to player totals twice.** Live totals always start from the fitted snapshot.
- **Seasons:** never write a season, year or season ID outside `dist/season.js`; `test_season.py` fails if you do. Follow `NEW_SEASON.md` for the yearly changeover.
- **Phone navigation:** below 1021px `nav` becomes the bottom dock. Similarity, Ideal player, Value and Register share its Scout tab through `#scoutSwitch`.
- Escape feed text with `escapeText` before inserting HTML. Check `currentView()`, not `location.hash`, because Streamlit runs in an iframe.
- Bots commit data to `main` many times a day. Pull before pushing, and leave generated data out of feature commits.
- **App releases:** any change to `android/`, `static/` or hand-written files in `dist/` needs a higher `versionCode` and a new `versionName` in `android/app/build.gradle`. `check_app_version.py` enforces this on pull requests. Merging it makes `release.yml` publish a GitHub release with an APK signed by the `ANDROID_KEYSTORE_BASE64` secret. Never change that key: phones refuse updates signed with another one.

## IDs

- FPL player `id` joins the season data. `kit` is the Opta player code used by the league API. `fotmob` is for photos and ratings.
- `clubCode` is the league club code. FPL team IDs (1–20) map to it through `fplTeams`.
- A fixture's `code` is the seven-digit league match ID. `matchSources` maps it to a FotMob match.
- Outside England every ID is FotMob's: match `code`, `clubCode`, and player `id`, `kit` and `fotmob`. Player IDs can clash with Opta codes, so never look one up in another league.
