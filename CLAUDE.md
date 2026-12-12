# CLAUDE.md

여러 채용 사이트 공고를 모아 칸반보드로 지원 상태를 관리하는 Next.js 앱. 포트폴리오 겸 실사용 도구.

## Stack

Next.js (App Router) + TS, Supabase (Postgres/Auth), dnd-kit, Zustand(로컬 UI)+TanStack Query(서버 상태), Cheerio(사이트 전용 파서/JSON-LD/OG 파싱), Claude API(스택 추출/요약), Tailwind+shadcn/ui, Vercel

## Rules

- `any` 금지
- 서버 상태 = TanStack Query만. `useState` 캐싱 금지
- 로컬 UI 상태(모달, 드래그 임시값) = Zustand만
- 구조: `components/ui`(shadcn), `components/[domain]`(도메인)
- 외부 API는 클라이언트 직접 호출 금지 → Next.js API Route로 프록시
- 커밋: conventional commits (`feat:` `fix:` `refactor:` `docs:`)
- 컴포넌트 300줄 초과 시 분리

## 파싱 폴백 (순서 변경 금지)

1단계 메타데이터 → 2단계 Claude API로 HTML→JSON 추출 → 3단계 수동 입력.
1단계 안에서도 순서가 있다: 사이트 전용 파서 → JSON-LD(schema.org JobPosting) → OG 메타태그.

- 단계를 늘리면 `types/parsing.ts`의 세 배열과 DB CHECK 제약을 함께 넓힐 것
  - `METADATA_METHODS`(site/jsonld/og) → `parse_attempts.metadata_method` CHECK
  - `AUTO_PARSE_METHODS`(+llm, +paste) → `PARSE_METHODS`(+`manual_after_fail`, `manual_direct`) → `parse_method` CHECK
  - 뒤 배열이 앞 배열을 펼쳐 쓰므로, 양쪽에 같은 값을 적으면 중복으로 들어간다

### 출처와 자동 파싱 지원은 다른 목록이다

- **출처**(`source`) = 공고를 본 사이트. 원티드·리멤버·사람인·잡플래닛·그룹바이 다섯 곳을 모두 인식한다 (`SOURCE_HOSTS`)
- **자동 파싱** = 페이지를 가져와 파싱하는 사이트. 원티드·리멤버 둘뿐이다
- 나머지 셋은 `UNSUPPORTED_HOSTS`에 있어 fetch 없이 422로 붙여넣기를 안내한다. `job_source` enum 값은 남겨둔다 — 기존 행이 쓰고 있고 enum은 값 삭제 DDL이 없다
- 자동 파싱 여부는 **오직 `isUnsupportedSite`로만** 판단한다. `detectSource`의 결과로 대신 판단하지 말 것 (셋 다 제 이름을 돌려주면서 fetch 대상은 아니다)

### 붙여넣기 등록 (`paste`)

공고 본문을 직접 붙여넣어 Claude로만 추출하는 경로. 외부 사이트에 요청하지 않는다.
`source`는 URL 없음 → `manual`, 다섯 사이트 URL → 그 사이트, 그 외 → `manual`.
`metadata_method`는 항상 null이다 (1단계를 거치지 않는다).

## 상태 동기화

- 칸반 이동: optimistic update (`onMutate`/`onError`/`onSettled`), 실패 시 롤백
- 동시 편집 충돌: `updatedAt` 기준 최신 우선

## 데이터 모델

```
JobPosting: id, url, company, title, deadline, requiredSkills[],
  status(interested|applying|applied|document_passed|interview|result),
  source(saramin|wanted|jobplanet|remember|groupby|manual),
  isRolling(상시채용 - deadline이 있으면 항상 false. DB CHECK로도 막는다),
  rawContent, createdAt, updatedAt,
  parseMethod(site|jsonld|og|llm|paste|manual_after_fail|manual_direct),
  parseDurationMs, parseFailedReason
Note: id, jobPostingId, content, createdAt
UserSkillProfile: skills[], experienceYears
ParseAttempt: id, userId, url, source, method, durationMs, failedReason, createdAt
```

스키마 변경 시 `supabase/migrations/`에 마이그레이션 파일 동반

## 개발 순서

1주: 세팅/스키마/Auth/CRUD → 2주: 칸반+DnD+optimistic update → 3주: URL 파싱+스킬매칭 → 4주: 대시보드/배포/문서화
※ 순서 벗어난 요청은 선행 의존성 있으면 먼저 확인

## 테스트

Vitest: 파싱 폴백/스킬 매칭 로직만. Testing Library: 드래그·카드 CRUD만. 커버리지 100% 불필요.

## 환경변수

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
ANTHROPIC_API_KEY=
```

`.env.local` 커밋 금지, `.env.example`만 포함

## 기타

- 트러블슈팅 과정은 커밋/주석에 짧게 남길 것 (README용)
- 새 라이브러리 추가 시 선택 이유 한 줄 남길 것
- 커스텀 CSS 최소화, Tailwind+shadcn 우선
