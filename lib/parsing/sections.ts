/**
 * 공고 본문의 섹션 표현. (클라이언트·서버 공용 — 외부 의존성 없음)
 *
 * 사이트 전용 파서가 "자격요건", "주요업무"처럼 섹션별 원문을 얻어내면
 * 그 구조를 그대로 raw_content에 담아야 화면에서 되살릴 수 있다.
 *
 * 섹션용 컬럼(jsonb)을 새로 두지 않고 기존 raw_content(text) 한 칸에
 * 라벨을 붙인 평문으로 넣는 이유:
 * - 마이그레이션이 필요 없고, 기존 행은 "섹션이 없는 본문"으로 그대로 읽힌다
 * - 2단계(Claude) 입력과 저장 본문이 같은 문자열이라 둘이 어긋날 일이 없다
 * - 폼의 textarea에서 사람이 직접 고칠 수 있다 (jsonb였다면 불가능)
 */

export interface ContentSection {
  heading: string;
  /** 줄바꿈과 줄머리 기호를 보존한 원문. 공백을 압축하지 않는다. */
  body: string;
}

/** 섹션 제목을 나타내는 줄머리. 본문 줄과 구분되기만 하면 된다. */
export const SECTION_PREFIX = "## ";

export function sectionsToText(sections: readonly ContentSection[]): string {
  return sections
    .map(({ heading, body }) => `${SECTION_PREFIX}${heading}\n${body}`)
    .join("\n\n");
}
