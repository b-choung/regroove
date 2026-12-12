import type { JobSource } from "@/types/job-posting";

/**
 * URL의 호스트로 채용 사이트를 판별한다.
 * 아는 사이트가 아니면 "manual"로 두고, 사용자가 폼에서 바꿀 수 있게 한다.
 */
const SOURCE_HOSTS: ReadonlyArray<{ pattern: RegExp; source: JobSource }> = [
  { pattern: /(^|\.)wanted\.co\.kr$/, source: "wanted" },
  { pattern: /(^|\.)rememberapp\.co\.kr$/, source: "remember" },
];

/**
 * 전에는 자동 파싱하던 사이트. 이제 페이지를 가져오지 않는다.
 *
 * SOURCE_HOSTS에서 빼기만 하면 "모르는 사이트"가 되어 그대로 fetch를 시도하는데,
 * 그건 사용자에게도 사이트에게도 의미 없는 요청이다. 어차피 안 될 걸 알면서
 * 보내느니 바로 안내하는 편이 낫다.
 *
 * job_source enum에는 값이 남아 있어서(0004 주석 참고) 이미 저장한 공고는
 * 그대로 보이고, 폼에서 출처로 고를 수도 있다. 자동 파싱만 하지 않는다.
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
 * 자동 파싱을 하지 않기로 한 사이트인가.
 *
 * "모르는 사이트"(false)와 다르다. 모르는 사이트는 JSON-LD나 OG가 있을 수 있어
 * 한 번 시도해 볼 값어치가 있지만, 여기 있는 호스트는 시도하지 않는다.
 */
export function isUnsupportedSite(url: string): boolean {
  const hostname = hostnameOf(url);
  if (!hostname) return false;

  return UNSUPPORTED_HOSTS.some((pattern) => pattern.test(hostname));
}
