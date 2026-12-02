"""환경변수(backend/.env) 설정. 키·접속정보는 서버에서만 쓰고 응답·로그에 내보내지 않는다."""

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def _env(name: str) -> str | None:
    value = (os.getenv(name) or "").strip()
    return value or None


@dataclass(repr=False)  # 오류·테스트 출력에 키가 찍히지 않게
class Settings:
    # 공공 API (서비스 6개, 인증키는 기관별로 다름: 주소 1 · 공공데이터포털 1(서비스 4개 공용 계정키) · 브이월드 1)
    juso_key: str | None = _env("JUSO_API_KEY")
    data_go_kr_key: str | None = _env("DATA_GO_KR_SERVICE_KEY")
    vworld_key: str | None = _env("VWORLD_API_KEY")
    vworld_domain: str | None = _env("VWORLD_DOMAIN")
    # 해외 서버(Render)에서는 브이월드가 막혀서 서울 리전 Vercel 중계를 거친다. 예: https://<vercel 주소>/relay/vworld
    vworld_relay_url: str | None = _env("VWORLD_RELAY_URL")
    vworld_relay_secret: str | None = _env("VWORLD_RELAY_SECRET")
    timeout_seconds: float = float(_env("PUBLIC_API_TIMEOUT_SECONDS") or 10)
    # 저장
    database_path: str = _env("DATABASE_PATH") or str(BACKEND_DIR / "data" / "app.db")
    # 배포: Turso(원격 SQLite). 있으면 위 파일 대신 이것을 쓴다
    turso_url: str | None = _env("TURSO_DATABASE_URL")
    turso_token: str | None = _env("TURSO_AUTH_TOKEN")
    frontend_origin: str = _env("FRONTEND_ORIGIN") or "http://localhost:3000"
    # 관리자: 이 이메일로 가입하면 관리자 권한
    admin_emails: list[str] = field(default_factory=lambda: [e.strip().lower() for e in (_env("ADMIN_EMAILS") or "").split(",") if e.strip()])
    # 구글 로그인(OAuth). Google Cloud 콘솔에서 발급. 리디렉션 URI 는 {FRONTEND_ORIGIN}/api/auth/google/callback
    google_client_id: str | None = _env("GOOGLE_CLIENT_ID")
    google_client_secret: str | None = _env("GOOGLE_CLIENT_SECRET")
    # 내 자산 예상 가격 변동 알림: 기준 비율(%)과 매주 확인 요일(0=월)·시각(한국 시간)
    # 예상 가격이 이 비율(%) 이상 바뀌고, 비교 거래가 최소 건수 이상일 때만 알림. 매일 이 시각(한국 시간) 이후 하루 1번 확인
    price_alert_pct: float = float(_env("PRICE_ALERT_PCT") or 3.0)
    price_alert_min_samples: int = int(_env("PRICE_ALERT_MIN_SAMPLES") or 3)
    # 내 자산 가격 확인 시각(한국 시간, 쉼표로 여러 개). 기본 아침 9시·밤 9시
    price_watch_hours: tuple = tuple(int(h) for h in (_env("PRICE_WATCH_HOURS") or "9,21").split(","))
    # 웹 푸시(VAPID)
    vapid_public_key: str | None = _env("VAPID_PUBLIC_KEY")
    vapid_private_key: str | None = _env("VAPID_PRIVATE_KEY")
    vapid_subject: str = _env("VAPID_SUBJECT") or "mailto:admin@example.com"
    price_watch_enabled: bool = (_env("PRICE_WATCH_ENABLED") or "1") == "1"
    # 카카오 로컬 API(중개사무소 전화번호·위치). developers.kakao.com 앱에서 '카카오맵' 서비스를 켜야 함
    kakao_rest_api_key: str | None = _env("KAKAO_REST_API_KEY")
    # AI 설명(선택). 키가 없으면 규칙 기반 설명
    # 구글 제미나이(우선 사용). aistudio.google.com 에서 발급한 키
    gemini_api_key: str | None = _env("GEMINI_API_KEY")
    gemini_model: str = _env("GEMINI_MODEL") or "gemini-3.5-flash-lite"
    # 무료 한도 안에서만 쓰기(넘으면 키워드 규칙). AI Studio > Rate limits 값에 맞춰 조정
    gemini_daily_limit: int = int(_env("GEMINI_DAILY_LIMIT") or "200")
    gemini_rpm_limit: int = int(_env("GEMINI_RPM_LIMIT") or "8")
    anthropic_api_key: str | None = _env("ANTHROPIC_API_KEY")
    # OpenAI 키가 있으면 글 평가·전망은 OpenAI 하나로만 한다(제미나이·하이쿠는 쓰지 않음)
    openai_api_key: str | None = _env("OPENAI_API_KEY")
    openai_model: str = _env("OPENAI_MODEL") or "gpt-5.4-mini"
    openai_daily_limit: int = int(_env("OPENAI_DAILY_LIMIT") or "500")  # 하루 최대 호출(요금 상한). 넘으면 키워드
    ai_concurrency: int = int(_env("AI_CONCURRENCY") or "6")  # 동시에 보내는 AI 요청 수(몰리면 줄 서고, 늦으면 키워드로)
    llm_model: str = _env("LLM_MODEL") or "claude-haiku-5-5"
    # 집 설명 채점: 제미나이 무료 한도를 다 쓰면 하이쿠(유료, 회원만). 하루 최대 횟수로 요금을 막는다
    # 새 결과 보기: 비회원은 통틀어 1번, 회원은 하루(한국 시간) 10번
    guest_results: int = int(_env("GUEST_RESULTS") or "1")
    member_daily_results: int = int(_env("MEMBER_DAILY_RESULTS") or "10")
    claude_model: str = _env("CLAUDE_MODEL") or "claude-haiku-5-5"
    claude_daily_limit: int = int(_env("CLAUDE_DAILY_LIMIT") or "100")
    # 결과 설명문까지 유료 AI로 쓰기(기본 끔: 결과를 열 때마다 요금이 나갈 수 있음)
    ai_explain_enabled: bool = (_env("AI_EXPLAIN_ENABLED") or "0") == "1"
    # 로그인 + 필수 동의를 마친 회원만 자료 조회·분석 가능(테스트에서만 끔)
    # 이메일·비밀번호 가입은 이메일 주인인지 확인하지 않으므로 배포에서는 끈다(로컬 시험용으로만 EMAIL_LOGIN=1)
    email_login: bool = (_env("EMAIL_LOGIN") or "0") == "1"
    rate_limit: bool = (_env("RATE_LIMIT") or "1") == "1"
    require_member: bool = (_env("REQUIRE_MEMBER") or "1") == "1"
    # 예시(가상) 주소: 화면에서는 제거됨. 개발·테스트에서만 SAMPLE_MODE=1로 켬
    sample_mode: bool = (_env("SAMPLE_MODE") or "0") == "1"


settings = Settings()
