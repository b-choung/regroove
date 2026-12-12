import { z } from "zod";
import { normalizeJobUrl } from "@/lib/parsing/url";
// 타입만 가져오므로 types/parsing.ts와 서로 참조해도 런타임 순환이 생기지 않는다.
import type { ParseFailureReason, ParseMethod } from "@/types/parsing";

export const JOB_STATUSES = [
  "interested",
  "applying",
  "applied",
  "document_passed",
  "interview",
  "result",
] as const;

/**
 * 공고를 본 사이트. "자동 파싱이 되는 사이트"와는 다른 목록이다.
 *
 * 사람인·잡플래닛·그룹바이는 페이지를 가져오지 않지만(붙여넣기로 안내) 출처로는
 * 그대로 인식한다. 출처를 manual로 뭉개면 카드에서도 통계에서도 어느 사이트에서
 * 본 공고인지 알 수 없다. 자동 파싱 여부는 `lib/parsing/source.ts`가 따로 정한다.
 */
export const JOB_SOURCES = [
  "saramin",
  "wanted",
  "jobplanet",
  "remember",
  "groupby",
  "manual",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];
export type JobSource = (typeof JOB_SOURCES)[number];

/** 칸반보드 컬럼 정의. 배열 순서가 화면상 컬럼 순서다. */
export const KANBAN_COLUMNS: ReadonlyArray<{
  status: JobStatus;
  label: string;
}> = [
  { status: "interested", label: "관심" },
  { status: "applying", label: "지원 준비" },
  { status: "applied", label: "지원 완료" },
  { status: "document_passed", label: "서류 합격" },
  { status: "interview", label: "면접" },
  { status: "result", label: "결과" },
];

/** Select에서 값 대신 라벨을 보여주려면 value→label 맵이 필요하다. */
export const JOB_STATUS_LABELS = Object.fromEntries(
  KANBAN_COLUMNS.map((column) => [column.status, column.label]),
) as Record<JobStatus, string>;

export const JOB_SOURCE_LABELS: Record<JobSource, string> = {
  saramin: "사람인",
  wanted: "원티드",
  jobplanet: "잡플래닛",
  remember: "리멤버",
  groupby: "그룹바이",
  manual: "직접 입력",
};

export interface JobPosting {
  id: string;
  userId: string;
  url: string | null;
  company: string;
  title: string;
  /** ISO date (YYYY-MM-DD). 마감일 미정이면 null. */
  deadline: string | null;
  /**
   * 상시채용. deadline이 비어 있는 이유가 "마감일이 없어서"인지
   * "못 찾아서"인지 구분한다. deadline이 있으면 항상 false다.
   */
  isRolling: boolean;
  requiredSkills: string[];
  status: JobStatus;
  source: JobSource;
  rawContent: string | null;
  /** 칸반 컬럼 내 정렬 위치 (작을수록 위) */
  position: number;
  /**
   * 어느 파싱 단계에서 채워졌는지. 서버만 쓰는 값이라 폼으로는 바꿀 수 없다.
   * 측정 기능 이전에 저장된 공고는 null(미측정)이다.
   */
  parseMethod: ParseMethod | null;
  parseDurationMs: number | null;
  parseFailedReason: ParseFailureReason | null;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  jobPostingId: string;
  content: string;
  createdAt: string;
}

export interface UserSkillProfile {
  userId: string;
  skills: string[];
  experienceYears: number;
}

// ---------------------------------------------------------------------------
// 입력 스키마 (API Route / 폼에서 공용으로 사용)
// ---------------------------------------------------------------------------

/**
 * 길이 상한.
 *
 * 폼에서는 넘기기 어려운 값이지만 API는 직접 호출할 수 있다. 상한이 없으면
 * 공고 하나로 DB와 화면을 동시에 망가뜨릴 수 있어서 스키마에서 막는다.
 * RAW_CONTENT_MAX는 파싱 결과를 자르는 기준과 같은 값을 써야 한다
 * (자른 결과가 다시 이 스키마를 통과해야 하므로 `lib/parsing`이 이 값을 가져다 쓴다).
 */
export const RAW_CONTENT_MAX = 20_000;
const TEXT_MAX = 200;
const URL_MAX = 2_000;
const SKILL_MAX = 60;
const SKILL_COUNT_MAX = 50;
const NOTE_MAX = 2_000;

/**
 * 공고 필드 정의(기본값 없음).
 *
 * 기본값은 생성용 스키마에서만 얹는다. `.partial()`은 `.default()`를 벗기지 않아서
 * 기본값이 붙은 스키마를 그대로 partial()하면, status 하나만 담아 PATCH를 보내도
 * 나머지 필드가 기본값으로 채워져 url·deadline·메모가 통째로 초기화된다.
 */
const jobPostingFields = {
  // URL을 손으로 붙여넣는 경로도 있어서 저장 직전에 한 번 더 정규화한다.
  // 중복 방지는 (user_id, url) 유니크 인덱스가 하는데, 같은 공고가 서로 다른
  // 문자열로 들어오면 인덱스가 할 수 있는 일이 없다.
  url: z
    .string()
    .url("올바른 URL이 아닙니다.")
    .max(URL_MAX, `URL은 ${URL_MAX}자까지 입력할 수 있습니다.`)
    .transform(normalizeJobUrl)
    .nullable(),
  company: z
    .string()
    .min(1, "회사명을 입력해주세요.")
    .max(TEXT_MAX, `회사명은 ${TEXT_MAX}자까지 입력할 수 있습니다.`),
  title: z
    .string()
    .min(1, "공고 제목을 입력해주세요.")
    .max(TEXT_MAX, `공고 제목은 ${TEXT_MAX}자까지 입력할 수 있습니다.`),
  deadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식이어야 합니다.")
    .nullable(),
  isRolling: z.boolean(),
  requiredSkills: z
    .array(
      z
        .string()
        .min(1)
        .max(
          SKILL_MAX,
          `기술스택 하나는 ${SKILL_MAX}자까지 입력할 수 있습니다.`,
        ),
    )
    .max(
      SKILL_COUNT_MAX,
      `기술스택은 ${SKILL_COUNT_MAX}개까지 담을 수 있습니다.`,
    ),
  status: z.enum(JOB_STATUSES),
  source: z.enum(JOB_SOURCES),
  rawContent: z
    .string()
    .max(
      RAW_CONTENT_MAX,
      `공고 원문은 ${RAW_CONTENT_MAX.toLocaleString("ko-KR")}자까지 저장합니다.`,
    )
    .nullable(),
};

/**
 * 마감일과 상시채용은 동시에 성립할 수 없다. 마감일이 들어오면 상시채용을 끈다.
 *
 * 거부하지 않고 바로잡는 이유: 상시채용이던 공고에 마감일이 생기는 건 정상적인
 * 흐름이다. 그때마다 "체크를 먼저 해제하세요"라고 되돌려보내면 사용자가 두 번
 * 저장해야 한다. 반대 방향(상시채용 체크 → 마감일 삭제)은 하지 않는다 -
 * 사용자가 적어둔 날짜를 조용히 지우는 쪽이 더 나쁘다.
 *
 * DB에도 같은 규칙이 check 제약으로 있다(0004). 여기는 그 제약에 걸리기 전에
 * 흔한 조합을 정리해주는 자리지, 유일한 방어선이 아니다.
 */
function clearRollingWhenDated<
  T extends { deadline?: string | null; isRolling?: boolean },
>(input: T): T {
  return input.deadline ? { ...input, isRolling: false } : input;
}

/**
 * 기본값을 얹은 공고 필드. transform을 붙이기 전 단계라 `.extend()`가 가능하다.
 * (ZodObject에 transform을 붙이면 extend/partial을 더 쓸 수 없다)
 */
const jobPostingObject = z.object({
  ...jobPostingFields,
  url: jobPostingFields.url.default(null),
  deadline: jobPostingFields.deadline.default(null),
  isRolling: jobPostingFields.isRolling.default(false),
  requiredSkills: jobPostingFields.requiredSkills.default([]),
  status: jobPostingFields.status.default("interested"),
  source: jobPostingFields.source.default("manual"),
  rawContent: jobPostingFields.rawContent.default(null),
});

export const jobPostingInputSchema = jobPostingObject.transform(
  clearRollingWhenDated,
);

export type JobPostingInput = z.infer<typeof jobPostingInputSchema>;

/**
 * 공고 생성 요청 본문. 폼 내용 + 파싱 시도 식별자.
 *
 * parse_method/parse_duration_ms를 직접 받지 않는 이유: 그러면 서버가 클라이언트가
 * 보낸 측정값을 그대로 저장하게 된다. id만 받고 값은 서버가 parse_attempts에서
 * 읽는다. 남의 id를 넣어도 RLS가 0행을 돌려주므로 manual_direct로 떨어진다.
 */
export const jobPostingCreateSchema = jobPostingObject
  .extend({
    parseId: z.uuid().optional(),
  })
  .transform(clearRollingWhenDated);

export type JobPostingCreateInput = z.infer<typeof jobPostingCreateSchema>;

export const jobPostingUpdateSchema = z
  .object(jobPostingFields)
  .partial()
  .extend({
    position: z.number().optional(),
    /**
     * 낙관적 잠금용. 클라이언트가 마지막으로 본 updatedAt을 함께 보내면
     * 서버가 더 최신 버전이 있는지 비교해 동시 편집 충돌을 감지한다.
     *
     * Postgres timestamptz는 `2026-08-23T06:00:00.123456+00:00`처럼 오프셋 표기로
     * 직렬화되므로 `offset: true`가 필요하다. (기본값은 `Z` 종결만 허용해서
     * DB에서 온 값을 그대로 되돌려보내면 전부 거부된다.)
     */
    expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .transform(clearRollingWhenDated);

export type JobPostingUpdate = z.infer<typeof jobPostingUpdateSchema>;

export const userSkillProfileInputSchema = z.object({
  skills: z
    .array(z.string().min(1).max(SKILL_MAX))
    .max(
      SKILL_COUNT_MAX * 2,
      `스킬은 ${SKILL_COUNT_MAX * 2}개까지 등록할 수 있습니다.`,
    )
    .default([]),
  experienceYears: z
    .number()
    .min(0, "경력은 0년 이상이어야 합니다.")
    .max(70, "경력 값을 확인해주세요.")
    .default(0),
});

export type UserSkillProfileInput = z.infer<typeof userSkillProfileInputSchema>;

export const noteInputSchema = z.object({
  content: z
    .string()
    .min(1, "메모 내용을 입력해주세요.")
    .max(
      NOTE_MAX,
      `메모는 ${NOTE_MAX.toLocaleString("ko-KR")}자까지 쓸 수 있습니다.`,
    ),
});

export type NoteInput = z.infer<typeof noteInputSchema>;
