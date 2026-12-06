import { describe, expect, it } from "vitest";
import type { ParseAttemptRow } from "@/types/database";
import { toParseTelemetry } from "./parse-telemetry";

/**
 * 파싱 시도 기록 → 저장할 측정값.
 *
 * 수동 입력 두 갈래(manual_after_fail / manual_direct)가 갈리는 유일한 지점이라
 * 폴백 로직과 함께 테스트한다.
 */

const URL = "https://www.wanted.co.kr/wd/12345";

function attempt(overrides: Partial<ParseAttemptRow> = {}): ParseAttemptRow {
  return {
    id: "33333333-3333-3333-3333-333333333333",
    user_id: "22222222-2222-2222-2222-222222222222",
    url: URL,
    source: "wanted",
    method: "og",
    duration_ms: 1_500,
    failed_reason: null,
    metadata_method: "og",
    missing_after_metadata: ["deadline", "requiredSkills"],
    llm_filled: [],
    created_at: "2026-12-06T00:00:00.000Z",
    ...overrides,
  };
}

describe("toParseTelemetry", () => {
  it("자동으로 채웠으면 그 단계를 그대로 기록한다", () => {
    expect(toParseTelemetry(attempt({ method: "jsonld" }), URL)).toEqual({
      method: "jsonld",
      durationMs: 1_500,
      failedReason: null,
    });
  });

  it("파싱이 실패한 뒤 저장했으면 manual_after_fail이다", () => {
    expect(
      toParseTelemetry(
        attempt({ method: "manual", failed_reason: "llm_failed" }),
        URL,
      ),
    ).toEqual({
      method: "manual_after_fail",
      // 실패까지 걸린 시간은 지우지 않는다. 버리면 다시 구할 방법이 없다.
      durationMs: 1_500,
      failedReason: "llm_failed",
    });
  });

  it("파싱을 거치지 않았으면 manual_direct이고 시간은 null이다", () => {
    expect(toParseTelemetry(null, null)).toEqual({
      method: "manual_direct",
      durationMs: null,
      failedReason: null,
    });
  });

  it("불러온 뒤 URL을 갈아끼웠으면 그 시도의 측정값을 쓰지 않는다", () => {
    // A를 불러오고 폼에서 B로 바꿔 저장한 경우. A의 시간을 B의 기록으로 남기면
    // 숫자가 조용히 틀어진다.
    const telemetry = toParseTelemetry(
      attempt(),
      "https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=999",
    );

    expect(telemetry.method).toBe("manual_direct");
    expect(telemetry.durationMs).toBeNull();
  });

  it("남의 시도 id를 넣어 0행이 와도 manual_direct로 떨어진다", () => {
    // RLS가 막아 findParseAttempt가 null을 돌려주는 경로.
    expect(toParseTelemetry(null, URL).method).toBe("manual_direct");
  });
});
