-- Liquidity history recorded by Wose. CoinGecko returns only current pool reserves.
CREATE TABLE IF NOT EXISTS liquidity (
  pool TEXT NOT NULL,
  t INTEGER NOT NULL,          -- unix ms
  reserve_usd REAL NOT NULL,
  PRIMARY KEY (pool, t)
);

-- Pools to keep recording, refreshed each time a token screen is viewed.
CREATE TABLE IF NOT EXISTS watched_pools (
  pool TEXT PRIMARY KEY,
  last_seen INTEGER NOT NULL   -- unix ms
);

CREATE INDEX IF NOT EXISTS watched_last_seen ON watched_pools (last_seen);
