-- 내 자산: 집 이름, 고른 처리 방법, 마친 할 일
CREATE TABLE asset_progress (
  watch_id TEXT PRIMARY KEY,
  nickname TEXT,
  plan TEXT,
  done TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
