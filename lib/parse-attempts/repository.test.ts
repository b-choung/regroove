import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database, ParseAttemptRow } from "@/types/database";
import type { ParseOutcome } from "@/types/parsing";
import { recordParseAttempt } from "./repository";

/**
 * 측정 기록 INSERT.
 *
 * 컬럼 제약을 코드가 실제로 지키는지 보는 테스트다. parse_attempts.source는
 * NOT NULL에 기본값이 없어서 빠지면 insert가 통째로 실패하고, metadata_method는
 * ('site','jsonld','og')만 받아서 붙여넣기 경로는 반드시 null이어야 한다.
 * 이걸 DB에 가서야 알면 사용자는 "불러오기가 안 된다"만 보게 된다.
 */

const USER_ID = "22222222-2222-2222-2222-222222222222";

/** insert에 넘어간 행을 붙잡아 두는 가짜 클라이언트. */
function fakeClient() {
  const inserted: Record<string, unknown>[] = [];

  const client = {
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        inserted.push(row);
        return {
          select: () => ({
            single: async () => ({
              data: { id: "33333333-3333-3333-3333-333333333333" },
              error: null,
            }),
          }),
        };
      },
    }),
  } as unknown as SupabaseClient<Database>;

  return { client, inserted };
}

const pasteOutcome: ParseOutcome = {
  kind: "filled",
  method: "paste",
  durationMs: 1_200,
  result: {
    url: null,
    source: "manual",
    title: "프론트엔드 개발자",
    company: "가나다컴퍼니",
    deadline: null,
    isRolling: false,
    requiredSkills: ["TypeScript"],
    rawContent: "공고 본문",
    strategy: "paste",
    missing: [],
    warnings: [],
  },
  diagnostics: {
    metadataMethod: null,
    missingAfterMetadata: ["title", "company", "deadline", "requiredSkills"],
    llmFilled: ["title", "company", "deadline", "requiredSkills"],
  },
};

describe("recordParseAttempt", () => {
  it("붙여넣기 등록을 paste로, URL 없이 기록한다", async () => {
    const { client, inserted } = fakeClient();

    await recordParseAttempt(client, USER_ID, pasteOutcome);

    expect(inserted[0]).toMatchObject({
      user_id: USER_ID,
      url: null,
      method: "paste",
      // 1단계를 거치지 않았다. metadata_method CHECK가 paste를 받지 않는다.
      metadata_method: null,
      failed_reason: null,
    });
  });

  it("source를 반드시 함께 넣는다", async () => {
    const { client, inserted } = fakeClient();

    await recordParseAttempt(client, USER_ID, pasteOutcome);

    // NOT NULL에 기본값이 없어서 키가 빠지면 insert가 실패한다.
    const row = inserted[0] as Partial<ParseAttemptRow>;
    expect(row).toHaveProperty("source");
    expect(row.source).toBe("manual");
  });

  it("URL이 함께 온 붙여넣기는 그 사이트를 source로 적는다", async () => {
    const { client, inserted } = fakeClient();
    const url = "https://www.wanted.co.kr/wd/12345";

    await recordParseAttempt(client, USER_ID, {
      ...pasteOutcome,
      result: { ...pasteOutcome.result, url, source: "wanted" },
    });

    expect(inserted[0]).toMatchObject({ url, source: "wanted" });
  });

  it("실패한 시도는 사유와 함께 manual로 기록한다", async () => {
    const { client, inserted } = fakeClient();

    await recordParseAttempt(client, USER_ID, {
      kind: "failed",
      reason: "llm_failed",
      durationMs: 900,
      result: { ...pasteOutcome.result, strategy: "manual" },
      diagnostics: { ...pasteOutcome.diagnostics, llmFilled: [] },
    });

    expect(inserted[0]).toMatchObject({
      method: "manual",
      failed_reason: "llm_failed",
      source: "manual",
      duration_ms: 900,
    });
  });
});
