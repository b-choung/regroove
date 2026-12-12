import { describe, expect, it, vi } from "vitest";
import { parsePastedText, type ParsePastedTextDeps } from "./parse-pasted-text";

/**
 * 붙여넣기 등록 경로.
 *
 * URL 체인과 나란한 경로라 같은 것들을 본다 — 어느 단계로 기록되는지,
 * 실패해도 입력을 잃지 않는지, 그리고 parse_attempts에 넣을 source가 규칙대로
 * 정해지는지. source는 NOT NULL에 기본값이 없어서 틀리면 insert 자체가 깨진다.
 */

const TEXT = "[자격요건]\n• 가상 경력 3년 이상\n• TypeScript 사용 경험";

const PARSE_MS = 1_200;

function clock() {
  let elapsed = 0;
  return () => {
    const current = elapsed;
    elapsed += PARSE_MS;
    return current;
  };
}

const extraction = {
  title: "프론트엔드 개발자",
  company: "가나다컴퍼니",
  deadline: "2027-03-31",
  requiredSkills: ["TypeScript", "React"],
};

function deps(
  overrides: Partial<ParsePastedTextDeps> = {},
): ParsePastedTextDeps {
  return {
    extractWithClaude: vi.fn(async () => extraction),
    isClaudeConfigured: () => true,
    now: clock(),
    ...overrides,
  };
}

describe("parsePastedText", () => {
  it("붙여넣은 본문만으로 필드를 채우고 paste로 기록한다", async () => {
    const outcome = await parsePastedText({ text: TEXT, url: null }, deps());

    expect(outcome).toMatchObject({ kind: "filled", method: "paste" });
    expect(outcome.result).toMatchObject({
      title: "프론트엔드 개발자",
      company: "가나다컴퍼니",
      deadline: "2027-03-31",
      requiredSkills: ["TypeScript", "React"],
      strategy: "paste",
      missing: [],
      isRolling: false,
    });
    expect(outcome.durationMs).toBe(PARSE_MS);
  });

  it("아는 값 없이 Claude를 부른다 (1단계가 없다)", async () => {
    const withDeps = deps();
    await parsePastedText({ text: TEXT, url: null }, withDeps);

    expect(withDeps.extractWithClaude).toHaveBeenCalledWith({
      text: TEXT,
      known: {
        title: null,
        company: null,
        deadline: null,
        requiredSkills: [],
      },
    });
  });

  it("1단계를 거치지 않았음을 측정값에 남긴다", async () => {
    const outcome = await parsePastedText({ text: TEXT, url: null }, deps());

    // metadata_method CHECK가 ('site','jsonld','og')만 받으므로 null이어야 한다.
    expect(outcome.diagnostics).toEqual({
      metadataMethod: null,
      missingAfterMetadata: ["title", "company", "deadline", "requiredSkills"],
      llmFilled: ["title", "company", "deadline", "requiredSkills"],
    });
  });

  it("붙여넣은 원문을 그대로 본문으로 둔다", async () => {
    const outcome = await parsePastedText({ text: TEXT, url: null }, deps());

    // 줄바꿈과 줄머리 기호가 살아 있어야 섹션 없는 본문으로 표시된다.
    expect(outcome.result.rawContent).toBe(TEXT);
  });

  it("날짜가 아닌 마감일은 버린다", async () => {
    const outcome = await parsePastedText(
      { text: TEXT, url: null },
      deps({
        extractWithClaude: async () => ({
          ...extraction,
          deadline: "상시채용",
        }),
      }),
    );

    expect(outcome.result.deadline).toBeNull();
    // 상시채용 여부는 붙여넣기로 알 수 없다. 폼에서 사용자가 체크한다.
    expect(outcome.result.isRolling).toBe(false);
  });
});

describe("parsePastedText - source 규칙", () => {
  const sourceOf = async (url: string | null) =>
    (await parsePastedText({ text: TEXT, url }, deps())).result.source;

  it("URL이 없으면 manual", async () => {
    expect(await sourceOf(null)).toBe("manual");
  });

  it("아는 사이트 URL이면 그 사이트", async () => {
    expect(await sourceOf("https://www.wanted.co.kr/wd/12345")).toBe("wanted");
    expect(
      await sourceOf("https://career.rememberapp.co.kr/job/posting/358273"),
    ).toBe("remember");
  });

  // 붙여넣기는 사람인·잡플래닛·그룹바이 공고를 등록하는 유일한 길이다. 자동으로
  // 가져오지 못했을 뿐 사용자가 그 사이트에서 본 공고이고, 붙여넣기로 들어온
  // 공고일수록 출처가 유일하게 남는 단서다.
  it("자동 파싱 제외 사이트 URL이어도 그 사이트로 적는다", async () => {
    expect(
      await sourceOf(
        "https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1",
      ),
    ).toBe("saramin");
    expect(await sourceOf("https://www.jobplanet.co.kr/job_postings/1")).toBe(
      "jobplanet",
    );
    expect(await sourceOf("https://groupby.kr/positions/14232")).toBe(
      "groupby",
    );
  });

  it("모르는 사이트 URL이면 manual", async () => {
    expect(await sourceOf("https://example.com/careers/1")).toBe("manual");
  });

  it("URL을 정규화해서 돌려준다", async () => {
    const outcome = await parsePastedText(
      {
        text: TEXT,
        url: "https://career.rememberapp.co.kr/job/posting/358273",
      },
      deps(),
    );

    expect(outcome.result.url).toBe(
      "https://career.rememberapp.co.kr/job/posting/358273",
    );
  });
});

describe("parsePastedText - 실패할 때", () => {
  it("Claude가 없으면 건너뛰고 수동 입력으로 내린다", async () => {
    const outcome = await parsePastedText(
      { text: TEXT, url: null },
      deps({ isClaudeConfigured: () => false }),
    );

    expect(outcome).toMatchObject({
      kind: "failed",
      reason: "llm_not_configured",
    });
    expect(outcome.result.strategy).toBe("manual");
  });

  it("추출이 실패해도 붙여넣은 원문은 돌려준다", async () => {
    const outcome = await parsePastedText(
      { text: TEXT, url: null },
      deps({ extractWithClaude: async () => null }),
    );

    expect(outcome).toMatchObject({ kind: "failed", reason: "llm_failed" });
    // 다시 붙여넣게 하는 건 그 자체로 입력을 잃는 일이다.
    expect(outcome.result.rawContent).toBe(TEXT);
  });

  it("한 필드도 못 채우면 llm_empty다", async () => {
    const outcome = await parsePastedText(
      { text: TEXT, url: null },
      deps({
        extractWithClaude: async () => ({
          title: null,
          company: null,
          deadline: null,
          requiredSkills: [],
        }),
      }),
    );

    expect(outcome).toMatchObject({ kind: "failed", reason: "llm_empty" });
    expect(outcome.result.strategy).toBe("manual");
  });

  it("실패해도 source는 비우지 않는다", async () => {
    // parse_attempts.source는 NOT NULL에 기본값이 없다.
    const outcome = await parsePastedText(
      { text: TEXT, url: "https://www.wanted.co.kr/wd/12345" },
      deps({ extractWithClaude: async () => null }),
    );

    expect(outcome.result.source).toBe("wanted");
  });
});
