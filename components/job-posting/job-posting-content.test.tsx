import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JobPostingContent } from "./job-posting-content";

/**
 * 공고 본문 표시.
 *
 * 핵심은 두 가지다. 섹션·목록 구조가 살아 있는가, 그리고 본문을 절대 HTML로
 * 해석하지 않는가. 본문은 외부 사이트에서 긁어왔거나 사용자가 붙여넣은
 * 문자열이라 후자가 깨지면 그대로 스크립트 삽입 경로가 된다.
 */

const sectioned = [
  "## 자격요건",
  "[필수 역량]",
  "• 가상 경력 3년 이상",
  "• TypeScript 사용 경험",
  "",
  "## 우대사항",
  "• 가상 우대사항",
].join("\n");

describe("JobPostingContent", () => {
  it("섹션 제목과 목록을 구조대로 보여준다", () => {
    render(<JobPostingContent rawContent={sectioned} url={null} />);

    expect(screen.getByText("자격요건")).toBeInTheDocument();
    expect(screen.getByText("우대사항")).toBeInTheDocument();

    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "가상 경력 3년 이상",
      "TypeScript 사용 경험",
      "가상 우대사항",
    ]);
  });

  it("줄머리 기호는 목록이 대신하므로 글자로 남기지 않는다", () => {
    render(<JobPostingContent rawContent={sectioned} url={null} />);

    const list = screen.getAllByRole("list")[0];
    expect(within(list).getByText("가상 경력 3년 이상")).toBeInTheDocument();
    expect(list.textContent).not.toContain("•");
  });

  it("목록이 아닌 줄은 문단으로 남긴다", () => {
    render(<JobPostingContent rawContent={sectioned} url={null} />);

    expect(screen.getByText("[필수 역량]")).toBeInTheDocument();
  });

  it("섹션이 없는 본문도 줄바꿈을 살려 그대로 보여준다", () => {
    // 붙여넣기로 등록했거나, 사이트 파서가 생기기 전에 저장된 공고.
    const plain = "첫째 줄\n둘째 줄\n\n  들여쓴 줄";

    const { container } = render(
      <JobPostingContent rawContent={plain} url={null} />,
    );

    expect(screen.getByText(/첫째 줄/)).toBeInTheDocument();
    // 들여쓰기까지 보존돼야 원문의 계층이 남는다.
    expect(container.textContent).toContain("  들여쓴 줄");
    // 공백을 압축하는 pre-line이 아니라 pre-wrap이어야 한다.
    expect(container.querySelector(".whitespace-pre-wrap")).not.toBeNull();
  });

  it("본문이 없으면 아무것도 그리지 않는다", () => {
    const { container } = render(
      <JobPostingContent rawContent={null} url={null} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("원문 링크를 유지한다", () => {
    render(
      <JobPostingContent
        rawContent={sectioned}
        url="https://www.wanted.co.kr/wd/12345"
      />,
    );

    const link = screen.getByRole("link", { name: /원문 보기/ });
    expect(link).toHaveAttribute("href", "https://www.wanted.co.kr/wd/12345");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("긴 섹션은 접어 두고 짧은 섹션은 펼쳐 둔다", () => {
    const long = ["## 회사 소개", "가".repeat(700)].join("\n");
    render(
      <JobPostingContent rawContent={`${sectioned}\n\n${long}`} url={null} />,
    );

    // 짧은 자격요건은 details 없이 바로 보인다.
    expect(screen.getByText("자격요건")).toBeInTheDocument();
    expect(screen.getByText(/회사 소개 펼치기/)).toBeInTheDocument();
  });

  it("자격요건·우대사항·주요업무는 길어도 접지 않는다", () => {
    const text = [
      "## 자격요건",
      "가".repeat(700),
      "",
      "## 우대사항",
      "나".repeat(700),
      "",
      "## 주요업무",
      "다".repeat(700),
    ].join("\n");

    const { container } = render(
      <JobPostingContent rawContent={text} url={null} />,
    );

    // 지원할지 정하는 섹션이라 한 번 더 누르게 하지 않는다.
    expect(container.querySelector("details")).toBeNull();
    expect(screen.getByText("자격요건")).toBeInTheDocument();
    expect(screen.getByText("우대사항")).toBeInTheDocument();
    expect(screen.getByText("주요업무")).toBeInTheDocument();
  });

  it("비슷한 표현의 제목도 펼쳐 둔다", () => {
    const text = [
      "## 지원자격",
      "가".repeat(700),
      "",
      "## 담당업무",
      "나".repeat(700),
      "",
      "## 필수 역량",
      "다".repeat(700),
    ].join("\n");

    const { container } = render(
      <JobPostingContent rawContent={text} url={null} />,
    );

    expect(container.querySelector("details")).toBeNull();
  });

  it("제목이 없는 긴 본문은 길이 기준으로 접는다", () => {
    // 붙여넣기로 등록한 본문에는 섹션 제목이 없다.
    const { container } = render(
      <JobPostingContent rawContent={"가".repeat(700)} url={null} />,
    );

    expect(container.querySelector("details")).not.toBeNull();
    expect(screen.getByText(/본문 펼치기/)).toBeInTheDocument();
  });
});

describe("JobPostingContent - HTML로 해석하지 않는다", () => {
  const hostile = [
    "## 자격요건",
    "• <script>alert(1)</script>",
    "• <img src=x onerror=alert(1)>",
    "",
    "<b>굵게</b> 되면 안 된다",
    '<div onclick="alert(1)">클릭</div>',
  ].join("\n");

  it("태그 문자열이 글자 그대로 보인다", () => {
    render(<JobPostingContent rawContent={hostile} url={null} />);

    expect(screen.getByText("<script>alert(1)</script>")).toBeInTheDocument();
    expect(
      screen.getByText("<img src=x onerror=alert(1)>"),
    ).toBeInTheDocument();
    expect(screen.getByText(/<b>굵게<\/b>/)).toBeInTheDocument();
  });

  it("태그로 해석된 요소가 DOM에 생기지 않는다", () => {
    const { container } = render(
      <JobPostingContent rawContent={hostile} url={null} />,
    );

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    // onclick 같은 속성도 문자열로만 남아야 한다.
    expect(container.querySelector("[onclick]")).toBeNull();
  });
});
