import { z } from "zod";
import { normalizeJobUrl } from "@/lib/parsing/url";
import { RAW_CONTENT_MAX, type JobSource } from "@/types/job-posting";

/**
 * URL 파싱 결과 계약. (API Route ↔ 클라이언트 공용)
 *
 * 파싱 구현(`lib/parsing/`)은 cheerio·Anthropic SDK를 쓰는 서버 전용이라
 * 클라이언트가 참조할 타입만 여기 둔다.
 */

export const parseRequestSchema = z.object({
  // 가져올 때부터 정규화한다. 응답의 url이 곧 폼에 채워지고 그대로 저장되므로,
  // 여기서 다듬지 않으면 추적 파라미터가 붙은 URL이 DB까지 간다.
  url: z.string().url("올바른 URL이 아닙니다.").transform(normalizeJobUrl),
});

/**
 * 공고 내용 붙여넣기 요청. 서버는 어떤 사이트에도 접근하지 않는다.
 *
 * 길이 상한이 raw_content와 같은 값인 이유: 붙여넣은 원문이 그대로 저장되므로,
 * 여기서 통과한 값은 저장 스키마도 통과해야 한다. 초과분을 잘라내지 않고
 * 거절하는 이유는 잘린 줄 모르고 저장하면 공고 본문이 조용히 사라지기 때문이다.
 */
export const parseTextRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "공고 내용을 붙여넣어 주세요.")
    .max(
      RAW_CONTENT_MAX,
      `공고 내용이 너무 깁니다. ${RAW_CONTENT_MAX.toLocaleString()}자 이내로 줄여주세요.`,
    ),
  /** 공고 원문 URL. 선택 입력이고, 저장만 할 뿐 가져오지 않는다. */
  url: z
    .string()
    .url("올바른 URL이 아닙니다.")
    .transform(normalizeJobUrl)
    .nullable()
    .default(null),
});

/**
 * 자동으로 값을 채워낸 단계. 폴백 체인의 순서와 같다.
 * - site: 사이트 전용 파서가 페이지 안의 구조화 데이터에서 직접 읽음 (원티드·리멤버)
 * - jsonld: schema.org JobPosting 구조체 (마감일·기술스택까지 한 번에 나오는 유일한 경로)
 * - og: OG 메타태그 (대개 제목만 나와 llm으로 내려간다)
 * - llm: 메타데이터가 부족해 Claude로 본문에서 추출
 * - paste: 사용자가 붙여넣은 본문에서 Claude로 추출 (URL 체인 밖의 별도 경로)
 *
 * METADATA_METHODS의 순서가 곧 1단계의 시도 순서다. 사이트별 파서를 더 추가해도
 * 여기 맨 앞에 둔다. DB 제약(`parse_method`·`metadata_method`)도 같이 넓혀야
 * 한다. (0004 참고)
 *
 * paste가 METADATA_METHODS에 없는 이유: 1단계(구조화 메타데이터)를 거치지 않아
 * metadata_method가 null이다. DB의 metadata_method CHECK도 paste를 받지 않는다.
 */
export const METADATA_METHODS = ["site", "jsonld", "og"] as const;
export type MetadataMethod = (typeof METADATA_METHODS)[number];

export const AUTO_PARSE_METHODS = [
  ...METADATA_METHODS,
  "llm",
  "paste",
] as const;
export type AutoParseMethod = (typeof AUTO_PARSE_METHODS)[number];

/**
 * 어느 단계까지 내려갔는지. manual은 "자동 추출 실패, 사용자 입력 필요"다.
 * 화면(ParseNotice)이 쓰는 어휘라 자동 단계 목록에서 파생시켜 둘이 갈라지지 않게 한다.
 */
export const PARSE_STRATEGIES = [...AUTO_PARSE_METHODS, "manual"] as const;
export type ParseStrategy = (typeof PARSE_STRATEGIES)[number];

/**
 * DB에 기록하는 단계. 자동 단계 + 수동 입력 두 갈래다.
 * - manual_after_fail: URL 파싱을 시도했지만 실패해서 직접 입력
 * - manual_direct: 처음부터 URL 없이 직접 입력
 *
 * 수동 둘은 파싱 시점이 아니라 저장 시점에야 갈린다. 그래서 파싱 체인은
 * ParseStrategy("manual")까지만 알고, 어느 쪽인지는 서버가 저장할 때 정한다.
 */
export const PARSE_METHODS = [
  ...AUTO_PARSE_METHODS,
  "manual_after_fail",
  "manual_direct",
] as const;
export type ParseMethod = (typeof PARSE_METHODS)[number];

/**
 * 자동 추출이 끝까지 실패한 사유.
 *
 * Claude 호출 실패를 더 쪼개지 않은 이유: extract-with-claude가 구조화 출력
 * (zodOutputFormat)을 쓰기 때문에 API 에러·정책 거절·빈 응답이 전부 null 하나로
 * 합쳐져 돌아온다. 구분하려면 그쪽 반환 타입부터 바꿔야 한다.
 */
export const PARSE_FAILURE_REASONS = [
  /** 페이지를 가져오지 못함 (차단·타임아웃·비HTML) */
  "fetch_failed",
  /** ANTHROPIC_API_KEY가 없어 2단계를 건너뜀 */
  "llm_not_configured",
  /** Claude 호출이 실패하거나 거절됨 */
  "llm_failed",
  /** Claude는 응답했지만 필드가 전부 빈 채로 남음 */
  "llm_empty",
] as const;
export type ParseFailureReason = (typeof PARSE_FAILURE_REASONS)[number];

/** 자동으로 채우려는 필드. missing 목록에 그대로 쓰인다. */
export const PARSED_FIELDS = [
  "title",
  "company",
  "deadline",
  "requiredSkills",
] as const;
export type ParsedField = (typeof PARSED_FIELDS)[number];

export const PARSED_FIELD_LABELS: Record<ParsedField, string> = {
  title: "공고 제목",
  company: "회사명",
  deadline: "마감일",
  requiredSkills: "기술스택",
};

export interface ParsedJobPosting {
  /** 붙여넣기 등록은 URL 없이도 가능해 null일 수 있다. */
  url: string | null;
  source: JobSource;
  title: string | null;
  company: string | null;
  /** ISO date (YYYY-MM-DD) */
  deadline: string | null;
  requiredSkills: string[];
  /** 마감일 없이 모집 중인 공고. deadline이 있으면 항상 false다. */
  isRolling: boolean;
  /** 파싱한 본문 텍스트. 저장해 두면 나중에 다시 긁지 않고 재추출할 수 있다. */
  rawContent: string | null;
  strategy: ParseStrategy;
  /** 자동으로 채우지 못한 필드. 폼에서 사용자에게 입력을 요청한다. */
  missing: ParsedField[];
  /** 사용자에게 보여줄 안내 (페이지 차단, 본문 잘림, LLM 미설정 등) */
  warnings: string[];
}

/**
 * 파싱 한 번의 결과 + 측정값. (서버 전용 — 클라이언트에는 result만 내려간다)
 *
 * 성공/실패를 판별 유니온으로 나눈 이유: 성공에는 "어느 단계"가, 실패에는
 * "무슨 사유"가 반드시 있고 서로 배타적이다. 한 객체에 method와 reason을 둘 다
 * nullable로 담으면 (method=null, reason=null)이나 (method='og', reason='fetch_failed')
 * 같은 불가능한 조합을 타입이 허용하게 된다.
 */
export type ParseOutcome =
  | {
      kind: "filled";
      method: AutoParseMethod;
      durationMs: number;
      result: ParsedJobPosting;
      diagnostics: ParseDiagnostics;
    }
  | {
      kind: "failed";
      reason: ParseFailureReason;
      durationMs: number;
      result: ParsedJobPosting;
      diagnostics: ParseDiagnostics;
    };

/**
 * 왜 그 단계로 판정됐는지 보기 위한 기록.
 *
 * parse_method만으로는 원인을 못 본다. 1단계 결과가 method에 덮여 사라지고,
 * "2단계를 왜 불렀는지"와 "불러서 뭘 얻었는지"가 남지 않기 때문이다.
 */
export interface ParseDiagnostics {
  /** 1단계가 해낸 것. 2단계로 내려가도 보존한다. 붙여넣기는 null. */
  metadataMethod: MetadataMethod | null;
  /** 1단계 후에도 비어 있던 필드 = 2단계를 부른 이유. */
  missingAfterMetadata: ParsedField[];
  /** 2단계가 실제로 채운 필드. 빈 배열이면 불렀는데 소득이 없었다는 뜻이다. */
  llmFilled: ParsedField[];
}

/** POST /api/parse 응답. parseId는 저장 요청이 측정값을 되찾는 열쇠다. */
export interface ParseResponse {
  parsed: ParsedJobPosting;
  /**
   * 측정 기록(parse_attempts)의 id.
   * 기록에 실패해도 파싱 자체는 성공이므로 null일 수 있다 — 측정은 부가 기능이지
   * 사용자가 공고를 저장하지 못할 이유가 아니다.
   */
  parseId: string | null;
}
