# Touchline on Cloudflare Pages

Pages serves the same dashboard, data snapshots, team assets and sounds used by the existing clients. The Pages Worker handles only `/live/*`. It reads the fixture list, standings, scores, roster changes, matchweek data, match reports and official lineups. Match IDs come from the season index at build time. Live score and commentary polling still run in the browser against the league feed.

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

### Transfers

`/live/transfers/<league>` returns a league's latest deals from FotMob. `/live/rumours/<outlet>` returns transfer headlines from one of the `outlets` in `worker.mjs`, which needs no key. Each outlet has its own address, so a failure never affects the others.

### Quicker scores for LaLiga, Serie A and Ligue 1

`/live/scores/<league>` reads [Highlightly](https://highlightly.net/football-api/documentation/matches/) for these leagues and [OpenLigaDB](https://www.openligadb.de/) for the Bundesliga, which needs no key. Without a Highlightly key, scores come from FotMob's pages.

1. Create a free account at [highlightly.net](https://highlightly.net/) and copy the API key.
2. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open **Workers & Pages**, the `touchline-pl` project, then **Settings → Variables and Secrets**. Add `HIGHLIGHTLY_KEY` with type **Secret**. Production and Preview have separate lists, so add it to both.
3. Deploy again. A secret only reaches new deployments.
4. Open `/live/scores/87` on the new deployment. Without a match that day `matches` is empty, and the gap between `at` and `until` shows what happened: about ten minutes means that the key is missing, five that Highlightly refused the request, and up to an hour that the key works.

The free plan allows 100 requests a day, reset at midnight UTC. One every 95 seconds lasts about two and a half hours. Everyone who opens the site near the same Cloudflare location shares a saved answer, and nothing is requested unless someone has a live match's league open. Never put the key in this public repository.

## Build notes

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
