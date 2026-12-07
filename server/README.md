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
- On the hosted Worker, the first m1 device presents Arjun’s private owner invite. The Worker checks its SHA-256 digest before granting ownership. Other devices need the owner’s approval.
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

## Hosted Crew

The frontend calls the Cloudflare Worker at [the Crew endpoint](https://chad-crew.rec-calories.workers.dev). The Worker uses an Oceania D1 database named chad-crew. The browser sends signed requests and the Worker permits the GitHub Pages origin.

For a new installation, bind the D1 database as DB and set ALLOWED_ORIGIN to the frontend origin. Set OWNER_INVITE_DIGEST to the hex SHA-256 digest of a privately generated, 32-byte random invite encoded as lowercase hex. Share the invite only with the owner through the owner enrollment flow. Initialize the database with server/schema.sql and deploy server/worker.js. Keep the plaintext invite, signed requests and device keys out of Git.

## Private online coach

Approved Crew devices can send a signed POST to /coach with a messages array of user/assistant text and receive a reply. The client asks permission before sending chat text to Cloudflare. The service uses Workers AI through an AI binding. Apply the additive coach_usage table from schema.sql when updating an existing database. The table holds only per-member usage counts. The Worker does not save conversations or read private food, photo or fitness records. Temporary inference failure returns 503. A member can send six requests per minute and 35 per UTC day.
