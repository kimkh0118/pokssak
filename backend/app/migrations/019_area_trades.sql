-- 동네 거래 알림: 이 집에서 이미 본 거래(다시 알리지 않게)
CREATE TABLE area_trades_seen (
  watch_id TEXT PRIMARY KEY,
  keys TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
