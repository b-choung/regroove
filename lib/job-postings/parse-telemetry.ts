import type { ParseAttemptRow } from "@/types/database";
import type { ParseFailureReason, ParseMethod } from "@/types/parsing";

/** job_postings에 적을 측정값. */
export interface ParseTelemetry {
  method: ParseMethod;
  /** manual_direct는 잰 구간 자체가 없으므로 null. */
  durationMs: number | null;
  failedReason: ParseFailureReason | null;
}

/** URL 없이 처음부터 손으로 입력한 경우. */
export const MANUAL_DIRECT: ParseTelemetry = {
  method: "manual_direct",
  durationMs: null,
  failedReason: null,
};

/**
 * 파싱 시도 기록 → 저장할 측정값.
 *
 * 체인이 'manual'까지 내려간 뒤 사용자가 손으로 채워 저장했다면
 * manual_after_fail이다. 이때 duration은 null로 지우지 않고 남긴다 —
 * "자동화가 몇 초를 쓰고 결국 실패했는가"가 이 측정에서 가장 알고 싶은 숫자고,
 * 버리면 다시 구할 방법이 없다. null은 manual_direct에만 쓴다.
 *
 * attempt가 null이거나(= 파싱을 거치지 않음) URL이 어긋나면 manual_direct로 본다.
 * URL이 어긋나는 건 사용자가 A를 불러온 뒤 폼에서 B로 갈아끼운 경우라,
 * A의 측정값을 B의 기록으로 쓰면 숫자가 조용히 틀어진다.
 */
export function toParseTelemetry(
  attempt: ParseAttemptRow | null,
  savedUrl: string | null,
): ParseTelemetry {
  if (!attempt || attempt.url !== savedUrl) return MANUAL_DIRECT;

  if (attempt.method === "manual") {
    return {
      method: "manual_after_fail",
      durationMs: attempt.duration_ms,
      failedReason: attempt.failed_reason,
    };
  }

  return {
    method: attempt.method,
    durationMs: attempt.duration_ms,
    failedReason: null,
  };
}
