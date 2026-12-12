import { describe, expect, it } from "vitest";
import { detectSource, isUnsupportedSite } from "./source";

describe("detectSource", () => {
  it("아는 채용 사이트를 판별한다", () => {
    expect(detectSource("https://www.wanted.co.kr/wd/12345")).toBe("wanted");
    expect(
      detectSource("https://career.rememberapp.co.kr/job/posting/353166"),
    ).toBe("remember");
  });

  it("모르는 사이트와 잘못된 URL은 manual로 둔다", () => {
    expect(detectSource("https://careers.toss.im/job")).toBe("manual");
    expect(detectSource("not-a-url")).toBe("manual");
  });

  // 자동 파싱을 그만둔 사이트는 출처 판별에서도 빠진다. SOURCE_HOSTS에 남겨두면
  // 파싱은 안 하면서 source만 'saramin'으로 찍혀 기록이 어긋난다.
  it("자동 파싱 대상에서 뺀 사이트는 manual로 둔다", () => {
    expect(
      detectSource("https://www.saramin.co.kr/zf_user/jobs/relay/view"),
    ).toBe("manual");
    expect(detectSource("https://www.jobplanet.co.kr/job/search")).toBe(
      "manual",
    );
  });

  // wanted.co.kr.evil.com이 wanted로 잡히면 출처 라벨이 거짓이 된다.
  it("호스트 뒤에 붙은 유사 도메인은 속지 않는다", () => {
    expect(detectSource("https://www.wanted.co.kr.evil.com/x")).toBe("manual");
    expect(detectSource("https://rememberapp.co.kr.evil.com/x")).toBe("manual");
  });
});

describe("isUnsupportedSite", () => {
  it("자동 파싱을 하지 않기로 한 사이트를 가려낸다", () => {
    expect(
      isUnsupportedSite("https://www.saramin.co.kr/zf_user/jobs/relay/view"),
    ).toBe(true);
    expect(isUnsupportedSite("https://www.jobplanet.co.kr/job/search")).toBe(
      true,
    );
    expect(isUnsupportedSite("https://groupby.kr/positions/14232")).toBe(true);
  });

  // "지원하지 않는 사이트"와 "모르는 사이트"는 다르다. 모르는 사이트는
  // JSON-LD나 OG가 있을 수 있어 한 번 시도한다.
  it("지원 사이트와 모르는 사이트는 false다", () => {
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
  });
});
