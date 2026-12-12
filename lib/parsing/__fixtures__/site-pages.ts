/**
 * 사이트 전용 파서용 가짜 페이지.
 *
 * ⚠️ 여기 담긴 회사명·공고 제목·본문은 전부 가상의 내용이다. REGROOVE는 공개
 * 저장소라서 실제 공고를 커밋하지 않는다. 파서가 의존하는 것 — __NEXT_DATA__의
 * 키 경로, 필드 이름, 줄바꿈과 줄머리 기호(•)의 형태, 소제목 표기([개요], ＜＞),
 * script 태그의 속성 — 만 실제 페이지와 같게 맞춰 뒀다.
 *
 * 실제 HTML로 확인한 구조:
 * - 원티드: props.pageProps.initialData (script 태그에 crossorigin이 붙는다)
 * - 리멤버: props.pageProps.dehydratedState.queries[].state.data.data
 *           (TanStack Query dehydration)
 */

function nextDataPage(
  json: unknown,
  scriptAttrs = "",
  /** 같은 페이지에 들어 있는 JSON-LD. 마감일 교차 검증에 쓴다. */
  jsonLd?: unknown,
): string {
  return `<!DOCTYPE html><html lang="ko"><head>
  <meta property="og:title" content="메타태그 제목" />
  <title>가상 공고</title>
  ${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ""}
</head><body>
  <div id="__next"><header>네비게이션</header><main>본문 자리</main></div>
  <script id="__NEXT_DATA__" type="application/json"${scriptAttrs}>${JSON.stringify(json)}</script>
</body></html>`;
}

/** 상시채용 원티드 공고 (due_time·close_time 둘 다 null, status=active) */
export const wantedRollingPage = nextDataPage(
  {
    props: {
      pageProps: {
        initialData: {
          id: 100001,
          position: "프론트엔드 개발자",
          company: {
            company_id: 2001,
            company_name: "주식회사 가상컴퍼니",
            company_description: "가상의 회사 소개문입니다.",
          },
          due_time: null,
          close_time: null,
          status: "active",
          intro:
            "[회사 소개]\n • 가상 서비스: 존재하지 않는 제품을 설명하는 문장입니다.\n    들여쓴 둘째 줄은 앞 줄에 이어집니다.\n • 가상 지표: 숫자도 전부 꾸며낸 값입니다.",
          main_tasks:
            "• 가상 기능을 설계하고 구현합니다\n• 가상 지표를 측정합니다",
          requirements:
            "[필수 역량]\n• 가상 경력 3년 이상\n• TypeScript, React 사용 경험\n• 코드 리뷰 문화에 익숙하신 분",
          preferred_points: "• 가상 도메인 경험\n• 테스트 코드 작성 경험",
          benefits: "• 가상 복지 1\n• 가상 복지 2",
          hire_rounds: "• 서류 전형 - 과제 - 1차 면접 - 최종 면접",
          category_tag: {
            parent_tag: { id: 518, text: "개발" },
            child_tags: [{ id: 669, text: "프론트엔드 개발자" }],
          },
        },
      },
    },
  },
  ' crossorigin="anonymous"',
);

/** 마감일이 있는 원티드 공고 */
export const wantedDatedPage = nextDataPage(
  {
    props: {
      pageProps: {
        initialData: {
          id: 100002,
          position: "백엔드 개발자",
          company: { company_name: "가상소프트" },
          due_time: "2027-03-31T23:59:59+09:00",
          close_time: null,
          status: "active",
          requirements: "• 가상 자격요건",
        },
      },
    },
  },
  ' crossorigin="anonymous"',
);

/** 상시채용 리멤버 공고 ("채용 시 마감" — explicitDue=false, endsAt=null) */
export const rememberRollingPage = nextDataPage({
  props: {
    pageProps: {
      dehydratedState: {
        queries: [
          {
            queryKey: ["/some_other_query"],
            state: { data: { data: { unrelated: true } } },
          },
          {
            queryKey: ["/job_postings/100003"],
            state: {
              data: {
                data: {
                  id: 100003,
                  title: "플랫폼 엔지니어 (가상)",
                  status: "published",
                  startsAt: "2026-12-01T00:00:00.000+09:00",
                  endsAt: null,
                  explicitDue: false,
                  jobDescription:
                    '가상 업무를 요약한 첫 문단입니다.\n\n• "가상 질문" — 가짜 항목 1, 가짜 항목 2\n• 가상 업무 항목',
                  qualifications:
                    "• 가상 경력 5년 이상(백엔드, 인프라 등)\n• 가상 도구 운영 경험\n• 장애 대응 경험",
                  preferredQualifications:
                    "• 가상 우대사항 1\n• 가상 우대사항 2",
                  introduction:
                    "＜가상 팀 소개＞\n가상의 팀을 소개하는 문장입니다.\n\n이어지는 문단도 가짜입니다.",
                  recruitingProcess: "서류 전형\n과제 전형\n면접",
                  additionalInformation: "• 가상 안내 1\n• 가상 안내 2",
                  organization: { id: 3001, name: "(주)가상컴퍼니" },
                  desiredProfileCondition: {
                    skills: [
                      { name: "typescript", openProfileMatched: false },
                      { name: "go", openProfileMatched: false },
                      { name: "kubernetes", openProfileMatched: false },
                    ],
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
});

/**
 * 마감일이 있는 리멤버 공고 (explicitDue=true).
 *
 * endsAt(2027-01-01T00:00+09:00)과 JSON-LD validThrough(2026-12-31)의 관계를
 * 실제 페이지에서 본 그대로 재현해 둔다. endsAt은 경계를 포함하지 않는
 * 마감 시각이라, 지원 가능한 마지막 날은 하루 앞이다.
 */
export const rememberDatedPage = nextDataPage(
  {
    props: {
      pageProps: {
        dehydratedState: {
          queries: [
            {
              queryKey: ["/job_postings/100004"],
              state: {
                data: {
                  data: {
                    id: 100004,
                    title: "데이터 엔지니어 (가상)",
                    status: "published",
                    endsAt: "2027-01-01T00:00:00.000+09:00",
                    explicitDue: true,
                    qualifications: "• 가상 자격요건",
                    organization: { name: "가상데이터" },
                    desiredProfileCondition: { skills: [] },
                  },
                },
              },
            },
          ],
        },
      },
    },
  },
  "",
  {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: "데이터 엔지니어 (가상)",
    hiringOrganization: { "@type": "Organization", name: "가상데이터" },
    validThrough: "2026-12-31",
  },
);

/** __NEXT_DATA__는 있지만 구조가 바뀐 페이지. 파서는 null을 돌려줘야 한다. */
export const renamedStructurePage = nextDataPage({
  props: { pageProps: { somethingElse: { position: "프론트엔드 개발자" } } },
});

/** __NEXT_DATA__가 깨진 JSON인 페이지. */
export const brokenJsonPage = `<!DOCTYPE html><html><body>
  <script id="__NEXT_DATA__" type="application/json">{"props":</script>
</body></html>`;
