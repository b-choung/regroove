import { describe, expect, it } from "vitest";
import { normalizeJobUrl } from "./url";

describe("normalizeJobUrl", () => {
  // 리멤버 공유 URL에 붙어 오는 추적 파라미터. 그대로 저장하면 같은 공고가
  // 서로 다른 URL이 되어 (user_id, url) 유니크 인덱스가 중복을 못 막는다.
  it("리멤버 공유 URL의 추적 파라미터를 뗀다", () => {
    expect(
      normalizeJobUrl(
        "https://career.rememberapp.co.kr/job/posting/353166?postQuerySessionId=3e40e7d9-45bf-4dc7-beb2-9deea095f1c9&utm_source=share",
      ),
    ).toBe("https://career.rememberapp.co.kr/job/posting/353166");
  });

  it("같은 공고의 여러 공유 URL이 한 값으로 모인다", () => {
    const canonical = "https://career.rememberapp.co.kr/job/posting/353166";
    expect(normalizeJobUrl(`${canonical}?a=1`)).toBe(canonical);
    expect(normalizeJobUrl(`${canonical}/`)).toBe(canonical);
    expect(normalizeJobUrl(`${canonical}#section`)).toBe(canonical);
    expect(normalizeJobUrl(canonical)).toBe(canonical);
  });

  // 사람인은 쿼리에 공고 번호가 들어간다. 여기서 쿼리를 떼면 URL이 공고를
  // 아예 가리키지 못하게 되므로, 정규화는 사이트를 가려서 적용한다.
  it("쿼리에 공고 번호가 있는 사이트는 손대지 않는다", () => {
    const saramin =
      "https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=12345";
    expect(normalizeJobUrl(saramin)).toBe(saramin);
  });

  it("원티드와 모르는 사이트는 그대로 둔다", () => {
    expect(normalizeJobUrl("https://www.wanted.co.kr/wd/391206")).toBe(
      "https://www.wanted.co.kr/wd/391206",
    );
    expect(normalizeJobUrl("https://careers.toss.im/job?id=1")).toBe(
      "https://careers.toss.im/job?id=1",
    );
  });

  it("URL이 아니면 그대로 돌려준다", () => {
    expect(normalizeJobUrl("not-a-url")).toBe("not-a-url");
    expect(normalizeJobUrl("")).toBe("");
  });

  it("유사 도메인은 정규화 대상이 아니다", () => {
    const fake = "https://rememberapp.co.kr.evil.com/job/posting/1?x=1";
    expect(normalizeJobUrl(fake)).toBe(fake);
  });
});
