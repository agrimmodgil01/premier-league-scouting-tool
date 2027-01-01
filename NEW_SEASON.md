# Starting a new season

Do everything on one branch and merge it once the tests pass. Start after the first matchweek has finished: the
season refresh needs completed matches and their published reports. Until you merge, the site keeps showing the old season.

## 1. Settings

Edit `dist/season.js`. It is strict JSON after `const seasonConfig = `, because Python and Gradle read it too.

- [ ] `label`, `previousLabel`, `id`, `key`, `firstMonth`, `endMonth`, `matchPrefix` and `previousMatchPrefix`.
      `endMonth` is the first month after the season. `test_season.py` checks that they agree.
- [ ] `teamCodes`: league club codes in FPL team order, 1 to 20. They come from `teams[].code` in the
      [FPL feed](https://fantasy.premierleague.com/api/bootstrap-static/).
- [ ] `matchesUrl`, `previousMatchesUrl`, `catalogueUrl`, `personnelUrl` and `registerUrl`. Open each one to check that it exists.
- [ ] `valuesUrl` and `valuesDate`: set both to `null` unless there is a new one-off Transfermarkt export.

- [ ] `windows` for each league: when each transfer window opens and closes. Add the summer window too. Give a closing time in UTC only when it is certain.

## 2. Promoted and relegated clubs

- [ ] `dist/themes.js`: colours, ground, photo and credit for each club. `kit` and `kitDeep` colour player cards and match backgrounds.
      Do this for every league: `test_season.py` compares the themes with each league's clubs. `accent` must be light enough to read on black.
      `press` lists the names that headlines use, and Premier League clubs need their `fotmob` number.
      Photos come from Wikimedia Commons under a licence that allows reuse. Shrink them to 1280 pixels wide and about 150 KB, because the Android app carries all of them. Outside England `photo` is optional: without one, the theme keeps the default stadium.
- [ ] `static/team-assets/<code>.png`, `.svg` and `.webp`: crest, icon and stadium images. Then run `python shrink_crests.py` for the small crests in lists. Crests are 320×320 with a white outline. Render them from `resources.premierleague.com/premierleague/badges/rb/t<code>.svg`.
- [ ] `venueData` in `dist/preview.js`: capacity and coordinates. Update the guide link in `README.md` and recheck every ground.
- [ ] `CLUB_NAMES` in `refresh_data.py`: only for clubs whose FPL name is shortened.

## 3. Data

Run these in order from the repository root.

```sh
python refresh_data.py                     # season.csv and registrations.json
python calibrate_profiles.py .calibration  # profile_history.json, from last season's 38 gameweeks
python build_data.py                       # dist/season-v1.json and dist/players.js
python refresh_clubs.py                    # dist/clubs-v1.json
python build_h2h.py League_Results.csv     # dist/h2h.js
```

- `.calibration` is only a download cache. Do not commit it.
- The 2026/27 match reports have no dribbles, so the calibration stops for that season unless the source has filled them in.
  Use the league's season totals for forwards instead, as `dribble_rates` in `refresh_data.py` does.
- `League_Results.csv` comes from [English Football League Data](https://github.com/seanelvidge/England-football-results)
  and must include last season. `build_h2h.py` stops if a club has never played in the Premier League; handle that club there.
- [ ] Run the calibration and `build_data.py` again once regular starters have about 900 minutes. Before players reach 300
      minutes, the script keeps the previous sample-size thresholds. Then update the figures in `README.md`.

## 4. Other leagues

Repeat this for every league after the first in `leagues` in `dist/season.js`, starting after its first matchweek.
The commands use LaLiga as the example.

- [ ] Delete the old `leagues/<id>/appearances.csv`, `season.csv` and `static/leagues/<id>/clubs-v1.json`.
- [ ] `leagues/<id>/names.json`: add the promoted clubs' FotMob IDs and set the relegated ones to `null`.

```sh
python refresh_league.py laliga --setup                     # feeds, crests and head-to-head
python calibrate_profiles.py .calibration --league laliga  # last season's rates, one page per match on the first run
python refresh_league.py laliga --contracts 600
```

Then build the similarity finder's feed once, for every league together. Delete the old
`leagues/premier-league/appearances.csv` first.

```sh
python calibrate_similarity.py .calibration    # last season's playing styles, in similarity/history.csv
python refresh_similarity.py --reports 400 --every 0
python build_schedule.py                     # static/leagues/schedule-v1.json, for All leagues
```

- [ ] Run the first two again in winter, once every league has played 90 matches. Only then can the script learn how to compare
      players, measure the strength of each league and test itself. Until then it keeps the saved `similarity/model.json`.

### Adding a league

Add it to `leagues` in `dist/season.js`: `fotmob` is the number in its FotMob address, `history` its openfootball file
and `since` the first season that file covers. `windows` holds its transfer windows. `scores` is optional and names a source in `quickScores` in
`cloudflare/worker.mjs` with the league's ID there. Without it, scores come from FotMob's pages.

Run `calibrate_similarity.py` again too: a league without a strength in `similarity/model.json` stops the similarity feed.

Create `names.json`, using every club name that openfootball has used since then, and run the commands above. The
website, the backup, the app, the refresh job and `test_leagues.py` read the same list. The Worker matches clubs in the
quicker source by name, and logs "Unknown clubs" for a name that is missing from `names.json`.

## 5. Release

- [ ] Update the season in `README.md` and `CLAUDE.md`, and run every test listed in `CLAUDE.md`.
- [ ] Check the site with `wrangler pages dev`: every page, one match preview and one finished match.
- [ ] Bump `versionCode` and `versionName`, and release the Android app on the same day. Older versions reject the new
      season's data and keep showing the old season.
- [ ] Merge, then confirm that the next scheduled data run succeeds.
