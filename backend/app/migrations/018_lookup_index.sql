-- 같은 땅의 예전 조회를 빨리 찾기
CREATE INDEX IF NOT EXISTS public_lookups_pnu ON public_lookups(pnu, created_at);
