// 백엔드(FastAPI) 응답 타입과 호출. 화면은 계산하지 않고 서버 결과를 보여준다. /api/* 는 next.config.ts 가 백엔드로 넘긴다.

export type Mode = "live" | "sample";
export type Kind = "consult" | "public" | "assumption" | "unknown" | "none" | "rule";
export type Pair = [number, number];

export interface Evidence {
  kind: Kind;
  value?: number;
  min?: number;
  max?: number;
  unit?: string;
  source?: string;
  checkedOn?: string;
  scope?: string;
  priceType?: "as_is" | "land";
  scopeMatches?: boolean;
  siteConditionShared?: boolean;
  wishPrice?: boolean;
  items?: Record<string, "included" | "excluded" | "excluded_na" | "unknown">;
  siteWorkConfirmed?: boolean;
  note?: string;
}

export interface ProviderError { kind: string; message: string; source: string; code?: string | null }
export type Fetched<T> =
  | { ok: true; data: T; meta: { source: string; provenance: string; fetchedAt: string; asOf?: string | null; missingFields?: string[]; note?: string | null }; failedMonths?: string[] }
  | { ok: false; error: ProviderError };

export interface Address {
  id: string; roadAddr: string; jibunAddr: string; admCd: string; pnu: string | null; bdKdcd: string | null;
  bdNm: string | null; sggNm: string; emdNm: string; provenance: string;
}
export interface Building {
  mgmBldrgstPk: string | null; mainAtchGbCdNm: string | null; mainPurpsCdNm: string | null; strctCdNm: string | null;
  platArea: number | null; totArea: number | null; grndFlrCnt: number | null; useAprDay: string | null; dongNm: string | null; bylotCnt: number | null;
}
export interface Land {
  lndcgrCodeNm: string | null; lndpclAr: number | null; prposArea1Nm: string | null; roadSideCodeNm: string | null;
  tpgrphHgCodeNm: string | null; tpgrphFrmCodeNm: string | null; pblntfPclnd: number | null; stdrYear: string | null;
}
export interface Check { key: string; label: string; status: "pass" | "fail" | "unknown"; detail: string }
export interface Lookup {
  id: string; mode: Mode; address: Address; pnu: string; buildings: Fetched<Building[]>; land: Fetched<Land>;
  landUse: Fetched<{ name: string; conflict: string; updated: string }[]>; houseTrades: Fetched<unknown[]>; landTrades: Fetched<unknown[]>;
  mainBuildings: Building[]; checks: Check[];
}

export type Checks = Partial<Record<"leak" | "roof" | "repair" | "environment", string | null>>;
export interface Answers {
  ownership: "single" | "joint" | "other"; corporate?: boolean; ownerMismatch?: boolean;
  usage: "vacant" | "storage" | "occupied" | "unknown"; storageFollowup?: { inUse?: string; cleanupKnown?: string } | null;
  direction: "recovery" | "fast" | "undecided"; condition: "usable" | "old" | "severe" | "unknown";
  access: "good" | "narrow" | "none" | "unknown"; accessFrom?: "road" | null; vacancyMonths?: number | null; notes?: string | null; checks?: Checks | null;
  outlook?: { level: "big_up" | "up" | "flat" | "down" | "big_down"; confidence: "high" | "mid" | "low"; agree?: { same: number; total: number }; reasons: string[]; at: string } | null; scope?: { buildingKey?: string | null; costsSeparable?: boolean };
}

export interface Scenario {
  H: number; L: number; D: number; M_H: number; M_L: number; C_H: number; C_L: number; G: number;
  N_H: number; N_L: number; delta: number; K: number; D_star: number;
}
export interface Compare {
  base: Scenario; ranges: { N_H: Pair; N_L: Pair }; overlap: boolean;
  sensitivity: { H: number; L: number; D: number; deltaMin: number; deltaMax: number; winner: string }[];
  consistentWinner: string | null;
}
export interface Result {
  ruleVersion: string; status: "conditional" | "uncertain" | "hold"; computedLeader: string | null; executionRecommendation: string | null;
  reasons: string[]; missing: string[]; label: string; sensitivityAssumption: number;
  calc: null | { withoutSupport: Compare; withSupport: Compare | null; demolitionKnown: boolean; costsComplete: boolean; priceBasis: { H: string | null; L: string | null } };
  demolition: { range: Pair | null; basis: string | null; problems: string[]; note: string | null };
  costs: { C_H: { range: Pair; missing: string[] }; C_L: { range: Pair; missing: string[] } };
  support: { G: number; prepaid: number; used: { name: string; amount: number }[]; excluded: string[] };
  brokerageRule: { name: string; effective: string; version: string; note: string };
}
export interface Reference {
  baseValue?: number; baseRange?: { min: number; max: number }; condition?: ConditionAssessment;
  label: string; status: "withheld" | "single" | "median"; value: number | null; range: { min: number; max: number } | null;
  sampleSize: number; distinctSize?: number; counts?: { collected: number; nearby: number; used: number; excluded: { why: string; n: number }[] }; notes: string[]; rule: { areaRatio: Pair; buildYearGap: number };
  decisions: { trade: { dealDate: string; umdNm: string; jibunMasked: string; landArea: number; floorArea?: number; buildYear?: number; amountWon: number; jimok?: string }; included: boolean; reason: string; possibleRepeat?: boolean }[];
  extended: { sampleSize: number; value: number; range: { min: number; max: number }; note: string } | null;
  estimated?: boolean;
  valuation?: Valuation;
}
export interface Trend {
  official: { points: { year: number; house: number | null; land: number | null }[];
    change: { house5: { from: number; to: number; pct: number } | null; land5: { from: number; to: number; pct: number } | null } };
  trades: { umdNm: string; points: { quarter: string; houseUnit: number | null; houseN: number; landUnit: number | null; landN: number }[] };
}
export interface Valuation {
  value: number | null; range: { min: number; max: number } | null; agreement: "good" | "check" | "single" | null;
  methods: { key: string; name: string; value: number | null; weight: number; share?: number; detail: string }[];
  factors: { label: string; factor: number }[];
  officialPrice?: { stdrYear: string; housePc: number } | null;
}
export interface PlanStep { no: number; title: string; status: "done" | "todo" | "blocked"; detail: string; contact?: string }
export interface Analysis {
  savable?: boolean;
  basis?: import("./basis").Basis;
  dataIssue?: "failed" | "partial" | "stale" | null;
  id: string; mode: Mode; ruleVersion: string; updatedAt: string; address: Address; pnu: string; checks: Check[];
  public: { buildings: Fetched<Building[]>; land: Fetched<Land>; landUse: Lookup["landUse"]; mainBuildings: Building[]; building: Building | null };
  tradeStatus: Record<"houseTrades" | "landTrades", { ok: boolean; failedMonths?: string[]; error?: ProviderError }>;
  answers: Answers; inputs: Record<string, unknown>;
  eligibility: { amountRecommendationAllowed: boolean; holdReasons: string[]; confirmations: string[]; contacts: string[]; notice: string; labels: Record<string, string | null> };
  reference: { house: Reference; land: Reference }; result: Result;
  explanation: { summary: string; nextSteps: string[]; source: "rule" | "ai"; aiError?: string };
  holding: { perYear: Pair | null; totals: Record<string, Pair> | null; unreflected: string[]; plan: string | null; note: string };
  remodel: { enabled: boolean; need?: string[]; N_R?: number; range?: Pair; note?: string };
  plan: PlanStep[];
  trend?: Trend;
  demolitionEstimate?: { min: number; max: number; mid: number; items: { label: string; min: number; max: number; note: string }[]; notes: string[] } | null;
}
export interface User { id: string; email: string; isAdmin: boolean }

export async function api<T>(path: string, init?: { method?: string; body?: unknown; timeout?: number }): Promise<T> {
  const res = await fetch(path, {
    signal: init?.timeout ? AbortSignal.timeout(init.timeout) : undefined,
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: "same-origin",
  });
  const body = await res.json().catch(() => ({ error: "서버 응답을 읽지 못했습니다." }));
  if (res.status === 401 && body?.code === "login_required" && typeof window !== "undefined") {
    // 비회원이 내 자산 저장·문의 등을 누르면 로그인 화면으로(로그인 뒤 지금 화면으로 돌아옴)
    const why = /\/(save|watch)$/.test(path) ? "save" : "";
    window.location.href = `/login?${why && `why=${why}&`}next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
  if (body?.code === "guest_limit" && typeof window !== "undefined") {
    window.location.assign(`/login?error=guest_limit&next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  if (typeof body?.error === "string") throw new Error(body.error);
  return body as T;
}

/** 집 상태 점수(서버 condition.py). 기본 예상가 × (1 + pct/100) = 최종 예상가 */
export interface ConditionItem { key: string; label: string; score: number; pct: number; evidence: string; points?: number; from?: "text" | "check" | "question"; quotes?: string[] }
export interface ConditionAssessment { pct: number; items: ConditionItem[]; source: "ai" | "rules" | "choices"; notes: string | null; capped: boolean; score?: number; finalPct?: number; stateKnown?: boolean; aiMissed?: "busy" | null; heard?: { code: string; label: string; used: boolean; why: string | null; quote?: string | null }[] | null }

/** 오래 걸릴 수 있는 저장: 20초 안에 답이 없거나 서버가 다시 켜지는 중(배포·재시작)이면 3초·8초 쉬고 두 번 더 보낸다. 같은 요청을 두 번 보내도 안전한 곳에만 쓴다 */
export async function apiRetry<T>(path: string, init: { method: string; body: unknown }, onSlow?: () => void): Promise<T> {
  const lost = (e: unknown) => e instanceof TypeError || (e as Error)?.name === "TimeoutError" || (e as Error)?.message === "서버 응답을 읽지 못했습니다.";
  const slow = setTimeout(() => onSlow?.(), 6000);
  try {
    for (let n = 0; ; n++) {
      try {
        return await api<T>(path, { ...init, timeout: 20000 });
      } catch (e) {
        if (!lost(e)) throw e;
        if (n >= 2) throw new Error("서버가 늦게 답하고 있어요. 답은 그대로 있으니 잠시 뒤 다시 눌러 주세요.");
        await new Promise((r) => setTimeout(r, n === 0 ? 3000 : 8000));
      }
    }
  } finally {
    clearTimeout(slow);
  }
}
