# Touchline on Cloudflare Pages

Pages serves the same dashboard, data snapshots, team assets and sounds used by the existing clients. The Pages Worker handles only `/live/*`. It reads the fixture list, standings, roster changes, matchweek data, match reports and official lineups. Match IDs come from the season index at build time. Live score and commentary polling still run in the browser against the league feed.

## Production

Connect the GitHub repository to Pages with these settings.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `cloudflare` |
| Framework preset | None |
| Build command | `node build.mjs && node --test worker.test.mjs` |
| Output directory | `site` |
| Node.js | 22 or newer |

The build needs no credentials or package installation. Leave the GitHub squad and season workflows enabled. The client also checks the published data feeds independently of Pages builds. If configuring build watch paths, include the shared `dist`, `static` and Android sound assets as well as `cloudflare`. Keep the generated `site` directory out of source control.

## Local checks

Run from the repository root.

```sh
node cloudflare/build.mjs
node --test test_results.js cloudflare/worker.test.mjs
cd cloudflare
npx wrangler@4.176.0 pages dev site --compatibility-date 2026-01-01
```

Check the schedule, open a completed match and select a Timeline event. Confirm that Commentary loads the selected entry. Check a scheduled match, league standings, a club theme and the scouting views.

## Backup

Keep [the Streamlit deployment](https://touchline-pl-scouting.streamlit.app/) on `main` with `streamlit_app.py` as its entry point. It serves the embedded version with its own Python data handlers. The Pages deployment does not redirect or depend on that host. Browser permissions, follows and theme selections belong to each origin. Android continues using the bundled dashboard.
