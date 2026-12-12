import { apiRequest } from "@/lib/api/request";
import type { ParseResponse } from "@/types/parsing";

export interface PastedText {
  text: string;
  /** 공고 원문 URL. 선택 입력이고 서버가 가져오지는 않는다. */
  url: string | null;
}

/**
 * 공고 URL 파싱 요청. 부분 실패도 200으로 오므로 missing/warnings를 확인해야 한다.
 *
 * 서버가 외부 페이지 fetch(10초)와 Claude 추출(60초)을 순서대로 하므로 기본
 * 타임아웃(15초)으로는 정상 응답을 끊어버린다. 서버 상한보다 살짝 길게 잡는다.
 */
const PARSE_TIMEOUT_MS = 75_000;

export async function parseUrl(url: string): Promise<ParseResponse> {
  return apiRequest<ParseResponse>("/api/parse", {
    method: "POST",
    body: JSON.stringify({ url }),
    timeoutMs: PARSE_TIMEOUT_MS,
  });
}

/**
 * 붙여넣은 본문에서 정보 추출. 외부 페이지 fetch가 없어 URL 경로보다 빠르지만,
 * Claude 호출(60초)은 그대로라 타임아웃은 같은 기준으로 잡는다.
 */
export async function parsePastedText(
  body: PastedText,
): Promise<ParseResponse> {
  return apiRequest<ParseResponse>("/api/parse-text", {
    method: "POST",
    body: JSON.stringify(body),
    timeoutMs: PARSE_TIMEOUT_MS,
  });
}
