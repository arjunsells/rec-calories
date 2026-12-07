# CHAD v13 Crew sync

Private weekly standings for Arjunsells (m1, owner), Dream (m2), Steinbeezy (m3) and an optional friend slot (m4).

## What leaves a phone

Only identity and daily results: `{memberId, day, logged, proteinHit}`, plus opted-in Mirror photo results
`{day, status, score, method}`. Food, kcal, targets, weights and gym stay on the device.

## Rules (crewcore13.js, shared by app, dev server and Worker)

- Day keys: Australia/Darwin `YYYY-MM-DD`. Week starts Monday.
- 1 pt for logging food that day, +1 pt for hitting that member's protein target on a logged day (max 2).
- Ties share rank. Streak = consecutive logged days ending today (or yesterday if today is not logged yet).
- Each (member, day) keeps the highest `ver`; duplicate or replayed pushes change nothing.

## Access

- Each device makes an ECDSA P-256 key pair (private key non-extractable, IndexedDB `chad-crew13`).
- First claim of m1 becomes owner. Every other claim stays pending until the owner taps Approve.
- Display names never grant access. Access = approved device public key bound to a member id.
- Every request is signed over method, path, timestamp, nonce and body hash. Server rejects bad signatures,
  timestamps more than 5 min off, and seen nonces. A device writes only its own member's rows (else 403).

## API

| Method | Path | Who |
| --- | --- | --- |
| POST | /join `{memberId}` | any signed device |
| GET | /board | joined device (results only when approved; pending list only for owner) |
| POST | /approve `{deviceId, reject?}` | owner |
| POST | /results `{rows:[{memberId, day, logged, proteinHit, ver}]}` | approved, own rows only |
| POST | /photo `{day, status, score, method}` | approved |

## Local test server

    node server/dev-server.cjs 8787          # in memory
    node server/dev-server.cjs 8787 /path/store.json
    node scripts/v13-crew-check.cjs          # full check (core, API, 3 isolated WebKit iPhones)

## Cloudflare (NOT deployed — needs Arjun's approval)

1. `wrangler d1 create chad-crew` and `wrangler d1 execute chad-crew --file server/schema.sql`.
2. `wrangler.toml`: `main = "server/worker.js"`, D1 binding `DB`, var `ALLOWED_ORIGIN` = the app origin.
3. `wrangler deploy`, then set `window.CHAD_CREW_ENDPOINT` in index.html to the Worker URL.

Until the endpoint is set, the Crew tab shows the local board and "Crew sync not switched on yet".
