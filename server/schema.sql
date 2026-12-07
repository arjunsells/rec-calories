-- CHAD v13 Crew — Cloudflare D1 schema. Holds identity + daily results only. No food, kcal, targets, weights or gym.
CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO members (id, name, owner, sort) VALUES ('m1','Arjunsells',1,1),('m2','Dream',0,2),('m3','Steinbeezy',0,3);
-- Optional friend slot: INSERT INTO members (id, name, sort) VALUES ('m4','<display name>',4);
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,            -- sha256(public key) prefix
  key TEXT NOT NULL UNIQUE,       -- raw P-256 public key, base64url
  member_id TEXT NOT NULL REFERENCES members(id),
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  owner INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS results (
  member_id TEXT NOT NULL REFERENCES members(id),
  day TEXT NOT NULL,              -- YYYY-MM-DD, Australia/Darwin
  logged INTEGER NOT NULL,
  protein_hit INTEGER NOT NULL,
  ver INTEGER NOT NULL,
  device_id TEXT NOT NULL,
  PRIMARY KEY (member_id, day)
);
CREATE TABLE IF NOT EXISTS photos (
  member_id TEXT NOT NULL REFERENCES members(id),
  day TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('entered','withdrawn')),
  score REAL NOT NULL DEFAULT 0,
  method TEXT NOT NULL DEFAULT '',
  ver INTEGER NOT NULL,
  PRIMARY KEY (member_id, day)
);
CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS nonces_ts ON nonces (ts);
