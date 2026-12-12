import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUiStore } from "@/stores/ui-store";
import { RAW_CONTENT_MAX } from "@/types/job-posting";
import type { ParsedJobPosting } from "@/types/parsing";
import { CreateJobPostingDialog } from "./create-job-posting-dialog";

const parsed: ParsedJobPosting = {
  url: "https://www.wanted.co.kr/wd/12345",
  source: "wanted",
  title: "프론트엔드 개발자",
  company: "가나다컴퍼니",
  deadline: null,
  isRolling: true,
  requiredSkills: ["TypeScript", "React"],
  rawContent: "공고 본문",
  strategy: "llm",
  missing: ["deadline"],
  warnings: ["공고 원문이 길어 앞부분만 저장합니다."],
};

function renderDialog() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <CreateJobPostingDialog />
    </QueryClientProvider>,
  );

  return userEvent.setup();
}

beforeEach(() => {
  useUiStore.setState({
    isCreateDialogOpen: true,
    selectedJobPostingId: null,
    draggingJobPostingId: null,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ parsed })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  useUiStore.setState({ isCreateDialogOpen: false });
});

describe("CreateJobPostingDialog", () => {
  it("URL을 불러오면 파싱 결과로 폼을 채운다", async () => {
    const user = renderDialog();

    await user.type(
      screen.getByLabelText("공고 URL로 불러오기"),
      "https://www.wanted.co.kr/wd/12345",
    );
    await user.click(screen.getByRole("button", { name: /불러오기/ }));

    await waitFor(() =>
      expect(screen.getByLabelText("회사명")).toHaveValue("가나다컴퍼니"),
    );
    expect(screen.getByLabelText(/공고 제목/)).toHaveValue("프론트엔드 개발자");
    expect(screen.getByLabelText(/기술스택/)).toHaveValue("TypeScript, React");
    // "공고 원문 / 메모"(폼)와 "공고 원문 URL"(붙여넣기)이 둘 다 있어 좁혀 찾는다.
    expect(screen.getByLabelText(/공고 원문 \/ 메모/)).toHaveValue("공고 본문");
  });

  // 자동 입력이 조용히 틀리는 게 가장 위험하다. 어디까지 채웠고 무엇을 확인해야
  // 하는지 화면에 남아야 한다.
  it("추출 단계와 남은 입력·경고를 그대로 보여준다", async () => {
    const user = renderDialog();

    await user.type(
      screen.getByLabelText("공고 URL로 불러오기"),
      "https://www.wanted.co.kr/wd/12345",
    );
    await user.click(screen.getByRole("button", { name: /불러오기/ }));

    expect(await screen.findByText("AI가 본문에서 추출")).toBeInTheDocument();
    expect(screen.getByText(/직접 입력해주세요: 마감일/)).toBeInTheDocument();
    expect(
      screen.getByText("공고 원문이 길어 앞부분만 저장합니다."),
    ).toBeInTheDocument();
  });

  it("파싱이 채우지 못한 값은 사용자가 입력한 내용을 지우지 않는다", async () => {
    const user = renderDialog();

    // 마감일을 먼저 손으로 넣고 나서 URL을 불러온다.
    await user.type(screen.getByLabelText(/마감일/), "2026-09-30");
    await user.type(
      screen.getByLabelText("공고 URL로 불러오기"),
      "https://www.wanted.co.kr/wd/12345",
    );
    await user.click(screen.getByRole("button", { name: /불러오기/ }));

    await waitFor(() =>
      expect(screen.getByLabelText("회사명")).toHaveValue("가나다컴퍼니"),
    );
    expect(screen.getByLabelText(/마감일/)).toHaveValue("2026-09-30");
  });
});

describe("CreateJobPostingDialog - 붙여넣기 등록", () => {
  const pasted: ParsedJobPosting = {
    url: null,
    source: "manual",
    title: "백엔드 개발자",
    company: "가상컴퍼니",
    deadline: null,
    isRolling: false,
    requiredSkills: ["Go"],
    rawContent: "붙여넣은 공고 본문",
    strategy: "paste",
    missing: ["deadline"],
    warnings: [],
  };

  it("붙여넣은 내용에서 추출한 값으로 폼을 채운다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ parsed: pasted })),
    );
    const user = renderDialog();

    await user.type(screen.getByLabelText("공고 내용"), "공고 본문입니다");
    await user.click(screen.getByRole("button", { name: /내용에서 채우기/ }));

    await waitFor(() =>
      expect(screen.getByLabelText("회사명")).toHaveValue("가상컴퍼니"),
    );
    expect(await screen.findByText("붙여넣은 공고 내용")).toBeInTheDocument();
  });

  it("URL 없이 붙여넣어도 사용자가 적어 둔 URL을 지우지 않는다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ parsed: pasted })),
    );
    const user = renderDialog();

    await user.type(
      screen.getByLabelText(/^공고 URL\(/),
      "https://example.com/jobs/1",
    );
    await user.type(screen.getByLabelText("공고 내용"), "공고 본문입니다");
    await user.click(screen.getByRole("button", { name: /내용에서 채우기/ }));

    await waitFor(() =>
      expect(screen.getByLabelText("회사명")).toHaveValue("가상컴퍼니"),
    );
    expect(screen.getByLabelText(/^공고 URL\(/)).toHaveValue(
      "https://example.com/jobs/1",
    );
  });

  it("내용이 비어 있으면 서버로 보내지 않는다", async () => {
    const fetchMock = vi.fn(async () => Response.json({ parsed: pasted }));
    vi.stubGlobal("fetch", fetchMock);
    const user = renderDialog();

    await user.click(screen.getByRole("button", { name: /내용에서 채우기/ }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText("공고 내용을 붙여넣어 주세요."),
    ).toBeInTheDocument();
  });

  it("길이 상한을 넘으면 자르지 않고 알린다", async () => {
    const fetchMock = vi.fn(async () => Response.json({ parsed: pasted }));
    vi.stubGlobal("fetch", fetchMock);
    renderDialog();

    const textarea = screen.getByLabelText("공고 내용");
    // user.type으로 2만 자를 치면 테스트가 끝나지 않는다.
    fireEvent.change(textarea, {
      target: { value: "가".repeat(RAW_CONTENT_MAX + 1) },
    });
    fireEvent.submit(textarea.closest("form")!);

    // 조용히 잘라 보내면 공고 본문이 사라진 줄도 모른다.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await screen.findByText(/너무 깁니다/)).toBeInTheDocument();
    expect(textarea).toHaveValue("가".repeat(RAW_CONTENT_MAX + 1));
  });

  it("지원하지 않는 사이트면 붙여넣기 입력을 열고 URL을 채워 준다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: "unsupported_site",
              message:
                "이 사이트의 공고는 자동으로 가져올 수 없어요. 공고 내용을 붙여넣어 주세요.",
            },
          },
          { status: 422 },
        ),
      ),
    );
    const user = renderDialog();

    const saramin =
      "https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1";
    await user.type(screen.getByLabelText("공고 URL로 불러오기"), saramin);
    await user.click(screen.getByRole("button", { name: /불러오기/ }));

    // 막혔다고만 알리고 끝내면 사용자는 등록할 길을 못 찾는다.
    await waitFor(() =>
      expect(screen.getByLabelText(/^공고 원문 URL/)).toHaveValue(saramin),
    );
    expect(
      screen.getByLabelText("공고 내용").closest("details"),
    ).toHaveAttribute("open");
  });
});
