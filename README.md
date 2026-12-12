# REGROOVE - 채용 공고 통합 트래커 (Job Application Tracker)

여러 채용 사이트에 흩어진 공고를 한곳에 모아 관리하고, 지원 프로세스를 칸반보드로 추적하는 개인 프로젝트입니다. 다시 리듬을 탄다는 의미를 부여해 REGROOVE라는 이름을 붙였습니다.

## 왜 만들었나

3년차 프론트엔드 개발자로, 2년의 공백 이후 재취업을 준비하면서 사람인·원티드·잡플래닛 등 여러 사이트에 흩어진 채용 공고를 스프레드시트로 관리하다가 한계를 느껴 직접 만들었습니다. 단순한 튜토리얼 프로젝트가 아니라 실제로 구직 활동에 사용하고 있는 도구입니다.

## 데모

[REGROOVE](https://regroove-navy.vercel.app/) — 로그인 화면의 "가입 없이 둘러보기"를 누르면 가입이나 메일 인증 없이 예시 데이터가 담긴 데모 계정으로 바로 들어갑니다.

![데모 GIF](https://github.com/user-attachments/assets/695ef655-cece-4330-9096-48d9cbf4fd66)

## 핵심 기능

- **로그인** — 이메일 매직링크(본인용), 가입 없이 예시 데이터로 바로 둘러보는 데모 계정
- **공고 등록** — 원티드·리멤버는 URL만 붙여넣으면 제목·회사명·기술스택·마감일·본문 섹션을 자동 추출, 그 외 사이트는 공고 내용을 붙여넣어 등록, 둘 다 안 되면 수동 입력
- **칸반보드** — 관심 → 지원 준비 → 지원 완료 → 서류 합격 → 면접 → 결과, 드래그 앤 드롭(낙관적 업데이트 + 롤백), 카드별 메모
- **기술스택 매칭** — 내 스택과 공고 요구 스택을 비교해 매칭률 표시
- **대시보드** — 전체·진행 중·최근 7일 추가·마감 임박 요약, 단계별 통과율, 상태별 분포

## 기술 스택

| 영역         | 선택                                 | 이유                                      |
| ------------ | ------------------------------------ | ----------------------------------------- |
| 프레임워크   | Next.js (App Router) + TypeScript    | 표준 스택, SSR로 초기 로딩 최적화         |
| DB / 인증    | Supabase (Postgres)                  | 인증까지 한 번에, 낮은 러닝커브           |
| 드래그앤드롭 | dnd-kit                              | 유지보수 중단된 react-beautiful-dnd 대안  |
| 상태관리     | Zustand + TanStack Query             | 로컬 UI 상태와 서버 상태 분리             |
| HTML 파싱    | Cheerio (사이트 파서 → JSON-LD → OG) | 사이트별 마크업 차이 대응                 |
| 본문 추출    | Claude API                           | 메타데이터로 못 채운 필드만 본문에서 추출 |
| 스타일       | Tailwind CSS v4 + shadcn/ui          | 토큰을 CSS `@theme` 한 곳에서 관리        |
| 폰트         | Pretendard (자체 호스팅)             | 한글·라틴을 한 폰트로                     |
| 배포         | Vercel                               | 간단한 배포 파이프라인                    |

## 데이터 모델

```
JobPosting
- id, userId, url, company, title, deadline
- requiredSkills: string[]
- status: enum (interested, applying, applied, document_passed, interview, result)
- source: enum (saramin, wanted, jobplanet, remember, groupby, manual)
- isRolling: boolean (상시채용. deadline이 있으면 항상 false — DB CHECK로도 막습니다)
- rawContent: text (파싱 실패 대비 원본 저장. 섹션은 `## 자격요건` 꼴의 라벨 평문입니다)
- position: double precision (칸반 컬럼 내 순서)
- parseMethod: site | jsonld | og | llm | paste | manual_after_fail | manual_direct
- parseDurationMs, parseFailedReason (측정용. 아래 "측정" 참고)

Note (JobPosting에 종속: content, createdAt)
UserSkillProfile (skills, experienceYears)
ParseAttempt (저장 여부와 무관한 파싱 시도 기록)
```

`position`을 정수가 아니라 실수로 둔 이유: 드래그로 카드를 옮길 때 이웃 두 카드의 중간값을 넣으면 카드 한 장만 UPDATE하면 되고, 컬럼 전체의 순서를 다시 쓸 필요가 없습니다. 모든 테이블은 RLS로 `auth.uid() = user_id`인 행만 접근할 수 있습니다.

## API

클라이언트는 Supabase를 직접 호출하지 않고 자체 API Route를 거칩니다(RLS 위에 서버 검증을 한 겹 더 두고, 외부 사이트 파싱의 CORS도 같은 자리에서 우회합니다).

| 메서드           | 경로                           | 설명                                 |
| ---------------- | ------------------------------ | ------------------------------------ |
| GET/POST         | `/api/job-postings`            | 목록(position 순) / 생성             |
| GET/PATCH/DELETE | `/api/job-postings/[id]`       | 단건 조회 / 수정(낙관적 잠금) / 삭제 |
| GET/POST         | `/api/job-postings/[id]/notes` | 메모 목록 / 추가                     |
| DELETE           | `/api/notes/[id]`              | 메모 삭제                            |
| POST             | `/api/parse`                   | 공고 URL 파싱 (원티드·리멤버)        |
| POST             | `/api/parse-text`              | 붙여넣은 공고 내용 파싱              |
| GET/PUT          | `/api/skill-profile`           | 스킬 프로필 조회 / 저장              |

에러는 `{ error: { code, message, fields? } }`로 통일하고, 클라이언트는 HTTP status 대신 `code`로 분기합니다.

**동시 편집 충돌**: PATCH에 `expectedUpdatedAt`을 함께 보내면 서버가 `updated_at`이 일치하는 행만 수정합니다. 갱신된 행이 0개면 그 사이 누군가 먼저 고친 것이므로 409와 서버의 최신 데이터를 함께 돌려주고, 클라이언트는 그 값으로 캐시를 덮어씁니다.

## 측정

파싱 폴백은 단계가 여러 개라 "자동 입력이 쓸 만한가"를 체감으로 판단하기 어렵습니다. 어느 단계에서 끝났고 얼마나 걸렸는지를 공고마다 기록해 둡니다.

측정값은 전부 서버가 잽니다. 파싱(`POST /api/parse`)과 저장(`POST /api/job-postings`)이 서로 다른 요청이라 그 사이를 클라이언트가 값으로 나르면 서버가 클라이언트가 보낸 숫자를 그대로 믿게 되므로, 값은 `parse_attempts`에 적어두고 클라이언트에는 그 행의 id만 내려보냅니다. 저장할 때 id로 되찾고, 폼에서 URL을 갈아끼웠으면 그 측정값은 버립니다.

`parse_method`는 Postgres enum이 아니라 `text` + `CHECK`입니다. 사이트별 파서를 1단계 앞에 추가할 때마다 값이 늘어날 컬럼인데, enum은 `ALTER TYPE ... ADD VALUE`로 추가한 값을 같은 트랜잭션에서 쓸 수 없어 마이그레이션을 둘로 쪼개야 하고 값 삭제·개명 DDL도 없습니다.

### 라벨 정의 변경: 2026-12-06

처음에는 `llm`이 "2단계를 거쳤다"는 뜻이었습니다. 그런데 OG 경로는 `deadline`과 `requiredSkills`를 규격상 채울 수 없어 **항상** 2단계로 내려가고, 2단계는 응답이 오기만 하면 라벨이 올라갔습니다. 그래서 거의 모든 공고가 `llm`이 되고, `og`는 "OG로 충분했다"가 아니라 "Claude 호출이 실패했다"를 뜻하는 뒤집힌 라벨이 돼 있었습니다.

2026-12-06부터 `llm`은 **2단계가 실제로 필드를 채웠을 때만** 붙습니다. 그 이전 행은 어느 쪽이었는지 복원할 기록이 없어 재계산하지 않고 그대로 뒀습니다. 의미가 다른 값이 섞이므로 **아래 집계는 모두 그 날짜 이후만 봅니다.**

왜 그 단계로 판정됐는지는 `parse_attempts`의 세 컬럼에 남습니다 — `metadata_method`(1단계가 해낸 것), `missing_after_metadata`(2단계를 부른 이유), `llm_filled`(2단계가 실제로 채운 것). 이 컬럼들은 그날 이후 행에만 있으므로, `parse_attempts` 쿼리는 날짜 대신 `missing_after_metadata is not null`로 거릅니다. 날짜를 손으로 맞출 필요가 없어 더 정확합니다.

**단계별 건수와 비율**

```sql
select
  coalesce(parse_method, '(미측정)') as method,
  count(*)                          as postings,
  round(100.0 * count(*) / sum(count(*)) over (), 1) as pct
from public.job_postings
where created_at >= date '2026-12-06'
group by 1
order by postings desc;
```

**사이트별 × 단계별 건수와 평균 소요 시간**

```sql
select
  source,
  coalesce(parse_method, '(미측정)') as method,
  count(*)                          as postings,
  round(avg(parse_duration_ms))     as avg_ms
from public.job_postings
where created_at >= date '2026-12-06'
group by source, parse_method
order by source, postings desc;
```

`(미측정)`은 측정 기능 이전에 저장된 공고입니다. 어느 단계였는지 기록이 없어 추정으로 채우지 않고 null로 뒀습니다. `avg_ms`는 `parse_duration_ms`가 null인 `manual_direct`를 자동으로 제외합니다.

공고로 저장되지 않은 시도 — 파싱이 너무 안 돼서 포기한 경우 — 는 `job_postings`에 남지 않습니다. 그게 가장 알고 싶은 실패라서 `parse_attempts`에 따로 쌓습니다.

```sql
select
  method,
  failed_reason,
  count(*)                      as attempts,
  round(avg(duration_ms))       as avg_ms
from public.parse_attempts
where missing_after_metadata is not null
group by method, failed_reason
order by attempts desc;
```

### LLM 단계가 값을 하고 있는가

아래 세 쿼리는 2단계를 **실제로 호출한** 시도만 봅니다. 페이지를 못 가져왔거나(`fetch_failed`) API 키가 없어 건너뛴(`llm_not_configured`) 시도는 호출 자체가 없었으므로 분모에서 뺍니다. 호출은 했는데 실패한 `llm_failed`는 "물어봤지만 못 받았다"이므로 포함합니다.

**① 불렀는데 아무것도 못 채운 비율**

```sql
with llm_calls as (
  select *
  from public.parse_attempts
  where missing_after_metadata is not null
    and cardinality(missing_after_metadata) > 0
    and failed_reason is distinct from 'fetch_failed'
    and failed_reason is distinct from 'llm_not_configured'
)
select
  count(*)                                            as calls,
  count(*) filter (where cardinality(llm_filled) = 0) as filled_nothing,
  round(
    100.0 * count(*) filter (where cardinality(llm_filled) = 0) / count(*), 1
  ) as pct
from llm_calls;
```

이 비율이 높으면 LLM 호출이 비용과 지연만 쓰고 있다는 뜻입니다.

**② 필드별로 채운 비율**

분모는 "1단계가 못 채워서 LLM에게 물어본 횟수", 분자는 "LLM이 실제로 채운 횟수"입니다. 필드마다 물어본 횟수가 다르므로 전체 건수로 나누면 안 됩니다.

```sql
with llm_calls as (
  select *
  from public.parse_attempts
  where missing_after_metadata is not null
    and cardinality(missing_after_metadata) > 0
    and failed_reason is distinct from 'fetch_failed'
    and failed_reason is distinct from 'llm_not_configured'
)
select
  field,
  count(*)                                        as asked,
  count(*) filter (where field = any(llm_filled)) as filled,
  round(
    100.0 * count(*) filter (where field = any(llm_filled)) / count(*), 1
  ) as pct
from llm_calls, lateral unnest(missing_after_metadata) as field
group by field
order by pct;
```

`deadline`이 낮게 나오는 건 정상일 수 있습니다 — 상시채용 공고에는 찾을 날짜가 아예 없습니다. `requiredSkills`가 낮으면 프롬프트를 손볼 신호입니다.

**③ 사이트별 1단계 결과 분포**

```sql
select
  source,
  coalesce(metadata_method, '(없음)') as metadata_method,
  count(*)                            as attempts,
  round(100.0 * count(*) / sum(count(*)) over (partition by source), 1) as pct
from public.parse_attempts
where missing_after_metadata is not null
group by source, metadata_method
order by source, attempts desc;
```

`(없음)`은 1단계가 아무것도 못 찾은 페이지입니다. 특정 사이트만 `(없음)`에 몰려 있으면 그 사이트용 전용 파서를 붙일 후보입니다 — 원티드·리멤버가 실제로 그렇게 해서 `site`가 된 경우입니다. 붙여넣기 등록(`paste`)은 1단계를 아예 거치지 않아 `metadata_method`가 null이므로 이 집계에서 빠집니다.

## 주요 설계 결정

**드래그 앤 드롭**: 드롭 시점에만 새 position을 계산하고(`onDragOver`마다 계산하지 않음), `onMutate`로 캐시를 먼저 고쳐 화면에 즉시 반영합니다. 실패하면 스냅샷으로 롤백하고, 409 충돌이면 서버가 준 최신 데이터로 맞추며, 마지막에 목록을 무효화해 서버 순서와 일치시킵니다.

**공고 파싱 폴백**: 사이트 전용 파서 → JSON-LD(schema.org JobPosting) → OG 메타태그 → Claude로 빈 필드만 추출 → 그래도 남으면 수동 입력. OG는 회사명조차 부정확하기 때문에(`og:site_name`에 플랫폼 이름이 오는 식이라) JSON-LD를 먼저 봅니다. 이미 채운 필드는 `known`으로 넘겨 LLM이 덮어쓰지 않게 합니다. 서버가 사용자 URL을 대신 요청하는 구조라 SSRF 방지를 위해 내부망 주소를 차단하고 리다이렉트도 매 홉 검사합니다.

**사이트 전용 파서 (원티드·리멤버)**: 둘 다 Next.js 서버 렌더링이라 페이지 안에 `<script id="__NEXT_DATA__">`로 공고 원본이 통째로 들어 있습니다. 이걸 JSON-LD보다 먼저 보는 이유는 셋입니다 — ① 섹션별 본문(자격요건·주요업무·우대사항)이 줄바꿈과 줄머리 기호까지 살아 있고, DOM 텍스트를 긁으면 네비·푸터가 섞여 구조가 사라집니다 ② 원티드는 JSON-LD에 `validThrough` 키 자체가 없고 리멤버는 JSON-LD와 화면의 마감일이 다릅니다 ③ 리멤버는 기술스택까지 필드로 있어 Claude 호출을 아예 건너뜁니다. `<script>`를 정규식이 아니라 Cheerio의 id 선택자로 찾습니다 — 원티드는 그 태그에 `crossorigin` 속성이 붙어 있어 정규식이 놓칩니다. 구조가 바뀌면 조용히 null을 돌려주고 JSON-LD로 내려갑니다. 사이트 리뉴얼 한 번에 등록 자체가 막히면 안 됩니다.

**출처와 자동 파싱 지원의 분리**: 출처(`source`)는 "공고를 본 사이트"로 다섯 곳(원티드·리멤버·사람인·잡플래닛·그룹바이)을 모두 인식하지만, 페이지를 가져오는 것은 원티드·리멤버 둘뿐입니다. 처음에는 한 목록으로 둘 다 처리했는데 — 자동 파싱하지 않는 사이트를 `manual`로 판별해서 fetch를 막았습니다 — 그러면 그 사이트 공고를 붙여넣기로 등록해도 출처가 '직접 입력'으로 남습니다. 자동으로 가져오지 못했을 뿐 사용자가 그 사이트에서 본 공고이고, 붙여넣기로 들어온 공고일수록 출처가 유일하게 남는 단서입니다. 지금은 `SOURCE_HOSTS`(출처 판별)와 `UNSUPPORTED_HOSTS`(자동 파싱 차단)를 따로 두고, 자동 파싱 여부는 오직 `isUnsupportedSite`로만 판단합니다. 이 분리가 깨지면 — `detectSource`가 제 이름을 돌려준다고 fetch 대상이 되면 — 막아 둔 URL이 다시 외부 요청으로 새어 나가므로, 라우트 수준에서 세 사이트 URL에 대해 `fetchPage`가 한 번도 불리지 않는지 테스트로 고정해 뒀습니다.

**붙여넣기 등록**: 자동 파싱하지 않는 사이트의 공고를 등록하는 길입니다. 공고 본문을 붙여넣으면 외부 요청 없이 Claude로만 추출합니다(`parse_method = paste`). 자동 파싱이 막힌 URL을 넣으면 붙여넣기 입력이 자동으로 펼쳐지고 그 URL이 채워집니다. 입력 상한(`RAW_CONTENT_MAX`)을 넘으면 잘라서 보내지 않고 거절합니다 — 사용자가 모르는 사이에 공고 뒷부분이 사라지는 것이 더 나쁩니다.

**상시채용**: `deadline is null` 하나로는 "마감일이 없는 공고"와 "파싱이 마감일을 못 찾음"이 구분되지 않습니다. 원티드는 공고 대부분이 상시채용이라 이 둘이 섞이면 카드에서 마감일이 비는 이유를 영영 알 수 없습니다. 사이트가 마감일 없음을 명시한 경우에만(`is_rolling`) 표시합니다. 리멤버의 마감 시각(`endsAt`)은 한국 시간 기준으로 1초를 뺀 날짜를 마감일로 씁니다 — `2027-01-01T00:00+09:00`은 지원 가능한 마지막 날이 2026-12-31이고, 마감일은 늦게 보이는 쪽이 더 위험합니다.

**공고 본문 표시**: 본문은 HTML로 해석하지 않습니다. `dangerouslySetInnerHTML`도 마크다운→HTML 라이브러리도 쓰지 않고 줄 단위로 나눠 텍스트로만 그립니다(공고 본문은 외부에서 온 데이터입니다). 섹션 순서는 사이트가 보여주는 순서를 그대로 둡니다 — 공고를 쓴 사람이 그 순서로 읽히라고 배치한 글이라 재배열하면 앞 섹션을 받아 이어지는 문장이 뒤엉킵니다. 지원 판단에 쓰는 섹션(자격요건·주요업무·우대사항)을 가리지 않는 것은 순서가 아니라 "길이와 상관없이 접지 않기"로 해결합니다.

**스킬 매칭**: 표기 차이("React.js"/"리액트"/"react")는 정규화하되, 별칭 표를 무한히 늘리는 대신 상세 화면에 겹치는 스택과 없는 스택을 공고에 적힌 표기 그대로 보여줍니다. 정규화가 잘못 묶었을 때 눈으로 바로 잡을 수 있어야 하기 때문입니다.

**대시보드 통계**: 별도 API 없이 보드가 쓰는 목록 캐시에서 계산합니다(개인 규모라 집계 쿼리가 필요 없습니다). 단계는 누적이며(면접까지 갔으면 지원 완료 분모에도 포함), `result` 컬럼은 서류 탈락과 최종 면접 탈락이 구분되지 않으므로 비율 계산에서 제외합니다.

## 디자인 시스템

매일 여는 도구라 조용함을 목표로 했습니다. 컬러는 중립 계열(캔버스·표면·테두리·텍스트)에 포인트 1개와 경고 1개만 더해 세 계열로 제한했습니다.

| 역할                 | 토큰                            | 값                                |
| -------------------- | ------------------------------- | --------------------------------- |
| 캔버스/표면/보조표면 | `background` `card` `muted`     | `#f9fafb` / `#ffffff` / `#f3f4f7` |
| 테두리               | `border`                        | `#e2e4e8`                         |
| 본문/보조텍스트      | `foreground` `muted-foreground` | `#1c1f25` / `#686c74`             |
| 포인트               | `primary`                       | `#3e61c1`                         |
| 경고·삭제            | `destructive`                   | `#c92f33`                         |

포인트 컬러는 주 CTA·활성 탭·대시보드 막대·드롭 하이라이트·포커스 링에만 씁니다. 타이포는 크기를 늘리는 대신 굵기로 위계를 만들고(4단), 화면에서 가장 큰 글자는 제목이 아니라 대시보드 숫자입니다 — 매번 확인하는 건 그 숫자니까요. 칸반 컬럼은 배경도 테두리도 없이 카드만 떠 있는 형태라, 컬럼이 회색 블록처럼 겹쳐 보이지 않습니다. 폰트는 Pretendard를 자체 호스팅하는데, 파일이 2MB라 preload는 끄고 `display: swap`으로 뒀습니다.

토큰은 [app/globals.css](app/globals.css)의 `@theme`에 모아뒀습니다. 다크모드 토큰도 같은 규칙으로 준비해 뒀지만 아직 켜지지는 않습니다.

## 트러블슈팅

- **PATCH가 나머지 필드를 초기화함**: 수정 스키마를 `.partial()`로 만들었는데 `.default()`가 벗겨지지 않아, 한 필드만 보내도 나머지가 기본값으로 채워졌습니다. 생성용과 수정용 스키마를 분리해 해결했습니다.
- **낙관적 잠금이 항상 400**: `z.string().datetime()`은 `Z` 표기만 허용하는데 Postgres `timestamptz`는 오프셋(`+00:00`)으로 옵니다. `z.iso.datetime({ offset: true })`로 교체했습니다.
- **카드 순서가 무너짐**: 중간값 삽입 방식은 간격이 매번 반으로 줄어서, 같은 자리에 50번쯤 끼워 넣으면 double 정밀도 한계로 순서가 무작위가 됩니다. 간격이 좁아지면 컬럼 전체에 번호를 다시 매기는 폴백을 넣었습니다.
- **`__NEXT_DATA__`를 정규식으로 못 찾음**: 원티드는 그 `<script>` 태그에 `crossorigin="anonymous"`가 붙어 있어 `<script id="__NEXT_DATA__">`를 그대로 찾는 패턴이 빗나갑니다. 파서가 정규식 대신 Cheerio의 id 선택자를 쓰는 이유입니다.
- **섹션 본문의 들여쓰기가 사라짐**: 섹션을 블록으로 나눌 때 `trim()`을 쓰는 바람에 첫 줄의 들여쓰기가 지워졌습니다. 앞뒤의 빈 줄만 걷어내도록 고쳤습니다. 문단도 `whitespace-pre-line`이 아니라 `pre-wrap`으로 그립니다 — 공고 본문에서 공백은 의미입니다.
- **리멤버 마감일이 하루 늦게 보임**: `endsAt`은 마감 *시각*이라 `2027-01-01T00:00+09:00`이면 지원 가능한 마지막 날은 2026-12-31입니다. 날짜만 저장하는 컬럼에 그대로 넣으면 하루 늦은 마감일이 됩니다. 한국 시간 기준 1초를 뺀 날짜를 씁니다(정각이 아닌 시각은 같은 날에 머뭅니다).
- **본문 텍스트를 뽑으니 JSON-LD가 사라짐**: `<script>` 태그를 지우는 과정에서 JSON-LD까지 함께 지워져 1단계 파싱이 항상 실패하고 있었습니다. 2단계로 넘어가 값은 채워졌기에 화면은 멀쩡했고, LLM 호출 비용만 조용히 나가고 있었습니다.
- **비율의 분모가 0일 때**: `0%`로 찍으면 "계산 불가"와 "전부 떨어짐"이 같은 화면이 됩니다. `number | null`로 두고 `null`은 `—`로 표시합니다.
- **서버 전용 코드가 클라이언트 번들에 포함됨**: `publicEnv`와 `serverEnv`를 한 파일에 두고 주석으로만 경계를 지켰더니, 클라이언트가 `publicEnv`를 import하는 순간 모듈 전체가 번들에 실렸습니다(프로덕션 청크에서 `ANTHROPIC_API_KEY` 스키마 문자열이 발견됐고, 키 값 자체는 없었습니다). 파일을 분리하고 `import "server-only"`로 빌드 타임에 막았습니다.
- **매직링크 배포 함정**: 내장 메일은 시간당 2통이며, Resend SMTP는 사용자명이 이메일이 아니라 `resend` 고정입니다.
- **메일 인증 자체가 방문자에게 장벽**: 그래서 매직링크는 본인용으로 남기고, 서버 전용 비밀번호로 세션을 만드는 데모 계정 경로를 따로 뒀습니다(JS 없는 `<form method="post">`, RLS로 데이터 분리).
- **로그인·로그아웃 직후 405**: `NextResponse.redirect`의 기본값은 307이고, 307은 메서드를 유지하라는 뜻이라 브라우저가 목적지로 POST를 다시 보냅니다. 페이지 라우트에는 POST 핸들러가 없어 405가 납니다. 세션 쿠키는 이미 발급된 뒤라 마지막 이동에서만 깨집니다. POST 처리 후 화면으로 보낼 때는 303(See Other)을 써야 합니다.

## 주차별 개발 계획

| 주차  | 내용                                                             | 상태 |
| ----- | ---------------------------------------------------------------- | ---- |
| 1주차 | 프로젝트 세팅, DB 스키마 설계, Supabase Auth 연동, 기본 CRUD     | ✅   |
| 2주차 | 칸반보드 UI, dnd-kit 드래그앤드롭, 낙관적 업데이트 구현          | ✅   |
| 3주차 | URL 파싱 폴백 체인(사이트 파서/JSON-LD/OG → LLM), 스킬 매칭 로직 | ✅   |
| 4주차 | 대시보드/통계 화면, 배포, 문서화, 버그 수정 및 디자인 다듬기     | ✅   |

## 실행 방법

```bash
npm install
cp .env.example .env.local
# NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, ANTHROPIC_API_KEY 입력
# supabase/migrations/의 SQL을 Supabase SQL Editor에서 실행
npm run dev
```

```bash
npm test          # Vitest — 파싱 폴백·위치 계산·통계 등 순수 로직과 보드 동작
npm run typecheck
npm run lint
```

**데모 계정(선택)**: Supabase에서 유저를 만들고 `.env.local`에 `DEMO_EMAIL`/`DEMO_PASSWORD`를 넣습니다. 비밀번호가 브라우저 번들에 박히므로 `NEXT_PUBLIC_`을 붙이면 안 됩니다. 예시 데이터는 [supabase/seeds/demo.sql](supabase/seeds/demo.sql)로 넣습니다.

## 배포 (Vercel)

1. GitHub 저장소를 Vercel에 임포트(Next.js 프리셋 그대로)
2. 환경변수 설정(`.env.example`과 같은 이름으로)
3. Supabase > Authentication > URL Configuration에 배포 주소 등록. Redirect URLs에는 `https://<도메인>/**`를 넣습니다 (`https://*.vercel.app/**`는 남의 Vercel 프로젝트까지 허용하므로 쓰지 않습니다)
4. **커스텀 SMTP 연결** — 내장 메일은 시간당 2통이라 배포용으로 쓸 수 없습니다
5. 새 Supabase 프로젝트라면 마이그레이션 SQL 실행

## 라이선스

MIT
