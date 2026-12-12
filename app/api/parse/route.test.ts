import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 자동 파싱하지 않는 사이트는 외부 요청 자체가 나가지 않아야 한다.
 *
 * detectSource가 그룹바이를 'groupby'로 인식하게 되면서, 출처 판별만 보고
 * "아는 사이트니까 파싱해도 되겠지"로 오해할 여지가 생겼다. 차단은 오직
 * isUnsupportedSite가 한다는 것을 라우트 수준에서 고정해 둔다.
 */

const fetchPage = vi.hoisted(() => vi.fn());

vi.mock("@/lib/parsing/fetch-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/parsing/fetch-page")>()),
  fetchPage,
}));

vi.mock("@/lib/supabase/server", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
  createClient: vi.fn(async () => ({})),
}));

const { POST } = await import("./route");

function post(url: string) {
  return POST(
    new NextRequest("http://localhost/api/parse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    }),
  );
}

describe("POST /api/parse — 자동 파싱 제외 사이트", () => {
  beforeEach(() => {
    fetchPage.mockReset();
  });

  it.each([
    ["그룹바이", "https://groupby.kr/positions/14232"],
    ["사람인", "https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1"],
    ["잡플래닛", "https://www.jobplanet.co.kr/job/search"],
  ])("%s 공고는 페이지를 가져오지 않고 422로 안내한다", async (_name, url) => {
    const response = await post(url);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "unsupported_site" },
    });
    expect(fetchPage).not.toHaveBeenCalled();
  });
});
