# 폭싹 시스템 아키텍처

## 전체 구성

```mermaid
flowchart TB
  U["사용자<br/>웹 · PWA · 안드로이드 앱(TWA)"] --> V
  subgraph Vercel
    V["Next.js 16 · React 19<br/>화면"]
    P["/api 전달"]
    R["브이월드 중계(서울)"]
    V --> P
  end
  subgraph Render["Render (Docker, 미국 동부)"]
    A["FastAPI"]
    S["보안: 세션 · 동의 · 요청 제한 · 주소 검증"]
    C["자료 수집 어댑터 · 캐시"]
    E["계산 엔진: 집값 · 땅값 · 철거비 · 비교"]
    T["글 평가: AI · 키워드"]
    M["내 자산 · 문의"]
    W["가격 확인: 매일 9시 · 21시"]
    A --> S
    A --> C
    A --> E
    A --> T
    A --> M
  end
  P --> A
  A --> DB[("Turso DB (SQLite 호환)")]
  W --> DB
  C --> G["행정안전부 도로명주소<br/>국토교통부 건축물대장 · 실거래"]
  C --> K["카카오 로컬<br/>중개사무소 전화 · 위치"]
  C --> R --> VW["브이월드<br/>토지 · 공시가격 · 중개업소"]
  T --> GM["Gemini"]
  T -.느리거나 실패하면.-> CL["Claude Haiku"]
  A --> GO["Google 로그인"]
  W --> PU["웹 푸시"]
  GH["GitHub main"] -.자동 배포.-> Vercel
  GH -.자동 배포.-> Render
```

## 조회에서 결과까지

```mermaid
sequenceDiagram
  actor U as 사용자
  participant F as Next.js
  participant B as FastAPI
  participant O as 공공자료
  participant AI as AI
  participant D as Turso
  U->>F: 주소 입력
  F->>B: 주소 검색
  B->>O: 도로명주소
  U->>F: 집 선택
  F->>B: 집 조회
  B->>B: 기관이 준 주소로 다시 확인
  B->>O: 건축물대장 · 토지 · 실거래 · 공시가격(동시에)
  Note over B,O: 최근 자료는 저장분 사용, 끊기면 예전 자료
  B->>D: 조회 자료 저장
  U->>F: 질문 6~7개(글 포함)
  F->>B: 결과 요청
  B->>AI: 글이 있으면 평가
  Note over B,AI: Gemini가 1.8초 넘게 걸리면 Claude도 함께, 안 되면 키워드
  B->>D: 답 저장(회원은 내 자산도)
  F->>B: 결과 열기
  B->>B: 집값 · 땅값 · 철거비 계산과 비교
  B-->>U: 추천과 근거
```

## 구성 요소

| 구분 | 기술 | 하는 일 |
|---|---|---|
| 화면 | Next.js 16, React 19, Tailwind 4 (Vercel) | 조회, 결과, 내 자산, 알림, 문의 |
| 앱 | PWA, 안드로이드 TWA | 같은 웹 화면을 앱으로 |
| 서버 | FastAPI, Docker (Render) | API, 계산, 예약 작업 |
| DB | Turso (로컬은 SQLite) | 회원, 결과, 내 자산, 자료 저장 |
| 공공자료 | 행정안전부, 국토교통부, 브이월드 | 주소, 건축물대장, 실거래, 토지, 공시가격 |
| 지도 정보 | 카카오 로컬 | 중개사무소 전화와 거리 |
| AI | Gemini 3.5 Flash Lite, Claude Haiku 5.5 | 쓴 글을 항목으로 분류(점수와 금액은 서버 규칙이 계산) |
| 로그인 | Google OAuth | 회원 확인 |
| 알림 | 웹 푸시(VAPID) | 가격 변동, 문의 답장 |

## 서버 코드 위치 (`backend/app`)

| 파일 | 역할 |
|---|---|
| `main.py` | API 주소와 권한 검사 |
| `auth.py`, `google_oauth.py`, `consents.py` | 로그인, 세션, 동의 |
| `ratelimit.py` | 요청 횟수 제한 |
| `property.py`, `adapters/` | 주소 검증, 공공자료 수집 |
| `comps.py`, `valuation.py` | 비교 거래 고르기, 집값·땅값 추정 |
| `demolition.py`, `engine.py` | 철거비, 두 방법 비교 |
| `condition.py`, `ai_usage.py` | 집 상태 점수, 글 평가와 AI 사용량 |
| `analyses.py`, `assets.py` | 결과, 내 자산 |
| `pricewatch.py`, `push.py` | 가격 확인과 알림 |
| `db.py`, `turso.py`, `migrations/` | DB 연결과 구조 변경 |

## 설계에서 중요한 점

- **AI는 금액을 정하지 않는다.** 글을 정해진 항목으로 나누기만 하고 점수와 금액은 서버 규칙이 계산한다.
- **브이월드는 해외 접속을 막아** 서울에 있는 Vercel 중계를 거친다.
- **기관 서버가 끊겨도** 같은 땅의 예전 자료로 이어 간다.

## 알려진 한계

- 요청 제한과 최근 조회 기억은 서버 메모리에 있어 서버를 여러 대로 늘리면 나눠 세어진다.
- Turso 호출은 문장마다 따로 저장되어 여러 저장을 하나로 묶는 트랜잭션이 없다.
- 조회 자료를 자동으로 지우지 않아 DB가 계속 커진다.
- 무료 서버라 다시 켜질 때 첫 응답이 느릴 수 있다.
- 자동 테스트(CI) 없이 main에 올리면 바로 배포된다.
