# Contributing

Thanks for helping. Small, focused pull requests are easiest to review.

## Getting set up

```sh
bun install
bun run dev
```

That runs the game and the data page on fictional sample reports. The README covers running the Worker locally. If you work with a coding agent, `AGENTS.md` has the rules and the traps in short form.

## Before you open a pull request

- `bun run build` passes.
- If you touched `worker/` or `wrangler.jsonc`, `bun run cf:dry-run` passes.
- You have played or loaded the part you changed. There is no automated test suite yet, so say in the pull request what you checked by hand.
- If you changed which sample reports exist, run `bun run sample:data` and commit the result.

## Rules that matter here

- **No real people's reports.** Do not add real handles, post text, post links or screenshots of posts to code, tests, issues or pull requests. Use the samples in `sample-data/`.
- **No secrets.** Keys live in `.env`, which git ignores. If you paste a key by accident, tell the maintainer so it can be revoked.
- **Paid routes stay guarded.** Anything that calls a paid provider must go through the limits in `worker/guards.js`.
- **It is satire, and it is fair.** Spoken lines in the game are fictional. Do not put invented words in the mouth of a real, named person, and do not present the tally as a count of suspended accounts: it counts reports.
- **Spelling.** Text that players read uses Australian English.

## Licence

By contributing you agree that your contribution is released under the MIT licence in `LICENSE`.
