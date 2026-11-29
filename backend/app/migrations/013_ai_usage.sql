-- AI 채점 사용 횟수(서버가 다시 켜져도 한도 유지). who 는 사람을 알 수 없게 바꾼 값
CREATE TABLE ai_usage (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name)
);
-- 같은 글은 같은 결과: 글 자체는 저장하지 않고 글의 해시와 고른 항목만 남긴다
CREATE TABLE ai_cache (
  key TEXT PRIMARY KEY,
  findings TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT NOT NULL
);
