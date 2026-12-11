/**
 * Bedrock 비교용 fixture 생성 스크립트.
 *
 * 앱의 파싱 체인을 2단계(Claude) 직전까지만 돌려서, 실제로 LLM에 들어갈 입력
 * (text / known)을 그대로 떠낸다. 이 단계에서는 Claude를 호출하지 않는다.
 *
 * 실행:  DUMP_FIXTURES=1 npx vitest run scripts/bedrock-compare
 *
 * tsx·ts-node가 없고 lib/parsing이 "@/" alias를 쓰므로, 이미 깔려 있는 vitest를
 * 러너로 쓴다. 평소 `npm test`에서는 환경변수가 없어 건너뛴다.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import urls from "./urls.json" with { type: "json" };
import { extractMetadata, toIsoDate } from "@/lib/parsing/extract-metadata";
import { isClaudeConfigured } from "@/lib/parsing/extract-with-claude";
import { PageFetchError, fetchPage } from "@/lib/parsing/fetch-page";
import { PARSED_FIELDS } from "@/types/parsing";
import type { KnownFields } from "@/lib/parsing/extract-with-claude";
import type { ParsedField } from "@/types/parsing";

// vitest는 .env.local을 process.env에 넣어주지 않는다. ANTHROPIC_API_KEY가
// 없으면 isClaudeConfigured가 false라 reachesLlm이 전부 false가 된다.
try {
  process.loadEnvFile(".env.local");
} catch {
  // 없어도 진행한다. claudeConfigured로 기록된다.
}

/**
 * 2단계 진입 조건. 앱 코드를 한 줄도 고치지 않기 위해 원본에서 복사했다.
 * 원본: lib/parsing/parse-job-posting.ts:231-237 (missingFields, export 아님)
 * 원본이 바뀌면 이 복사본도 같이 고쳐야 한다.
 */
function missingFields(fields: KnownFields): ParsedField[] {
  return PARSED_FIELDS.filter((field) =>
    field === "requiredSkills"
      ? fields.requiredSkills.length === 0
      : fields[field] === null,
  );
}

const OUT_DIR = path.join(import.meta.dirname, "fixtures");
const GAP_MS = 2_000;
const NEEDED = 5;

interface Fixture {
  url: string;
  /** fetchPage는 성공 시 상태코드를 돌려주지 않는다. 실패는 reason/message로 남는다. */
  fetch:
    | { ok: true; status: "2xx"; finalUrl: string; truncated: boolean }
    | { ok: false; reason: string; message: string };
  strategy: "jsonld" | "og" | null;
  known: KnownFields;
  missing: ParsedField[];
  claudeConfigured: boolean;
  reachesLlm: boolean;
  text: string;
}

async function dump(url: string, claudeConfigured: boolean): Promise<Fixture> {
  const empty: KnownFields = {
    title: null,
    company: null,
    deadline: null,
    requiredSkills: [],
  };

  let page;
  try {
    page = await fetchPage(url);
  } catch (error) {
    return {
      url,
      fetch: {
        ok: false,
        reason: error instanceof PageFetchError ? error.reason : "unknown",
        message: error instanceof Error ? error.message : String(error),
      },
      strategy: null,
      known: empty,
      missing: missingFields(empty),
      claudeConfigured,
      // fetch가 실패하면 체인은 2단계가 아니라 수동 입력으로 내려간다.
      reachesLlm: false,
      text: "",
    };
  }

  const metadata = extractMetadata(page.html);
  // parse-job-posting.ts가 extractWithClaude에 넘기는 known과 같은 모양.
  const known: KnownFields = {
    title: metadata.title,
    company: metadata.company,
    deadline: toIsoDate(metadata.deadline),
    requiredSkills: metadata.requiredSkills,
  };
  const missing = missingFields(known);

  return {
    url,
    fetch: {
      ok: true,
      status: "2xx",
      finalUrl: page.finalUrl,
      truncated: page.truncated,
    },
    strategy: metadata.strategy,
    known,
    missing,
    claudeConfigured,
    reachesLlm: missing.length > 0 && claudeConfigured,
    text: metadata.text,
  };
}

describe.skipIf(!process.env.DUMP_FIXTURES)("bedrock fixture dump", () => {
  it(
    "2단계 직전 입력을 fixtures/에 저장한다",
    { timeout: (urls.length + 1) * (10_000 + GAP_MS) },
    async () => {
      mkdirSync(OUT_DIR, { recursive: true });
      const claudeConfigured = isClaudeConfigured();
      const fixtures: Fixture[] = [];

      // 원티드에 한 건씩 순서대로, 간격을 두고 보낸다.
      for (const [index, url] of urls.entries()) {
        if (index > 0) await new Promise((r) => setTimeout(r, GAP_MS));
        const fixture = await dump(url, claudeConfigured);
        fixtures.push(fixture);
        writeFileSync(
          path.join(OUT_DIR, `${url.split("/").pop()}.json`),
          JSON.stringify(fixture, null, 2),
        );
      }

      console.log(table(fixtures));

      const selected = fixtures.filter((f) => f.reachesLlm).slice(0, NEEDED);
      if (selected.length < NEEDED) {
        throw new Error(
          `reachesLlm=true 공고가 ${selected.length}건뿐입니다 (${NEEDED}건 필요). ` +
            `claudeConfigured=${claudeConfigured}. 비교를 중단합니다.`,
        );
      }

      writeFileSync(
        path.join(OUT_DIR, "selected.json"),
        JSON.stringify(
          selected.map((f) => f.url),
          null,
          2,
        ),
      );
      console.log(
        `\n비교 입력 ${NEEDED}건: ${selected.map((f) => f.url).join(", ")}`,
      );
    },
  );
});

function table(fixtures: Fixture[]): string {
  const rows = fixtures.map((f) => [
    f.url.split("/").pop() ?? "",
    f.fetch.ok ? "200" : `실패(${f.fetch.reason})`,
    f.strategy ?? "-",
    f.missing.join(",") || "-",
    String(f.reachesLlm),
    String(f.text.length),
  ]);
  const head = ["wd", "HTTP", "1단계", "known 빈 필드", "reachesLlm", "text"];
  const widths = head.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i].length)),
  );
  const line = (cells: string[]) =>
    cells.map((c, i) => c.padEnd(widths[i])).join("  ");
  return [
    line(head),
    line(widths.map((w) => "-".repeat(w))),
    ...rows.map(line),
  ].join("\n");
}
