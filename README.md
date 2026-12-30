# Osero Lens

Independent, read-only analytics for Osero. Not affiliated with or endorsed by Osero.

| Page | What it shows | Source |
| --- | --- | --- |
| Overview | Osero, partner and Sky figures, kept apart | Contract calls, database |
| Tag Check | Referral code on five networks, history, Drops estimate, forecast | HyperSync, on request |
| Drops Lab | Any deposit or withdrawal under rules 1.0 and 1.1 | Published rules, on the device |
| Money Trail | Foundry debt and where the money is | Contract calls, transfers |
| Capital | Attributed capital, deposits, wallets, flows, retention, codes | Database, after all checks pass |
| Rulebook | Both rule versions side by side | Osero Drops Terms |
| Drift Watch | Documentation compared with the chain | docs.osero.com, contract calls |
| Method | Definitions, checks, coverage, limits | |

Setup in Persian: [docs/SETUP.fa.md](docs/SETUP.fa.md)

## Commands

```bash
npm ci
npm test              # engine, indexer, wallet and capital tests
npm run dev           # site on http://localhost:3000
npm run doctor        # test the data source, nodes and database
npm run backfill      # first history read, up to five hours, safe to stop
npm run sync          # normal update
npm run verify        # compare with a second provider and publish
npm run coverage      # blocks read and gaps per network
```

Local commands read variables from the shell: `set -a; source .env; set +a`.

## How the history engine stays correct

- A page of events, its range record and the cursor are committed in one transaction.
- The cursor moves only from the position a run started at, so two runs cannot both write.
- Primary keys on chain, block and log index make repeated reads harmless.
- Every sync looks for holes between saved ranges and reads only those again.
- Blocks are read only after a number of confirmations.
- Capital figures are published only when history is complete, every rebuilt balance equals `balanceOf`, a second provider shows the same deposits, and every deposit has its transfer.

## Layout

`src/lib/drops` rules and engine, `src/lib/capital.ts` metrics, `src/lib/sources` HyperSync and RPC, `src/indexer` history engine and command line, `src/server` read side, `app` pages and API, `scripts/make_vectors.py` independent Drops calculator, `test/mock-server.ts` invented chain for local tests only.
