-- 구·종류별로 받은 실거래(월별). 기관 장애 때 쓰고, 지난달 자료를 다시 부르지 않게
CREATE TABLE trade_cache (
  kind TEXT NOT NULL,
  lawd_cd TEXT NOT NULL,
  months TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (kind, lawd_cd)
);
