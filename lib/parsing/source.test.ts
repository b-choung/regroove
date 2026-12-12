import { describe, expect, it } from "vitest";
import { detectSource, isUnsupportedSite } from "./source";

/** 출처는 인식하지만 자동 파싱은 하지 않는 사이트. */
const PASTE_ONLY = [
  ["saramin", "https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1"],
  ["jobplanet", "https://www.jobplanet.co.kr/job/search"],
  ["groupby", "https://groupby.kr/positions/14232"],
] as const;

describe("detectSource", () => {
  it("자동 파싱하는 사이트를 판별한다", () => {
    expect(detectSource("https://www.wanted.co.kr/wd/12345")).toBe("wanted");
    expect(
      detectSource("https://career.rememberapp.co.kr/job/posting/353166"),
    ).toBe("remember");
  });

  // 출처는 "공고를 본 사이트"다. 자동 파싱을 못 한다고 manual로 뭉개면 카드에서도
  // 통계에서도 어느 사이트에서 본 공고인지 알 수 없다.
  it("자동 파싱하지 않는 사이트도 출처로는 판별한다", () => {
    for (const [source, url] of PASTE_ONLY) {
      expect(detectSource(url)).toBe(source);
    }
  });

  it("모르는 사이트와 잘못된 URL은 manual로 둔다", () => {
    expect(detectSource("https://careers.toss.im/job")).toBe("manual");
    expect(detectSource("not-a-url")).toBe("manual");
  });

  // wanted.co.kr.evil.com이 wanted로 잡히면 출처 라벨이 거짓이 된다.
  it("호스트 뒤에 붙은 유사 도메인은 속지 않는다", () => {
    expect(detectSource("https://www.wanted.co.kr.evil.com/x")).toBe("manual");
    expect(detectSource("https://rememberapp.co.kr.evil.com/x")).toBe("manual");
    expect(detectSource("https://groupby.kr.evil.com/x")).toBe("manual");
  });
});

describe("isUnsupportedSite", () => {
  it("자동 파싱을 하지 않기로 한 사이트를 가려낸다", () => {
    for (const [, url] of PASTE_ONLY) {
      expect(isUnsupportedSite(url)).toBe(true);
    }
  });

  // 이 테스트가 핵심이다. 출처 판별과 자동 파싱 차단은 서로 다른 목록이어야 한다.
  // detectSource가 제 이름을 돌려준다고 해서 fetch 대상이 되면, 그룹바이 URL이
  // 다시 외부 요청으로 새어 나간다.
  it("출처로 인식되는 것과 자동 파싱 대상인 것은 별개다", () => {
    for (const [source, url] of PASTE_ONLY) {
      expect(detectSource(url)).toBe(source);
      expect(isUnsupportedSite(url)).toBe(true);
    }
  });

  // "지원하지 않는 사이트"와 "모르는 사이트"는 다르다. 모르는 사이트는
  // JSON-LD나 OG가 있을 수 있어 한 번 시도한다.
  it("자동 파싱하는 사이트와 모르는 사이트는 false다", () => {
    expect(isUnsupportedSite("https://www.wanted.co.kr/wd/12345")).toBe(false);
    expect(
      isUnsupportedSite("https://career.rememberapp.co.kr/job/posting/1"),
    ).toBe(false);
    expect(isUnsupportedSite("https://careers.toss.im/job")).toBe(false);
    expect(isUnsupportedSite("not-a-url")).toBe(false);
  });

  it("유사 도메인은 속지 않는다", () => {
    expect(isUnsupportedSite("https://www.saramin.co.kr.evil.com/x")).toBe(
      false,
    );
    expect(isUnsupportedSite("https://groupby.kr.evil.com/x")).toBe(false);
  });
});
