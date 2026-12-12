import { describe, expect, it, vi } from "vitest";
import { PageFetchError } from "./fetch-page";
import { parseJobPosting, type ParseDeps } from "./parse-job-posting";

/**
 * 폴백 체인 순서 + 단계 기록 테스트.
 *
 * 네트워크와 Claude 호출을 가짜로 바꿔 "어느 단계까지 내려갔는지"를 검증한다.
 * CLAUDE.md가 이 순서를 아키텍처 원칙으로 못박아 뒀으므로, 깨지면 바로 알아야 한다.
 * 측정값(parse_method·duration·실패 사유)도 같은 판정에서 나오므로 함께 본다.
 */

const page = {
  html: "<html></html>",
  truncated: false,
  finalUrl: "https://www.wanted.co.kr/wd/12345",
};

const completeMetadata = {
  title: "프론트엔드 개발자",
  company: "가나다컴퍼니",
  deadline: "2026-09-30",
  requiredSkills: ["TypeScript"],
  isRolling: false,
  sections: [],
  strategy: "jsonld" as const,
  text: "본문",
};

/** 1단계가 아무것도 못 찾은 상태. */
const emptyMetadata = {
  title: null,
  company: null,
  deadline: null,
  requiredSkills: [],
  isRolling: false,
  sections: [],
  strategy: null,
  text: "공고 본문 원문",
};

/**
 * 읽을 때마다 PARSE_MS씩 흐르는 시계. parseJobPosting이 시작과 종료에 한 번씩
 * 읽으므로 durationMs는 항상 PARSE_MS가 된다. 실제 시계를 쓰면 0ms가 나와
 * "측정이 되긴 하는지"를 구분할 수 없다.
 */
const PARSE_MS = 1_500;

function clock() {
  let elapsed = 0;
  return () => {
    const current = elapsed;
    elapsed += PARSE_MS;
    return current;
  };
}

function deps(overrides: Partial<ParseDeps> = {}): ParseDeps {
  return {
    fetchPage: vi.fn(async () => page),
    extractMetadata: vi.fn(() => completeMetadata),
    extractWithClaude: vi.fn(async () => null),
    isClaudeConfigured: () => true,
    now: clock(),
    ...overrides,
  };
}

/** 결과 본문만 보는 테스트용. 측정값은 outcome을 직접 받아 검증한다. */
async function parseResult(overrides: Partial<ParseDeps> = {}) {
  const outcome = await parseJobPosting(page.finalUrl, deps(overrides));
  return outcome.result;
}

describe("parseJobPosting", () => {
  it("1단계로 다 채우면 Claude를 부르지 않는다", async () => {
    const withDeps = deps();
    const outcome = await parseJobPosting(page.finalUrl, withDeps);

    expect(withDeps.extractWithClaude).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ kind: "filled", method: "jsonld" });
    expect(outcome.result).toMatchObject({
      title: "프론트엔드 개발자",
      company: "가나다컴퍼니",
      deadline: "2026-09-30",
      requiredSkills: ["TypeScript"],
      strategy: "jsonld",
      missing: [],
      source: "wanted",
    });
  });

  describe("상시채용", () => {
    /** 사이트 파서가 "마감일 없이 모집 중"으로 읽어낸 공고. */
    const rollingMetadata = {
      ...completeMetadata,
      deadline: null,
      isRolling: true,
      strategy: "site" as const,
    };

    it("상시채용이면 마감일을 미충족으로 세지 않는다", async () => {
      const withDeps = deps({ extractMetadata: () => rollingMetadata });
      const outcome = await parseJobPosting(page.finalUrl, withDeps);

      // 없는 게 정상인 날짜를 Claude에게 물으면 안 된다.
      expect(withDeps.extractWithClaude).not.toHaveBeenCalled();
      expect(outcome).toMatchObject({ kind: "filled", method: "site" });
      expect(outcome.result.missing).toEqual([]);
      expect(outcome.result.isRolling).toBe(true);
    });

    it("2단계가 마감일을 채워 넣으면 상시채용을 끈다", async () => {
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          extractMetadata: () => ({
            ...rollingMetadata,
            requiredSkills: [],
          }),
          extractWithClaude: async () => ({
            title: null,
            company: null,
            // 상시채용인데 LLM이 본문에서 날짜를 찾아낸 경우.
            deadline: "2027-02-03",
            requiredSkills: ["React"],
          }),
        }),
      );

      // 마감일과 상시채용이 함께 저장되면 DB check 제약에 걸려 422로 튕긴다.
      expect(outcome.result.deadline).toBe("2027-02-03");
      expect(outcome.result.isRolling).toBe(false);
    });

    it("섹션 원문을 본문으로 저장한다", async () => {
      const result = await parseResult({
        extractMetadata: () => ({
          ...rollingMetadata,
          text: "## 자격요건\n• 가상 경력 3년 이상",
        }),
      });

      expect(result.rawContent).toBe("## 자격요건\n• 가상 경력 3년 이상");
    });
  });

  it("OG만으로 다 채우면 og로 기록한다", async () => {
    const outcome = await parseJobPosting(
      page.finalUrl,
      deps({
        extractMetadata: () => ({ ...completeMetadata, strategy: "og" }),
      }),
    );

    expect(outcome).toMatchObject({ kind: "filled", method: "og" });
  });

  it("부족한 필드가 있으면 2단계로 내려가 빈 칸만 채운다", async () => {
    // known 인자를 확인하므로 시그니처를 명시한 mock을 쓴다.
    const extractWithClaude = vi.fn<ParseDeps["extractWithClaude"]>(
      async () => ({
        // 1단계가 이미 얻은 제목을 LLM이 다르게 말해도 1단계 값을 유지한다.
        title: "엉뚱한 제목",
        company: "가나다컴퍼니",
        deadline: "2026-10-15",
        requiredSkills: ["React", "Next.js"],
      }),
    );

    const outcome = await parseJobPosting(
      page.finalUrl,
      deps({
        extractMetadata: () => ({
          ...completeMetadata,
          company: null,
          deadline: null,
          requiredSkills: [],
          strategy: "og",
        }),
        extractWithClaude,
      }),
    );

    expect(extractWithClaude).toHaveBeenCalledOnce();
    expect(extractWithClaude.mock.calls[0]?.[0].known).toMatchObject({
      title: "프론트엔드 개발자",
      company: null,
    });
    // 1단계가 og였어도 2단계를 거쳤으면 llm으로 기록한다.
    expect(outcome).toMatchObject({ kind: "filled", method: "llm" });
    expect(outcome.result).toMatchObject({
      title: "프론트엔드 개발자",
      company: "가나다컴퍼니",
      deadline: "2026-10-15",
      requiredSkills: ["React", "Next.js"],
      strategy: "llm",
      missing: [],
    });
  });

  it("LLM이 날짜 아닌 마감일을 주면 버린다", async () => {
    const result = await parseResult({
      extractMetadata: () => ({ ...completeMetadata, deadline: null }),
      extractWithClaude: async () => ({
        title: null,
        company: null,
        deadline: "상시채용",
        requiredSkills: [],
      }),
    });

    expect(result.deadline).toBeNull();
    expect(result.missing).toContain("deadline");
  });

  it("페이지를 못 가져오면 3단계(수동 입력)로 내려간다", async () => {
    const extractWithClaude = vi.fn(async () => null);
    const outcome = await parseJobPosting(
      page.finalUrl,
      deps({
        fetchPage: async () => {
          throw new PageFetchError("status", "페이지를 가져오지 못했습니다.");
        },
        extractWithClaude,
      }),
    );

    expect(extractWithClaude).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ kind: "failed", reason: "fetch_failed" });
    expect(outcome.result).toMatchObject({
      strategy: "manual",
      missing: ["title", "company", "deadline", "requiredSkills"],
    });
    expect(outcome.result.warnings).toContain("페이지를 가져오지 못했습니다.");
  });

  it("API 키가 없으면 2단계를 건너뛰고 안내를 남긴다", async () => {
    const extractWithClaude = vi.fn(async () => null);
    const outcome = await parseJobPosting(
      page.finalUrl,
      deps({
        extractMetadata: () => ({ ...completeMetadata, requiredSkills: [] }),
        extractWithClaude,
        isClaudeConfigured: () => false,
      }),
    );

    expect(extractWithClaude).not.toHaveBeenCalled();
    // 1단계에서 얻은 값은 그대로 살린다. 일부라도 채웠으면 실패가 아니다.
    expect(outcome).toMatchObject({ kind: "filled", method: "jsonld" });
    expect(outcome.result.title).toBe("프론트엔드 개발자");
    expect(outcome.result.missing).toEqual(["requiredSkills"]);
    expect(outcome.result.warnings.join()).toContain("ANTHROPIC_API_KEY");
  });

  it("2단계가 실패해도 1단계 결과는 유지한다", async () => {
    const outcome = await parseJobPosting(
      page.finalUrl,
      deps({
        extractMetadata: () => ({
          ...completeMetadata,
          requiredSkills: [],
          strategy: "og",
        }),
        extractWithClaude: async () => null,
      }),
    );

    // 2단계가 실패했어도 1단계가 건진 게 있으니 og 성공으로 센다.
    expect(outcome).toMatchObject({ kind: "filled", method: "og" });
    expect(outcome.result).toMatchObject({
      title: "프론트엔드 개발자",
      company: "가나다컴퍼니",
      strategy: "og",
      missing: ["requiredSkills"],
    });
    expect(outcome.result.warnings.join()).toContain("직접 입력");
  });

  it("본문이 잘렸으면 사용자에게 알린다", async () => {
    const result = await parseResult({
      fetchPage: async () => ({ ...page, truncated: true }),
    });

    expect(result.warnings.join()).toContain("앞부분만");
  });

  it("파싱이 다 실패해도 본문은 저장해 둔다", async () => {
    const outcome = await parseJobPosting(
      page.finalUrl,
      deps({
        extractMetadata: () => emptyMetadata,
        extractWithClaude: async () => null,
      }),
    );

    expect(outcome.result.strategy).toBe("manual");
    expect(outcome.result.rawContent).toBe("공고 본문 원문");
  });

  describe("실패 사유", () => {
    it("Claude 호출이 실패하면 llm_failed", async () => {
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          extractMetadata: () => emptyMetadata,
          extractWithClaude: async () => null,
        }),
      );

      expect(outcome).toMatchObject({ kind: "failed", reason: "llm_failed" });
    });

    it("API 키가 없어 2단계를 못 쓰면 llm_not_configured", async () => {
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          extractMetadata: () => emptyMetadata,
          isClaudeConfigured: () => false,
        }),
      );

      expect(outcome).toMatchObject({
        kind: "failed",
        reason: "llm_not_configured",
      });
    });

    it("Claude가 응답했는데 빈손이면 llm_empty", async () => {
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          extractMetadata: () => emptyMetadata,
          extractWithClaude: async () => ({
            title: null,
            company: null,
            deadline: null,
            requiredSkills: [],
          }),
        }),
      );

      expect(outcome).toMatchObject({ kind: "failed", reason: "llm_empty" });
    });
  });

  describe("단계 라벨", () => {
    /** 1단계가 제목만 건진 상태. OG 경로가 실제로 돌려주는 모양이다. */
    const ogTitleOnly = {
      ...completeMetadata,
      company: null,
      deadline: null,
      requiredSkills: [],
      strategy: "og" as const,
    };

    it("LLM이 응답해도 채운 게 없으면 1단계 라벨을 유지한다", async () => {
      // 예전에는 응답만 오면 llm으로 승격돼서, 1단계가 다 해낸 공고까지
      // llm으로 찍히고 'og'는 Claude 장애일 때만 나타났다.
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          extractMetadata: () => ogTitleOnly,
          extractWithClaude: async () => ({
            title: null,
            company: null,
            deadline: null,
            requiredSkills: [],
          }),
        }),
      );

      expect(outcome).toMatchObject({ kind: "filled", method: "og" });
      expect(outcome.diagnostics.llmFilled).toEqual([]);
    });

    it("LLM이 한 필드라도 채우면 llm으로 올린다", async () => {
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          extractMetadata: () => ogTitleOnly,
          extractWithClaude: async () => ({
            title: null,
            company: "가나다컴퍼니",
            deadline: null,
            requiredSkills: [],
          }),
        }),
      );

      expect(outcome).toMatchObject({ kind: "filled", method: "llm" });
      expect(outcome.diagnostics.llmFilled).toEqual(["company"]);
    });
  });

  describe("진단 기록", () => {
    it("1단계 결과는 llm으로 덮여도 보존한다", async () => {
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          extractMetadata: () => ({
            ...completeMetadata,
            deadline: null,
            requiredSkills: [],
          }),
          extractWithClaude: async () => ({
            title: null,
            company: null,
            deadline: "2026-10-15",
            requiredSkills: ["React"],
          }),
        }),
      );

      expect(outcome).toMatchObject({ kind: "filled", method: "llm" });
      expect(outcome.diagnostics).toEqual({
        // method는 llm으로 바뀌었지만 1단계가 jsonld였다는 사실은 남는다.
        metadataMethod: "jsonld",
        missingAfterMetadata: ["deadline", "requiredSkills"],
        llmFilled: ["deadline", "requiredSkills"],
      });
    });

    it("1단계로 충분하면 2단계를 부른 이유가 비어 있다", async () => {
      const outcome = await parseJobPosting(page.finalUrl, deps());

      expect(outcome.diagnostics).toEqual({
        metadataMethod: "jsonld",
        missingAfterMetadata: [],
        llmFilled: [],
      });
    });

    it("페이지를 못 가져오면 1단계 결과가 없다", async () => {
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          fetchPage: async () => {
            throw new PageFetchError("status", "차단되었습니다.");
          },
        }),
      );

      expect(outcome.diagnostics).toEqual({
        metadataMethod: null,
        missingAfterMetadata: [
          "title",
          "company",
          "deadline",
          "requiredSkills",
        ],
        llmFilled: [],
      });
    });
  });

  describe("소요 시간", () => {
    it("성공 경로의 소요 시간을 잰다", async () => {
      const outcome = await parseJobPosting(page.finalUrl, deps());

      expect(outcome.durationMs).toBe(PARSE_MS);
    });

    it("실패 경로에서도 잰다", async () => {
      // 자동화가 몇 초를 쓰고 결국 실패했는지가 이 측정의 핵심이라,
      // 실패했다고 시간을 버리면 안 된다.
      const outcome = await parseJobPosting(
        page.finalUrl,
        deps({
          fetchPage: async () => {
            throw new PageFetchError("status", "차단되었습니다.");
          },
        }),
      );

      expect(outcome).toMatchObject({ kind: "failed" });
      expect(outcome.durationMs).toBe(PARSE_MS);
    });
  });
});
