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

/**
 * 저장된 본문을 다시 섹션으로 나눈다. (sectionsToText의 역)
 *
 * 섹션 제목이 하나도 없는 본문 — 붙여넣기로 등록했거나, 사이트 파서가 생기기
 * 전에 저장된 행 — 은 제목 없는 섹션 하나로 돌려준다. 그래야 기존 공고도
 * 그대로 보인다.
 */
export function parseSections(text: string): ContentSection[] {
  const sections: ContentSection[] = [];
  let current: ContentSection | null = null;

  for (const line of text.split("\n")) {
    if (line.startsWith(SECTION_PREFIX)) {
      current = { heading: line.slice(SECTION_PREFIX.length).trim(), body: "" };
      sections.push(current);
      continue;
    }

    if (!current) {
      current = { heading: "", body: "" };
      sections.push(current);
    }

    current.body = current.body ? `${current.body}\n${line}` : line;
  }

  return sections
    .map((section) => ({ ...section, body: trimBlankLines(section.body) }))
    .filter((section) => section.heading || section.body);
}

/**
 * 앞뒤의 빈 줄만 떼고 줄머리 들여쓰기는 남긴다.
 *
 * trim()을 쓰면 첫 줄의 들여쓰기까지 사라진다. 원티드 공고는 목록 아래 이어지는
 * 설명을 공백으로 들여써서 계층을 표현하므로, 그걸 지우면 구조가 무너진다.
 */
function trimBlankLines(text: string): string {
  return text.replace(/^(?:[ \t]*\n)+/, "").replace(/\s+$/, "");
}

/** 섹션 본문 한 덩어리. 줄머리 기호로 시작하는 줄이 모이면 목록이 된다. */
export type ContentBlock =
  { kind: "list"; items: string[] } | { kind: "text"; text: string };

/** 줄머리 기호. 두 사이트 모두 •를 쓰지만 사람이 붙여넣는 본문은 제각각이다. */
const BULLET = /^\s*[•·▪◦‣\-*]\s+/;

/**
 * 섹션 본문을 목록과 문단으로 나눈다.
 *
 * 공백을 압축하지 않는다. 줄바꿈과 들여쓰기가 공고 본문 구조의 전부라서,
 * 한 줄로 합치면 화면에서 되살릴 수 없다.
 */
export function toBlocks(body: string): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  let items: string[] = [];
  let lines: string[] = [];

  const flushList = () => {
    if (items.length > 0) blocks.push({ kind: "list", items });
    items = [];
  };
  const flushText = () => {
    // join 결과를 trim 하지 않는다. 빈 줄은 아래에서 이미 걸러지므로 남는 건
    // 들여쓰기뿐이고, 그건 본문 구조다.
    if (lines.length > 0) blocks.push({ kind: "text", text: lines.join("\n") });
    lines = [];
  };

  for (const line of body.split("\n")) {
    if (BULLET.test(line)) {
      flushText();
      // ul이 자기 기호를 붙이므로 원문의 기호는 뗀다.
      items.push(line.replace(BULLET, "").trim());
      continue;
    }

    if (!line.trim()) {
      flushList();
      flushText();
      continue;
    }

    flushList();
    lines.push(line);
  }

  flushList();
  flushText();

  return blocks;
}
