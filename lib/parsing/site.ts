import type * as cheerio from "cheerio";
import { type ContentSection } from "@/lib/parsing/sections";
import type { JobSource } from "@/types/job-posting";

/**
 * 사이트 전용 파서. (파싱 체인 1단계 — JSON-LD보다 먼저)
 *
 * 원티드·리멤버는 둘 다 Next.js 서버 렌더링이라 페이지 안에
 * `<script id="__NEXT_DATA__">`로 공고 원본이 통째로 들어 있다. JSON-LD·OG보다
 * 이걸 먼저 보는 이유:
 * - 섹션별 본문(자격요건·주요업무·우대사항)이 줄바꿈과 줄머리 기호까지 살아 있다.
 *   DOM 텍스트를 긁으면 네비·푸터가 섞이고 공백이 뭉개져 구조가 사라진다.
 * - 원티드는 JSON-LD에 validThrough 키 자체가 없고, 리멤버는 JSON-LD의
 *   validThrough와 화면에 찍히는 마감일이 서로 다르다. 원본 필드가 더 정확하다.
 * - 리멤버는 기술스택까지 필드로 들어 있어 2단계(Claude)를 아예 건너뛴다.
 *
 * 구조가 바뀌면 조용히 null을 돌려주고 JSON-LD → OG → Claude로 내려간다.
 * 사이트 리뉴얼 한 번에 등록 자체가 막히면 안 된다.
 */

export interface SiteMetadata {
  title: string | null;
  company: string | null;
  /**
   * 지원 가능한 마지막 날. 사이트마다 끝값의 의미가 달라서 여기서 맞춘다.
   * (호출부의 toIsoDate가 형식을 한 번 더 정규화하므로 원본 값이어도 된다)
   */
  deadline: string | null;
  requiredSkills: string[];
  /** 마감일이 없고 사이트가 "모집 중"으로 표시한 공고. */
  isRolling: boolean;
  sections: ContentSection[];
}

/**
 * 섹션 노출 순서. 사이트가 보여주는 순서를 따른다.
 *
 * 공고를 쓴 사람이 그 순서로 읽히라고 배치한 글이라, 우리가 재배열하면 앞 섹션을
 * 받아 이어지는 문장이 뒤엉킨다. 지원 판단에 쓰는 섹션을 가리지 않는 건 순서가
 * 아니라 "접지 않기"로 해결한다. (job-posting-content.tsx의 ALWAYS_OPEN)
 *
 * 저장해 둔 실제 페이지의 DOM 순서로 확인:
 * 포지션 상세(intro) → 주요업무 → 자격요건 → [원티드 자신의 "상세 정보 더 보기"]
 * 뒤의 세 섹션은 펼쳐야 그려져서 HTML에 없다. 원티드 공통 레이아웃 순서를 쓴다.
 */
const WANTED_SECTIONS: ReadonlyArray<readonly [string, string]> = [
  ["intro", "회사 소개"],
  ["main_tasks", "주요업무"],
  ["requirements", "자격요건"],
  ["preferred_points", "우대사항"],
  ["benefits", "혜택 및 복지"],
  ["hire_rounds", "채용 절차"],
];

/**
 * 저장해 둔 실제 페이지의 DOM 순서로 확인 (목차와 본문이 같은 순서였다):
 * 공고소개 → 주요업무 → 자격요건 → 우대사항 → 채용절차 → 기타안내
 */
const REMEMBER_SECTIONS: ReadonlyArray<readonly [string, string]> = [
  ["introduction", "회사 소개"],
  ["jobDescription", "주요업무"],
  ["qualifications", "자격요건"],
  ["preferredQualifications", "우대사항"],
  ["recruitingProcess", "채용 절차"],
  ["additionalInformation", "추가 정보"],
];

export function extractSiteMetadata(
  $: cheerio.CheerioAPI,
  source: JobSource,
): SiteMetadata | null {
  if (source !== "wanted" && source !== "remember") return null;

  const data = readNextData($);
  if (!data) return null;

  return source === "wanted" ? fromWanted(data) : fromRemember(data);
}

/** `<script id="__NEXT_DATA__">`의 JSON. 없거나 깨졌으면 null. */
function readNextData($: cheerio.CheerioAPI): unknown {
  // 속성 순서나 개수가 사이트마다 달라서(원티드는 crossorigin이 붙는다)
  // 정규식 대신 id 선택자로 찾는다.
  const raw = $("script#__NEXT_DATA__").first().text();
  if (!raw.trim()) return null;

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function fromWanted(data: unknown): SiteMetadata | null {
  const posting = asRecord(dig(data, "props", "pageProps", "initialData"));
  if (!posting) return null;

  // due_time은 마감일이 있는 공고에만 들어오고, 상시채용이면 둘 다 null이다.
  // 리멤버의 endsAt과 달리 23:59:59처럼 포함 끝값으로 보여서 그대로 넘긴다.
  // (마감일 있는 원티드 공고 표본이 아직 없다 — 생기면 다시 확인할 것)
  const deadline = str(posting.due_time) ?? str(posting.close_time);

  return {
    title: str(posting.position),
    company: str(dig(posting, "company", "company_name")),
    deadline,
    // category_tag는 기술스택이 아니라 직무 분류("웹 개발자")라 스킬로 쓸 수 없다.
    // 원티드는 이 필드가 없어서 기술스택만 2단계로 넘어간다.
    requiredSkills: [],
    isRolling: !deadline && str(posting.status) === "active",
    sections: pickSections(posting, WANTED_SECTIONS),
  };
}

function fromRemember(data: unknown): SiteMetadata | null {
  const posting = findRememberPosting(data);
  if (!posting) return null;

  const deadline = endsAtToDeadline(str(posting.endsAt));

  return {
    title: str(posting.title),
    company: str(dig(posting, "organization", "name")),
    deadline,
    requiredSkills: list(dig(posting, "desiredProfileCondition", "skills"))
      .map((skill) => str(dig(skill, "name")))
      .filter((skill): skill is string => skill !== null),
    // explicitDue=false는 화면에 "채용 시 마감"으로 찍히는 공고다.
    // (358273으로 확인: explicitDue=false, endsAt=null, JSON-LD에 validThrough 없음)
    isRolling: !deadline && posting.explicitDue === false,
    sections: pickSections(posting, REMEMBER_SECTIONS),
  };
}

/**
 * 리멤버는 TanStack Query를 dehydrate 해서 내려준다. queries[0]을 바로 집지 않고
 * 공고로 보이는 항목을 찾는 이유: 쿼리를 하나라도 더 끼워 넣는 순간 순서가 밀린다.
 */
function findRememberPosting(data: unknown): Record<string, unknown> | null {
  const queries = list(
    dig(data, "props", "pageProps", "dehydratedState", "queries"),
  );

  for (const query of queries) {
    const posting = asRecord(dig(query, "state", "data", "data"));
    if (posting && posting.title !== undefined && posting.organization) {
      return posting;
    }
  }

  return null;
}

function pickSections(
  posting: Record<string, unknown>,
  fields: ReadonlyArray<readonly [string, string]>,
): ContentSection[] {
  return fields.flatMap(([key, heading]) => {
    // trim만 하고 줄바꿈·들여쓰기는 그대로 둔다. 줄머리 기호(•)와 소제목([개요])이
    // 본문 구조의 전부라서, 공백을 건드리면 화면에서 복원할 수 없다.
    const body = typeof posting[key] === "string" ? posting[key].trim() : "";
    return body ? [{ heading, body }] : [];
  });
}

/** 한국은 서머타임이 없어서 +09:00 고정이다. */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 리멤버의 endsAt을 "지원 가능한 마지막 날"로 바꾼다.
 *
 * endsAt은 마감 **시각**이고 그 경계는 포함되지 않는다. 관측값
 * `2027-01-01T00:00+09:00`은 2026-12-31까지 받는다는 뜻이고, 실제로 같은 페이지의
 * JSON-LD는 validThrough를 2026-12-31로 준다. 우리 deadline은 날짜만 저장하므로
 * 그대로 넣으면 하루 늦은 마감일로 보인다 — 마감일은 늦게 보이는 쪽이 더 위험하다.
 *
 * 1초를 빼는 규칙은 시각이 정확히 00:00:00일 때만 날짜를 옮긴다. 18:00이나
 * 23:59:59처럼 정각이 아닌 끝값은 1초를 빼도 같은 날에 남으므로 안전하다.
 */
function endsAtToDeadline(value: string | null): string | null {
  if (!value) return null;

  const endsAt = new Date(value);
  if (Number.isNaN(endsAt.getTime())) return null;

  // UTC 필드를 읽으려고 오프셋을 더한다. 서버 시계가 UTC(Vercel)든 KST(로컬)든
  // 같은 날짜가 나와야 하므로 toISOString 쪽에 맞춰 계산한다.
  return new Date(endsAt.getTime() - 1000 + KST_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

function dig(root: unknown, ...path: string[]): unknown {
  let current = root;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
