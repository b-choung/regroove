/**
 * 앱의 2단계(Claude) 요청을 복사한 것. 양쪽 플랫폼이 같은 바디를 보내게 한다.
 *
 * 원본: lib/parsing/extract-with-claude.ts
 *   - extractionSchema : 14-19행
 *   - SYSTEM_PROMPT    : 23-32행
 *   - KnownFields      : 34-40행
 *   - 요청 파라미터·user 메시지 : 74-113행
 *
 * 복사한 이유: 이번 작업에서 앱 코드를 한 줄도 고치지 않기로 했고, 원본은
 * SYSTEM_PROMPT와 스키마를 export하지 않는다. (게다가 원본 모듈은 serverEnv()를
 * 거쳐 ANTHROPIC_API_KEY가 없으면 throw한다)
 * 원본이 바뀌면 이 복사본도 같이 고쳐야 비교가 의미를 갖는다.
 *
 * 앱과 일부러 다른 점 세 가지:
 *  (1) betas / fallbacks 제거 — Bedrock은 서버사이드 폴백을 지원하지 않는다.
 *      한쪽만 켜면 비교가 깨지므로 양쪽에서 뺀다.
 *  (2) 모델이 claude-opus-5가 아니라 opus-4-6 — Bedrock IAM이 이 모델만 허용한다.
 *      따라서 이 비교 결과는 운영 중인 파싱 품질과 1:1로 같지 않다.
 *  (3) maxRetries = 0 — 재시도가 섞이면 latency 측정이 오염되고 실패가 가려진다.
 *      (앱은 2다)
 */
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

export const extractionSchema = z.object({
  title: z.string().nullable(),
  company: z.string().nullable(),
  deadline: z.string().nullable(),
  requiredSkills: z.array(z.string()),
});

export type ClaudeExtraction = z.infer<typeof extractionSchema>;

export interface KnownFields {
  title: string | null;
  company: string | null;
  deadline: string | null;
  requiredSkills: string[];
}

export const EXTRACTED_FIELDS = [
  "title",
  "company",
  "deadline",
  "requiredSkills",
] as const satisfies readonly (keyof ClaudeExtraction)[];

const SYSTEM_PROMPT = `당신은 한국 채용 공고 페이지의 본문에서 정보를 추출하는 도구입니다.

규칙:
- 본문에 실제로 있는 내용만 채웁니다. 추측하거나 만들어내지 않습니다.
- 찾을 수 없는 값은 null(배열은 빈 배열)로 둡니다.
- company는 채용하는 회사 이름입니다. 공고를 게시한 채용 플랫폼 이름(사람인, 원티드, 잡플래닛)이 아닙니다.
- deadline은 YYYY-MM-DD 형식입니다. "상시채용", "채용 시 마감"처럼 날짜가 없으면 null입니다.
- requiredSkills는 기술 스택만 담습니다. 통용되는 표기를 씁니다(예: TypeScript, React, Next.js).
  "커뮤니케이션 능력", "성장 의지" 같은 소프트 스킬이나 학력·경력 조건은 넣지 않습니다.`;

/** 앱과 동일. Bedrock에서는 모델 ID만 다르다. */
export const MAX_TOKENS = 16_000;
export const TIMEOUT_MS = 60_000;
export const CLAUDE_MODEL = "claude-opus-4-6";
export const BEDROCK_MODEL = "anthropic.claude-opus-4-6-v1";
/** 이 계정에서 InvokeModel 권한이 열려 있는 리전. */
export const BEDROCK_REGION = "eu-west-2";

/** 모델 ID를 뺀 요청 바디. 양쪽이 이걸 그대로 쓴다. */
export function buildParams(input: { text: string; known: KnownFields }) {
  return {
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    output_config: {
      format: zodOutputFormat(extractionSchema),
      effort: "low" as const,
    },
    messages: [
      {
        role: "user" as const,
        content: [
          `이미 알아낸 값(그대로 두거나, 본문과 다르면 바로잡아 주세요):`,
          JSON.stringify(input.known, null, 2),
          "",
          "공고 페이지 본문:",
          input.text,
        ].join("\n"),
      },
    ],
  };
}
