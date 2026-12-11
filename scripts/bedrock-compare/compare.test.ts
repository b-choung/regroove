/**
 * @vitest-environment node
 *
 * 이 저장소의 vitest 기본 환경은 jsdom이고, Anthropic SDK는 브라우저 같은
 * 환경이면 키 노출을 막기 위해 요청 전에 던진다(dangerouslyAllowBrowser).
 * 여기서만 node 환경으로 돌린다. 설정 파일은 건드리지 않는다.
 */
/**
 * Claude API 직접 호출 vs Amazon Bedrock 호출 비교.
 *
 * 같은 프롬프트·같은 모델·같은 입력(fixtures/)으로 양쪽을 번갈아 호출해서
 * latency, 성공률, 토큰, 추출 결과를 기록한다. 요청 바디는 prompt.ts 하나에서
 * 나오므로 양쪽이 어긋날 수 없다.
 *
 * 실행 (유료):
 *   SMOKE=1 npx vitest run scripts/bedrock-compare/compare.test.ts        # 1건 × 2 = 2회
 *   RUN_COMPARE=1 REPEATS=3 npx vitest run scripts/bedrock-compare/compare.test.ts
 *
 * 플래그가 없으면 건너뛴다(`npm test`가 유료 호출을 하지 않게).
 * fixtures는 dump-fixtures.test.ts가 미리 만들어 둔 것을 읽기만 한다.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import Anthropic from "@anthropic-ai/sdk";
import { describe, it } from "vitest";
import {
  BEDROCK_MODEL,
  BEDROCK_REGION,
  CLAUDE_MODEL,
  EXTRACTED_FIELDS,
  TIMEOUT_MS,
  buildParams,
  type ClaudeExtraction,
  type KnownFields,
} from "./prompt";

// vitest는 .env.local을 process.env에 넣어주지 않는다.
// ANTHROPIC_API_KEY / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY를 여기서 읽는다.
// 값은 SDK가 env에서 직접 집어가므로 이 스크립트는 키를 변수로 들고 있지 않다.
try {
  process.loadEnvFile(".env.local");
} catch {
  // 없으면 클라이언트 생성 시점에 터진다. 그게 더 분명하다.
}

const FIXTURE_DIR = path.join(import.meta.dirname, "fixtures");
const OUT_DIR = path.join(import.meta.dirname, "results");
/** 연속 호출 사이 간격. 레이트리밋 버스트를 피한다. */
const GAP_MS = 500;
const PLATFORMS = ["claude", "bedrock"] as const;
/**
 * 한쪽만 돌릴 때 쓴다. 예: 접근 권한을 고친 뒤 Bedrock만 1회 확인.
 *   SMOKE=1 PLATFORM=bedrock npx vitest run ...
 * 결과 파일 이름에 `-bedrock-only`가 붙어 본 측정과 섞이지 않는다.
 */
const ONLY = process.env.PLATFORM as Platform | undefined;
/** 타임아웃 계산용 상한. 실제 건수는 selected.json이 정한다. */
const MAX_FIXTURES = 5;
/** 같은 플랫폼에서 이만큼 연속 실패하면 멈춘다. */
const FAIL_LIMIT = 3;

type Platform = (typeof PLATFORMS)[number];
type Field = (typeof EXTRACTED_FIELDS)[number];

interface Fixture {
  url: string;
  known: KnownFields;
  text: string;
  reachesLlm: boolean;
}

interface CallRecord {
  platform: Platform;
  id: string;
  rep: number;
  latencyMs: number;
  ok: boolean;
  error: { name: string; status: number | null; message: string } | null;
  stopReason: string | null;
  usage: { input: number; output: number } | null;
  /** 스키마대로 파싱된 결과를 받았는지. */
  schemaOk: boolean;
  parsed: ClaudeExtraction | null;
  filled: Record<Field, boolean>;
}

const clients: { [P in Platform]?: Anthropic | AnthropicBedrock } = {};

function clientFor(platform: Platform): Anthropic | AnthropicBedrock {
  clients[platform] ??=
    platform === "claude"
      ? new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 0 })
      : new AnthropicBedrock({
          awsRegion: BEDROCK_REGION,
          timeout: TIMEOUT_MS,
          maxRetries: 0,
        });
  return clients[platform];
}

function loadFixtures(): Fixture[] {
  const selected: string[] = JSON.parse(
    readFileSync(path.join(FIXTURE_DIR, "selected.json"), "utf8"),
  );
  return selected.map((url) =>
    JSON.parse(
      readFileSync(path.join(FIXTURE_DIR, `${wdId(url)}.json`), "utf8"),
    ),
  );
}

const wdId = (url: string) => url.split("/").pop() ?? url;

function describeError(error: unknown) {
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status: unknown }).status)
      : null;
  return {
    name: error instanceof Error ? error.name : typeof error,
    status: Number.isFinite(status) ? status : null,
    // 키는 SDK 에러 메시지에 들어가지 않지만, 길이를 잘라 바디 덤프를 막는다.
    message: (error instanceof Error ? error.message : String(error)).slice(
      0,
      400,
    ),
  };
}

function filledOf(parsed: ClaudeExtraction | null): Record<Field, boolean> {
  return {
    title: !!parsed?.title?.trim(),
    company: !!parsed?.company?.trim(),
    deadline: !!parsed?.deadline?.trim(),
    requiredSkills: (parsed?.requiredSkills?.length ?? 0) > 0,
  };
}

async function callOnce(
  platform: Platform,
  fixture: Fixture,
  rep: number,
): Promise<CallRecord> {
  const model = platform === "claude" ? CLAUDE_MODEL : BEDROCK_MODEL;
  const base = { platform, id: wdId(fixture.url), rep };
  const startedAt = performance.now();
  try {
    const response = await clientFor(platform).beta.messages.parse({
      model,
      ...buildParams(fixture),
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    // 거절이면 content가 비어 있을 수 있어 먼저 본다. (앱과 같은 처리)
    const parsed =
      response.stop_reason === "refusal"
        ? null
        : (response.parsed_output ?? null);
    return {
      ...base,
      latencyMs,
      ok: true,
      error: null,
      stopReason: response.stop_reason ?? null,
      usage: {
        input: response.usage.input_tokens,
        output: response.usage.output_tokens,
      },
      schemaOk: parsed !== null,
      parsed,
      filled: filledOf(parsed),
    };
  } catch (error) {
    return {
      ...base,
      latencyMs: Math.round(performance.now() - startedAt),
      ok: false,
      error: describeError(error),
      stopReason: null,
      usage: null,
      schemaOk: false,
      parsed: null,
      filled: filledOf(null),
    };
  }
}

describe.skipIf(!process.env.RUN_COMPARE && !process.env.SMOKE)(
  "claude vs bedrock",
  () => {
    const smoke = !!process.env.SMOKE;
    const reps = smoke ? 1 : Math.max(1, Number(process.env.REPEATS ?? 3));

    it(
      `${smoke ? "스모크" : "본 측정"}: 공고 × ${PLATFORMS.length}플랫폼 × ${reps}회`,
      // fixtures 읽기는 it 안에서 한다. 건너뛸 때도 실행되는 자리에서 읽으면
      // fixtures가 없는 체크아웃에서 `npm test`가 수집 단계에서 깨진다.
      {
        timeout: MAX_FIXTURES * reps * PLATFORMS.length * (TIMEOUT_MS + GAP_MS),
      },
      async () => {
        const all = loadFixtures();
        const fixtures = smoke ? all.slice(0, 1) : all;
        const platforms = ONLY ? [ONLY] : PLATFORMS;
        const calls = fixtures.length * reps * platforms.length;
        const records: CallRecord[] = [];
        let n = 0;
        // 한쪽 플랫폼이 연속 3회 실패하면 남은 호출은 돈만 쓰고 비교도 못 한다.
        const streak: Record<Platform, number> = { claude: 0, bedrock: 0 };
        let aborted: string | null = null;

        for (let rep = 1; rep <= reps; rep += 1) {
          for (const [index, fixture] of fixtures.entries()) {
            // 같은 공고의 두 호출을 붙여서 보내고(네트워크 조건을 비슷하게),
            // 순서는 반복·공고마다 뒤집어 순서 편향을 줄인다.
            const order =
              (rep + index) % 2 === 0 ? platforms : [...platforms].reverse();
            for (const platform of order) {
              if (n > 0) await new Promise((r) => setTimeout(r, GAP_MS));
              n += 1;
              const record = await callOnce(platform, fixture, rep);
              records.push(record);
              write(
                `[${n}/${calls}] ${record.platform} wd${record.id} rep${rep} ` +
                  `${record.latencyMs}ms ${record.ok ? "ok" : `실패(${record.error?.name})`}\n`,
              );
              streak[platform] = record.ok ? 0 : streak[platform] + 1;
              if (streak[platform] >= FAIL_LIMIT) {
                aborted = `${platform} 연속 ${FAIL_LIMIT}회 실패로 ${n}/${calls}회에서 중단`;
                break;
              }
            }
            if (aborted) break;
          }
          if (aborted) break;
        }
        if (aborted) write(`\n!! ${aborted}\n`);

        const stamp =
          new Date().toISOString().replace(/[:.]/g, "-") +
          (ONLY ? `-${ONLY}-only` : "");
        const markdown =
          (aborted ? `> 중단: ${aborted}\n\n` : "") +
          report(records, fixtures, reps);
        mkdirSync(OUT_DIR, { recursive: true });
        writeFileSync(
          path.join(OUT_DIR, `${stamp}.json`),
          JSON.stringify(
            {
              startedAt: stamp,
              // 확인용 단발 실행인지, 본 측정인지 파일만 봐도 알게 한다.
              label: ONLY
                ? `${ONLY} 단독 확인 (${smoke ? "스모크" : "본 측정"} 설정)`
                : smoke
                  ? "스모크"
                  : "본 측정",
              platforms,
              models: { claude: CLAUDE_MODEL, bedrock: BEDROCK_MODEL },
              region: BEDROCK_REGION,
              reps,
              aborted,
              records,
            },
            null,
            2,
          ),
        );
        writeFileSync(path.join(OUT_DIR, `${stamp}.md`), markdown);
        // vitest가 console.log를 삼키는 경우가 있어 stdout에 직접 쓰고 파일로도 남긴다.
        write(`\n${markdown}\n→ results/${stamp}.{json,md}\n`);
      },
    );
  },
);

const write = (text: string) => process.stdout.write(text);

/** 마크다운 표 한 장. */
function md(head: string[], rows: string[][]): string {
  return [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

const mean = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
const show = (value: number | null) => (value === null ? "-" : String(value));

/** requiredSkills는 순서를 보지 않는다. 값 집합이 같으면 일치로 센다. */
function sameField(
  field: Field,
  a: ClaudeExtraction | null,
  b: ClaudeExtraction | null,
): boolean {
  if (!a || !b) return false;
  if (field === "requiredSkills") {
    return (
      JSON.stringify([...a.requiredSkills].sort()) ===
      JSON.stringify([...b.requiredSkills].sort())
    );
  }
  return a[field] === b[field];
}

function report(
  records: CallRecord[],
  fixtures: Fixture[],
  reps: number,
): string {
  const sections: string[] = [];

  sections.push(
    `## 플랫폼 요약\n\n` +
      md(
        [
          "플랫폼",
          "호출",
          "성공",
          "스키마 OK",
          "latency 평균(전체)",
          "latency 평균(반복1 제외)",
          "최소",
          "최대",
          "입력토큰 평균",
          "출력토큰 평균",
        ],
        PLATFORMS.map((platform) => {
          const rows = records.filter((r) => r.platform === platform);
          const ok = rows.filter((r) => r.ok);
          const later = ok.filter((r) => r.rep > 1).map((r) => r.latencyMs);
          const lat = ok.map((r) => r.latencyMs);
          return [
            platform,
            String(rows.length),
            `${ok.length}/${rows.length}`,
            `${rows.filter((r) => r.schemaOk).length}/${rows.length}`,
            show(mean(lat)),
            reps > 1 ? show(mean(later)) : "-",
            show(lat.length ? Math.min(...lat) : null),
            show(lat.length ? Math.max(...lat) : null),
            show(mean(ok.map((r) => r.usage?.input ?? 0))),
            show(mean(ok.map((r) => r.usage?.output ?? 0))),
          ];
        }),
      ) +
      `\n\n리전이 다르므로(${BEDROCK_REGION} vs Anthropic 엔드포인트) latency 차이에는 모델 외 요인이 섞인다.`,
  );

  sections.push(
    `## 호출별\n\n` +
      md(
        [
          "플랫폼",
          "wd",
          "rep",
          "ms",
          "stop_reason",
          "in/out",
          "채운 필드",
          "에러",
        ],
        records.map((r) => [
          r.platform,
          r.id,
          String(r.rep),
          String(r.latencyMs),
          r.stopReason ?? "-",
          r.usage ? `${r.usage.input}/${r.usage.output}` : "-",
          EXTRACTED_FIELDS.filter((f) => r.filled[f]).join(",") || "-",
          r.error
            ? `${r.error.name}${r.error.status ? ` ${r.error.status}` : ""}: ${r.error.message.slice(0, 80)}`
            : "-",
        ]),
      ),
  );

  const mismatches: string[] = [];
  sections.push(
    `## 같은 공고, 두 플랫폼 필드 일치 (반복별 쌍 기준)\n\n` +
      md(
        ["wd", ...EXTRACTED_FIELDS],
        fixtures.map((fixture) => {
          const id = wdId(fixture.url);
          const pairs = Array.from({ length: reps }, (_, i) => i + 1).map(
            (rep) => ({
              rep,
              claude:
                records.find(
                  (r) =>
                    r.id === id && r.rep === rep && r.platform === "claude",
                )?.parsed ?? null,
              bedrock:
                records.find(
                  (r) =>
                    r.id === id && r.rep === rep && r.platform === "bedrock",
                )?.parsed ?? null,
            }),
          );
          return [
            id,
            ...EXTRACTED_FIELDS.map((field) => {
              const agree = pairs.filter((p) =>
                sameField(field, p.claude, p.bedrock),
              );
              for (const p of pairs) {
                if (!sameField(field, p.claude, p.bedrock)) {
                  mismatches.push(
                    `- wd${id} rep${p.rep} ${field}: claude=${JSON.stringify(p.claude?.[field] ?? null)} / bedrock=${JSON.stringify(p.bedrock?.[field] ?? null)}`,
                  );
                }
              }
              return `${agree.length}/${pairs.length}`;
            }),
          ];
        }),
      ) +
      (mismatches.length
        ? `\n\n### 불일치\n${mismatches.join("\n")}`
        : `\n\n불일치 없음.`),
  );

  return sections.join("\n\n");
}
