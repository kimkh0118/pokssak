-- 내 자산에서 직접 조정한 금액(공공자료 계산은 바꾸지 않고 따로 보관)
CREATE TABLE asset_adjustments (
  watch_id TEXT PRIMARY KEY,
  house REAL NOT NULL,
  land REAL NOT NULL,
  demolition REAL NOT NULL,
  updated_at TEXT NOT NULL
);
-- 결과 공유 링크: 만든 때의 요약만 담는다(답변·글·회원 정보 없음)
CREATE TABLE shares (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  analysis_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX shares_owner ON shares(user_id, analysis_id);
