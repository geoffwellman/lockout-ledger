# Lockout Ledger

A public tally of reports from people locked out of AI coding tools, and a browser game about it.

It began with Google Antigravity's 403 lockouts. The game is *Antigravity 403: Please, Sir*, and Antigravity is the only provider tracked so far. Adding others is welcome; `AGENTS.md` lists the places that assume Antigravity.

- Play: https://agy-game.dlusio.nl
- The tally: https://agy-game.dlusio.nl/data
- Play counts: https://agy-game.dlusio.nl/analytics

This is satire. It is not affiliated with Google. Characters' spoken lines in the game are fictional. The reports on the data page are real public posts, and they are not in this repository (see [Reports and privacy](#reports-and-privacy)).

## Run it

You need [Bun](https://bun.sh).

```sh
bun install
bun run dev
```

Open http://localhost:4030 for the game and http://localhost:4030/data for the tally. With no API running, both pages show the 240 fictional reports in `sample-data/`. No keys or accounts are needed.

To run the real backend locally (the Cloudflare Worker with a local D1 database):

```sh
bun run build
bun run db:local     # creates the local database and loads the fictional samples
npx wrangler dev     # http://localhost:8787
```

There is also `bun run api`, a Bun version of the API on port 4033 that `bun run dev` proxies to. It keeps its own SQLite file under `server/data/` (ignored by git) and, when started, collects real posts from the public forum into it.

## What is where

| Path | What it holds |
| --- | --- |
| `src/` | The game (three.js) and the data and analytics pages |
| `worker/` | The Cloudflare Worker: API routes, the 6-hourly collection, the hourly reading of reports, request guards |
| `server/` | The local Bun API, and logic the scripts share: which posts count as a report, how the public list is built |
| `scripts/` | One-off tools: collection backfills, asset pipelines, sample data |
| `migrations/` | The D1 schema |
| `sample-data/` | Fictional reports for local work, written by `bun run sample:data` |
| `public/`, `art-source/` | Shipped assets and their sources |

Stack: Vite, three.js, a Cloudflare Worker with D1, and Bun for scripts.

## Keys

Copy `.env.example` to `.env` if you need any of them. Nothing in `bun run dev` needs a key.

`npx wrangler dev` reads `.env` as well. If `MONID_API_KEY` or `OPENROUTER_API_KEY` are set there, a local Worker makes real, paid calls.

## Reports and privacy

The live tally is built from public posts on the Google AI Developers Forum and X, plus reports players submit in the game. Email addresses are removed from the text before it is stored.

- **Real reports stay out of this repository.** `public/suspensions.json` and `migrations/0002_seed_snapshot.sql` are ignored by git for that reason. Please do not put real handles, post text or screenshots of posts in code, tests, issues or pull requests. Use the samples.
- **Removal.** If a report on the live site is yours and you want it corrected or removed, contact [geoffwellman on X](https://x.com/geoffwellman) with the post link or case number.
- **The data itself** is public on the live site: the data page has a "Download JSON" button.

## Deploying your own copy

`wrangler.jsonc` names this project's D1 database. For your own deployment:

1. `npx wrangler d1 create <name>`, then put the new name and id in `wrangler.jsonc`, and the new name in the `db:local` script in `package.json`.
2. `npx wrangler d1 migrations apply <name> --remote`
3. `npx wrangler secret put MONID_API_KEY` and `npx wrangler secret put OPENROUTER_API_KEY` if you want X collection and report reading. Both cost money. The daily caps are in `worker/guards.js`.
4. `bun run build && npx wrangler deploy`

`bun run cf:deploy` is the maintainer's command. It first rewrites `public/suspensions.json` from the live site, so the list the pages fall back to never shows a report that has been removed. Set `SITE_URL` to point it at another site.

Before deploying anywhere public, make sure `public/suspensions.json` is not the fictional sample: delete it or refresh it.

## Assets

Much of the art, the 3D models and the voice lines were generated with AI tools; the pipelines are in `scripts/` and the sources in `art-source/`. The project icons in `art-source/harnesses/` belong to their respective projects and are not covered by this repository's licence.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE)
