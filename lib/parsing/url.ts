/**
 * 공고 URL 정규화.
 *
 * 타입 스키마(types/)와 파싱 코드(lib/parsing/) 양쪽이 쓰는데, source.ts에 두면
 * types/job-posting.ts ↔ lib/parsing/source.ts 순환 import가 생긴다.
 * (source.ts는 JobSource 타입을 types에서 가져온다)
 */

/**
 * 쿼리스트링이 공고를 가리키는 데 필요 없는 사이트.
 *
 * 리멤버 공유 URL에는 postQuerySessionId 같은 추적 파라미터가 붙어 온다.
 * 그대로 저장하면 같은 공고가 서로 다른 URL이 되어, (user_id, url) 유니크
 * 인덱스가 중복을 못 막는다.
 *
 * 사이트를 가려서 적용한다. 사람인처럼 쿼리에 공고 번호가 들어가는 사이트
 * (`?rec_idx=123`)에서 쿼리를 떼면 URL이 공고를 아예 가리키지 못하게 된다.
 */
const PATH_ONLY_HOSTS: readonly RegExp[] = [/(^|\.)rememberapp\.co\.kr$/];

/**
 * 같은 공고가 한 가지 URL로만 저장되게 다듬는다.
 * 모르는 사이트와 파싱 불가능한 값은 손대지 않고 그대로 돌려준다.
 */
export function normalizeJobUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }

  if (!PATH_ONLY_HOSTS.some((pattern) => pattern.test(parsed.hostname))) {
    return url;
  }

  // 끝의 슬래시도 뗀다. /job/posting/1 과 /job/posting/1/ 이 다른 공고로 저장되면
  // 쿼리를 떼는 의미가 없다.
  const path = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${path}`;
}
