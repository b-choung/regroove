// Anthropic SDK를 끌어오므로 클라이언트에서 import 하면 빌드가 깨진다.
import "server-only";
import {
  extractWithClaude as defaultExtractWithClaude,
  isClaudeConfigured as defaultIsClaudeConfigured,
  type KnownFields,
} from "@/lib/parsing/extract-with-claude";
import { toIsoDate } from "@/lib/parsing/extract-metadata";
import { missingFields } from "@/lib/parsing/parse-job-posting";
import { detectSource } from "@/lib/parsing/source";
import {
  PARSED_FIELDS,
  type ParsedJobPosting,
  type ParseOutcome,
} from "@/types/parsing";

/**
 * 붙여넣은 공고 본문에서 정보를 뽑는다.
 *
 * URL 파싱 체인(parse-job-posting.ts)과 나란한 별도 경로다. 외부 사이트에 아무
 * 요청도 보내지 않으므로 1단계(구조화 메타데이터)가 통째로 없고, 본문을 바로
 * 2단계(Claude)에 넘긴다. 자동 파싱이 막힌 사이트와 사내 공고처럼 URL로는 손쓸
 * 수 없는 공고를 등록하는 유일한 길이다.
 *
 * 결과를 바로 저장하지 않는다. 폼에 채워 보여주고 사용자가 확인·수정한 뒤
 * 저장한다 — LLM이 회사명을 잘못 읽어도 사용자가 고칠 기회가 있어야 한다.
 */

export interface ParsePastedTextDeps {
  extractWithClaude: typeof defaultExtractWithClaude;
  isClaudeConfigured: () => boolean;
  now: () => number;
}

const defaultDeps: ParsePastedTextDeps = {
  extractWithClaude: defaultExtractWithClaude,
  isClaudeConfigured: defaultIsClaudeConfigured,
  now: Date.now,
};

/** 아무것도 모르는 상태에서 시작한다. 1단계가 없으니 known이 전부 비어 있다. */
const NOTHING_KNOWN: KnownFields = {
  title: null,
  company: null,
  deadline: null,
  requiredSkills: [],
};

export async function parsePastedText(
  { text, url }: { text: string; url: string | null },
  deps: ParsePastedTextDeps = defaultDeps,
): Promise<ParseOutcome> {
  const startedAt = deps.now();
  // URL이 없으면 manual, 아는 다섯 사이트면 그 사이트, 그 외 URL도 manual.
  // 자동 파싱하지 않는 사이트(사람인·잡플래닛·그룹바이)도 출처로는 남긴다 - 붙여넣기로
  // 들어온 공고일수록 어느 사이트에서 봤는지가 유일하게 남는 단서다.
  // (detectSource가 모르는 호스트를 manual로 돌려주므로 규칙이 그대로 맞는다)
  const source = url ? detectSource(url) : "manual";
  const elapsed = () => deps.now() - startedAt;

  /** 1단계를 아예 거치지 않았다는 기록. metadata_method는 null이다. */
  const diagnostics = {
    metadataMethod: null,
    missingAfterMetadata: [...PARSED_FIELDS],
    llmFilled: [] as ParsedJobPosting["missing"],
  };

  const failed = (
    reason: "llm_not_configured" | "llm_failed" | "llm_empty",
    warning: string,
  ): ParseOutcome => ({
    kind: "failed",
    reason,
    durationMs: elapsed(),
    result: {
      url,
      source,
      ...NOTHING_KNOWN,
      isRolling: false,
      // 추출이 실패해도 붙여넣은 원문은 돌려준다. 사용자가 다시 붙여넣게 하는
      // 건 그 자체로 입력을 잃는 일이다.
      rawContent: text,
      strategy: "manual",
      missing: [...PARSED_FIELDS],
      warnings: [warning],
    },
    diagnostics,
  });

  if (!deps.isClaudeConfigured()) {
    return failed(
      "llm_not_configured",
      "ANTHROPIC_API_KEY가 없어 자동 추출을 건너뛰었습니다. 직접 입력해주세요.",
    );
  }

  const extracted = await deps.extractWithClaude({
    text,
    known: NOTHING_KNOWN,
  });

  if (!extracted) {
    return failed(
      "llm_failed",
      "붙여넣은 내용에서 정보를 뽑지 못했습니다. 직접 입력해주세요.",
    );
  }

  const fields: KnownFields = {
    title: clean(extracted.title),
    company: clean(extracted.company),
    // "상시채용"처럼 날짜가 아닌 값이 올 수 있어 형식을 다시 검사한다.
    deadline: toIsoDate(clean(extracted.deadline)),
    requiredSkills: extracted.requiredSkills
      .map((skill) => skill.trim())
      .filter(Boolean),
  };

  const missing = missingFields(fields, false);
  const filled = PARSED_FIELDS.filter((field) => !missing.includes(field));
  const durationMs = elapsed();

  // 한 필드도 못 채웠으면 결과적으로 수동 입력이다.
  if (filled.length === 0) {
    return failed(
      "llm_empty",
      "붙여넣은 내용에서 공고 정보를 찾지 못했습니다. 직접 입력해주세요.",
    );
  }

  const result: ParsedJobPosting = {
    url,
    source,
    ...fields,
    // 붙여넣기로는 상시채용 여부를 알 수 없다. 폼에서 사용자가 직접 체크한다.
    isRolling: false,
    rawContent: text,
    strategy: "paste",
    missing,
    warnings: [],
  };

  return {
    kind: "filled",
    method: "paste",
    durationMs,
    result,
    diagnostics: { ...diagnostics, llmFilled: filled },
  };
}

function clean(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
