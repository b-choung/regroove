import { describe, expect, it } from "vitest";
import { parseSections, sectionsToText, toBlocks } from "./sections";

describe("sectionsToText / parseSections", () => {
  const sections = [
    {
      heading: "자격요건",
      body: "• 가상 경력 3년 이상\n• TypeScript 사용 경험",
    },
    { heading: "회사 소개", body: "[개요]\n가상의 소개 문장입니다." },
  ];

  it("저장했다가 다시 읽어도 섹션이 그대로다", () => {
    // 저장 형식(raw_content)과 표시가 어긋나면 본문이 통째로 뭉개진다.
    expect(parseSections(sectionsToText(sections))).toEqual(sections);
  });

  it("섹션 제목이 없는 본문은 제목 없는 섹션 하나로 읽는다", () => {
    // 붙여넣기로 등록했거나 사이트 파서가 생기기 전에 저장된 행.
    expect(parseSections("공고 본문\n둘째 줄")).toEqual([
      { heading: "", body: "공고 본문\n둘째 줄" },
    ]);
  });

  it("빈 본문은 섹션을 만들지 않는다", () => {
    expect(parseSections("")).toEqual([]);
    expect(parseSections("\n\n")).toEqual([]);
  });

  it("앞뒤 빈 줄만 떼고 들여쓰기는 남긴다", () => {
    const [section] = parseSections("## 소개\n\n  들여쓴 줄\n\n");

    expect(section.body).toBe("  들여쓴 줄");
  });
});

describe("toBlocks", () => {
  it("이어지는 줄머리 줄을 목록 하나로 묶는다", () => {
    expect(toBlocks("• 첫째\n• 둘째")).toEqual([
      { kind: "list", items: ["첫째", "둘째"] },
    ]);
  });

  it("•, -, · 를 모두 줄머리로 본다", () => {
    expect(toBlocks("• 하나\n- 둘\n· 셋")).toEqual([
      { kind: "list", items: ["하나", "둘", "셋"] },
    ]);
  });

  it("목록과 문단을 나온 순서대로 돌려준다", () => {
    expect(toBlocks("[필수 역량]\n• 하나\n\n맺음말")).toEqual([
      { kind: "text", text: "[필수 역량]" },
      { kind: "list", items: ["하나"] },
      { kind: "text", text: "맺음말" },
    ]);
  });

  it("문단 안의 줄바꿈과 들여쓰기를 보존한다", () => {
    expect(toBlocks("첫째 줄\n    들여쓴 둘째 줄")).toEqual([
      { kind: "text", text: "첫째 줄\n    들여쓴 둘째 줄" },
    ]);
  });

  it("기호만 있고 내용이 없는 줄은 줄머리로 보지 않는다", () => {
    // "-"로 시작하는 날짜("- 2026-01-01")와 구분선("---")을 가르는 선.
    expect(toBlocks("---")).toEqual([{ kind: "text", text: "---" }]);
  });
});
