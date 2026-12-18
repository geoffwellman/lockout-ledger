# Working in this repository

Notes for coding agents, and for people who want the short version. `README.md` covers setup in full and `CONTRIBUTING.md` covers pull requests.

## What this is

A public tally of reports from people locked out of AI coding tools, and a three.js browser game about it (*Antigravity 403: Please, Sir*). Google Antigravity is the only provider tracked so far: reports are collected from the Google AI Developers Forum and X. A Cloudflare Worker with a D1 database serves the API and does the collecting.

## Commands

```sh
bun install
bun run dev          # game and data page on http://localhost:4030, using fictional sample reports
bun run build        # must pass before you finish
bun run cf:dry-run   # must pass if you touched worker/ or wrangler.jsonc
bun run db:local     # local D1 database loaded with the samples
npx wrangler dev     # the Worker on http://localhost:8787 (run build and db:local first)
bun run sample:data  # rewrite sample-data/ after changing scripts/make-sample-data.mjs
```

There is no test suite and no linter. Check your change by building, then loading the page or playing the part you changed, and say what you checked.

## Where things are

- `src/main.js` is the game's entry point; `src/world/` is the hall and its machinery; `src/side/` is the after-hours fight in the basement.
- `src/dataPage.js`, `src/dataCharts.js` and `src/dataLabels.js` are the `/data` page. `src/analyticsPage.js` is `/analytics`.
- `worker/index.js` holds the API routes and the two scheduled jobs. `worker/guards.js` holds the request guards. `worker/socialIngestWorker.js` collects from the forum and X.
- `server/` holds logic the Worker imports as well as the local Bun API: `caseQuality.mjs` decides which posts count as a report, `publicLedger.mjs` builds the public list, `caseLabels.mjs` holds the questions the model answers about each report.
- `server/api.mjs` and `server/socialIngest.mjs` are a second, local implementation of the API and the collection. A change to routes or collection usually has to be made in both places.

`src/world/workhouseWorld.js` and `src/main.js` are each over 2,000 lines. Search them for what you need instead of reading them whole.

## Rules

1. **No real people's reports in the repository.** No real handles, post text, post links or screenshots, in code, tests, fixtures or docs. Use `sample-data/`. The files that hold real reports (`public/suspensions.json`, `migrations/0002_seed_snapshot.sql`, `server/data/`, the working files of `scripts/label-cases.mjs`) are ignored by git. Do not force-add them and do not move real data to a tracked path.
2. **Do not read, print or commit `.env`.** `.env.example` lists the names.
3. **Do not deploy.** `bun run cf:deploy`, `wrangler deploy` and any `wrangler` command with `--remote` act on the live site and its database. Leave them to the maintainer.
4. **Local can cost real money.** `wrangler dev` and `bun run api` both read `.env`. With keys set, the local Worker calls the paid X provider and OpenRouter, and the local API calls the paid X provider. Test paid routes with inputs that stop before the paid call, or without keys.
5. **Paid and write routes go through `worker/guards.js`.** Use `allow()` for the per-visitor limit and `spend()` for the daily cap. Do not add a route that reaches a paid provider without both.
6. **Changing the label questions re-reads every report.** Editing `QUESTIONS` in `server/caseLabels.mjs` needs a new `LABEL_VERSION`, and the hourly job then reads every report again through a paid model. Ask the maintainer first.

## Things that will catch you out

- **Edge cache.** Use `keep()` and `cached()` from `worker/guards.js`, not `caches.default` directly. The live zone rewrites `Cache-Control` on stored entries, and those helpers restore the header the browser should get.
- **Page headers.** `pageHeaders()` in `worker/guards.js` sends a content security policy in report-only mode. If you load a script, style, font or image from a new host, add it there.
- **Avatars.** `/api/avatar` only fetches from the hosts listed in `worker/guards.js` and only passes on bitmap images.
- **New tables.** Create them lazily with `CREATE TABLE IF NOT EXISTS` next to the code that uses them, as `server/labelRead.mjs` and `server/gameStats.mjs` do. `migrations/` only holds the base schema.
- **Sample reports must pass the real filter.** `scripts/make-sample-data.mjs` stops with an error if `server/caseQuality.mjs` would drop any of them.
- **Antigravity is assumed in several places.** The X branch of `assessCase()` drops posts that do not mention it, the X search queries in `fetchFreshXViaMonid()` name it, and reports have no provider field. Supporting another provider starts there.

## Wording

- The tally counts reports, not suspended accounts. Do not write copy that says otherwise.
- Characters' spoken lines in the game are fictional. Do not attribute invented words to a real, named person.
- Text that players read uses Australian English. Comments say why, in plain sentences.
