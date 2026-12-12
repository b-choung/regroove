import * as cheerio from "cheerio";
import { describe, expect, it } from "vitest";
import {
  brokenJsonPage,
  rememberDatedPage,
  rememberRollingPage,
  renamedStructurePage,
  wantedDatedPage,
  wantedRollingPage,
} from "./__fixtures__/site-pages";
import { extractSiteMetadata } from "./site";

/**
 * 사이트 전용 파서(1단계 맨 앞) 테스트.
 *
 * fixture의 내용은 전부 가상이고, 파서가 기대는 구조(키 경로·줄바꿈·줄머리
 * 기호)만 실제 페이지와 같다. __fixtures__/site-pages.ts 주석 참고.
 */

const parse = (html: string, source: "wanted" | "remember" | "manual") =>
  extractSiteMetadata(cheerio.load(html), source);

describe("extractSiteMetadata - 원티드", () => {
  it("제목·회사명을 __NEXT_DATA__에서 읽는다", () => {
    const result = parse(wantedRollingPage, "wanted");

    expect(result?.title).toBe("프론트엔드 개발자");
    expect(result?.company).toBe("주식회사 가상컴퍼니");
  });

  it("마감일이 없고 모집 중이면 상시채용으로 본다", () => {
    const result = parse(wantedRollingPage, "wanted");

    expect(result?.deadline).toBeNull();
    expect(result?.isRolling).toBe(true);
  });

  it("마감일이 있으면 상시채용이 아니다", () => {
    const result = parse(wantedDatedPage, "wanted");

    expect(result?.deadline).toBe("2027-03-31T23:59:59+09:00");
    expect(result?.isRolling).toBe(false);
  });

  it("사이트가 보여주는 순서를 그대로 쓴다", () => {
    const result = parse(wantedRollingPage, "wanted");

    // 저장해 둔 실제 페이지의 DOM 순서와 같다.
    expect(result?.sections.map((section) => section.heading)).toEqual([
      "회사 소개",
      "주요업무",
      "자격요건",
      "우대사항",
      "혜택 및 복지",
      "채용 절차",
    ]);
  });

  it("줄바꿈·들여쓰기·줄머리 기호를 그대로 보존한다", () => {
    const result = parse(wantedRollingPage, "wanted");
    const intro = result?.sections.find(
      (section) => section.heading === "회사 소개",
    );

    // 공백을 압축하면 목록이 한 줄로 뭉개져 화면에서 복원할 수 없다.
    expect(intro?.body).toContain("\n • 가상 지표");
    expect(intro?.body).toContain("\n    들여쓴 둘째 줄");
  });

  it("빈 섹션은 넣지 않는다", () => {
    const result = parse(wantedDatedPage, "wanted");

    expect(result?.sections).toHaveLength(1);
    expect(result?.sections[0].heading).toBe("자격요건");
  });

  it("기술스택은 비워 둔다 (직무 분류를 스킬로 쓰지 않는다)", () => {
    // category_tag에 "프론트엔드 개발자"가 있지만 그건 직무지 기술스택이 아니다.
    expect(parse(wantedRollingPage, "wanted")?.requiredSkills).toEqual([]);
  });
});

describe("extractSiteMetadata - 리멤버", () => {
  it("공고로 보이는 쿼리를 찾아 읽는다 (queries[0]을 가정하지 않는다)", () => {
    const result = parse(rememberRollingPage, "remember");

    expect(result?.title).toBe("플랫폼 엔지니어 (가상)");
    expect(result?.company).toBe("(주)가상컴퍼니");
  });

  it("explicitDue가 false면 상시채용으로 본다", () => {
    const result = parse(rememberRollingPage, "remember");

    expect(result?.deadline).toBeNull();
    expect(result?.isRolling).toBe(true);
  });

  it("endsAt에서 하루 앞선 날짜를 마감일로 쓴다", () => {
    const result = parse(rememberDatedPage, "remember");

    // endsAt은 2027-01-01T00:00+09:00 = "2026-12-31까지 받는다"는 뜻이다.
    // 그대로 넣으면 하루 늦은 마감일로 보인다.
    expect(result?.deadline).toBe("2026-12-31");
    expect(result?.isRolling).toBe(false);
  });

  it("정각이 아닌 마감 시각은 날짜를 옮기지 않는다", () => {
    // 1초를 빼는 규칙이 00:00:00일 때만 날짜를 바꾸는지 확인한다.
    // 18:00 마감이면 그날까지 받는 것이므로 같은 날이 나와야 한다.
    const page = rememberDatedPage.replace(
      "2027-01-01T00:00:00.000+09:00",
      "2026-12-31T18:00:00.000+09:00",
    );

    expect(parse(page, "remember")?.deadline).toBe("2026-12-31");
  });

  it("endsAt이 날짜 형식이 아니면 마감일을 비운다", () => {
    const page = rememberDatedPage.replace(
      "2027-01-01T00:00:00.000+09:00",
      "상시채용",
    );

    expect(parse(page, "remember")?.deadline).toBeNull();
  });

  it("기술스택을 필드에서 바로 읽는다", () => {
    const result = parse(rememberRollingPage, "remember");

    expect(result?.requiredSkills).toEqual(["typescript", "go", "kubernetes"]);
  });

  it("사이트가 보여주는 순서를 그대로 쓴다", () => {
    const result = parse(rememberRollingPage, "remember");

    // 저장해 둔 실제 페이지의 목차·본문 순서와 같다.
    expect(result?.sections.map((section) => section.heading)).toEqual([
      "회사 소개",
      "주요업무",
      "자격요건",
      "우대사항",
      "채용 절차",
      "추가 정보",
    ]);
  });

  it("본문 안의 빈 줄을 보존한다", () => {
    const result = parse(rememberRollingPage, "remember");
    const tasks = result?.sections.find(
      (section) => section.heading === "주요업무",
    );

    expect(tasks?.body).toContain("\n\n• ");
  });
});

describe("extractSiteMetadata - 떨어뜨릴 때", () => {
  it("지원하는 사이트가 아니면 시도하지 않는다", () => {
    expect(parse(wantedRollingPage, "manual")).toBeNull();
  });

  it("__NEXT_DATA__가 없으면 null을 돌려준다", () => {
    expect(parse("<html><body>공고</body></html>", "wanted")).toBeNull();
  });

  it("JSON이 깨져 있으면 null을 돌려준다", () => {
    // 여기서 던지면 등록 자체가 막힌다. 조용히 JSON-LD로 내려가야 한다.
    expect(parse(brokenJsonPage, "wanted")).toBeNull();
  });

  it("키 경로가 바뀌면 null을 돌려준다", () => {
    expect(parse(renamedStructurePage, "wanted")).toBeNull();
    expect(parse(renamedStructurePage, "remember")).toBeNull();
  });
});
