import type { JobSource } from "@/types/job-posting";

/**
 * URL의 호스트로 "어느 사이트에서 본 공고인가"를 판별한다. 자동 파싱 지원 여부와는
 * 상관없다 - 그건 UNSUPPORTED_HOSTS가 따로 정한다.
 *
 * 아는 사이트가 아니면 "manual"로 두고, 사용자가 폼에서 바꿀 수 있게 한다.
 */
const SOURCE_HOSTS: ReadonlyArray<{ pattern: RegExp; source: JobSource }> = [
  { pattern: /(^|\.)wanted\.co\.kr$/, source: "wanted" },
  { pattern: /(^|\.)rememberapp\.co\.kr$/, source: "remember" },
  { pattern: /(^|\.)saramin\.co\.kr$/, source: "saramin" },
  { pattern: /(^|\.)jobplanet\.co\.kr$/, source: "jobplanet" },
  { pattern: /(^|\.)groupby\.kr$/, source: "groupby" },
];

/**
 * 자동 파싱하지 않는 사이트. 페이지를 가져오지 않고 붙여넣기로 안내한다.
 *
 * SOURCE_HOSTS와 따로 두는 이유: 출처는 다섯 사이트를 모두 인식하되, fetch는
 * 원티드·리멤버만 한다. 출처를 manual로 뭉개서 자동 파싱을 막던 예전 방식은
 * "어느 사이트에서 본 공고인가"라는 정보를 같이 버렸다.
 *
 * 모르는 사이트(여기에 없는 호스트)는 JSON-LD나 OG가 있을 수 있어 한 번 시도하지만,
 * 여기 있는 호스트는 어차피 안 될 걸 알면서 보내느니 바로 안내하는 편이 낫다.
 */
const UNSUPPORTED_HOSTS: readonly RegExp[] = [
  /(^|\.)saramin\.co\.kr$/,
  /(^|\.)jobplanet\.co\.kr$/,
  /(^|\.)groupby\.kr$/,
];

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function detectSource(url: string): JobSource {
  const hostname = hostnameOf(url);
  if (!hostname) return "manual";

  return (
    SOURCE_HOSTS.find(({ pattern }) => pattern.test(hostname))?.source ??
    "manual"
  );
}

/**
 * 자동 파싱을 하지 않기로 한 사이트인가. 자동 파싱 여부는 오직 이 함수로만 판단한다.
 *
 * detectSource의 결과로 대신 판단하면 안 된다 - 사람인·잡플래닛·그룹바이는
 * detectSource가 제 이름을 돌려주면서도 fetch 대상은 아니다.
 */
export function isUnsupportedSite(url: string): boolean {
  const hostname = hostnameOf(url);
  if (!hostname) return false;

  return UNSUPPORTED_HOSTS.some((pattern) => pattern.test(hostname));
}
