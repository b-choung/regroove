import { ExternalLinkIcon } from "lucide-react";
import { parseSections, toBlocks } from "@/lib/parsing/sections";

/**
 * 공고 본문. 섹션 구조가 있으면 살려서 보여준다.
 *
 * 본문을 HTML로 해석하지 않는다. dangerouslySetInnerHTML도, 마크다운→HTML
 * 변환 라이브러리도 쓰지 않는다. 공고 본문은 우리가 만든 값이 아니라 외부
 * 사이트에서 긁어오거나 사용자가 붙여넣은 문자열이라, HTML로 해석하는 순간
 * 그게 곧 스크립트 삽입 경로가 된다. 줄 단위로 나눠 텍스트로만 그린다.
 */

/**
 * 접어 둘 섹션의 길이 기준.
 *
 * 실측한 섹션 길이(원티드·리멤버 공고 3건): 자격요건 163~349, 우대사항 187~405,
 * 주요업무 222~513, 혜택 398~775, 회사 소개 1923~1924. 지원 판단에 쓰는 짧은
 * 섹션은 펼친 채로 두고, 길어서 화면을 덮는 소개만 접힌다.
 */
const COLLAPSE_OVER = 600;

export function JobPostingContent({
  rawContent,
  url,
}: {
  rawContent: string | null;
  url: string | null;
}) {
  const sections = rawContent ? parseSections(rawContent) : [];
  if (sections.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body font-medium">공고 본문</h3>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground"
          >
            <ExternalLinkIcon className="size-3" />
            원문 보기
          </a>
        )}
      </div>

      {sections.map((section, index) =>
        section.body.length > COLLAPSE_OVER ? (
          <details key={index} className="group">
            <summary className="cursor-pointer text-caption font-medium text-muted-foreground hover:text-foreground">
              {section.heading || "본문"} 펼치기
            </summary>
            <div className="mt-2">
              <SectionBody body={section.body} />
            </div>
          </details>
        ) : (
          <div key={index} className="space-y-1.5">
            {section.heading && (
              <h4 className="text-caption font-medium text-muted-foreground">
                {section.heading}
              </h4>
            )}
            <SectionBody body={section.body} />
          </div>
        ),
      )}
    </section>
  );
}

function SectionBody({ body }: { body: string }) {
  return (
    <div className="space-y-2 text-body">
      {toBlocks(body).map((block, index) =>
        block.kind === "list" ? (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{item}</li>
            ))}
          </ul>
        ) : (
          // whitespace-pre-wrap: 줄바꿈과 들여쓰기를 그대로 둔다. pre-line은
          // 앞쪽 공백을 지워서 원문의 계층이 사라진다.
          <p key={index} className="whitespace-pre-wrap">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}
