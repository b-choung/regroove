-- 0002_parse_telemetry.sql
-- 파싱 폴백 체인이 어느 단계에서 끝났는지, 얼마나 걸렸는지 기록한다.
-- 목적: 단계별 성공률과 처리 시간을 쿼리 한 번으로 확인하는 것. (README "측정")
--
-- job_postings.parse_method : 저장까지 간 공고가 어느 단계에서 채워졌나
-- parse_attempts            : 저장 여부와 무관하게 파싱을 시도한 기록
--
-- 둘을 모두 두는 이유는 두 질문이 다르기 때문이다. job_postings만 보면
-- "파싱이 너무 안 돼서 사용자가 저장을 포기한" 경우가 통계에서 통째로 사라지는데,
-- 그게 바로 가장 알고 싶은 실패다.

-- ---------------------------------------------------------------------------
-- job_postings 측정 컬럼
-- ---------------------------------------------------------------------------

-- enum이 아니라 text + check를 쓴다. (job_status/job_source와 다른 선택이라 이유를 남긴다)
--   1. `alter type ... add value`로 추가한 enum 값은 같은 트랜잭션 안에서 쓸 수 없다.
--      나중에 사이트별 파서를 1단계 앞에 추가하면서 백필까지 하려면
--      마이그레이션 파일을 둘로 쪼개야 한다. check는 한 파일에서 끝난다.
--   2. enum은 값 삭제·이름 변경 DDL이 없다. 새 타입을 만들고 캐스팅하고 드롭해야 한다.
--   3. status/source는 도메인 개념이고 parse_method는 측정 메타데이터다.
--      파서를 늘릴 때마다 바뀔 것을 전제로 만든 컬럼이라 성질이 다르다.
alter table public.job_postings
  add column parse_method text,
  add column parse_duration_ms integer,
  add column parse_failed_reason text;

comment on column public.job_postings.parse_method is
  '공고를 채운 단계. jsonld/og/llm은 자동, manual_after_fail은 자동 실패 후 수동 입력, manual_direct는 URL 없이 처음부터 수동.';
comment on column public.job_postings.parse_duration_ms is
  'URL을 받은 시점부터 파싱 결과가 나올 때까지(서버 측정). manual_direct는 null.';
comment on column public.job_postings.parse_failed_reason is
  '자동 추출이 끝까지 실패한 사유. manual_after_fail일 때만 채워진다.';

-- check는 null을 unknown으로 평가해 통과시키므로 "아직 모름"을 따로 처리할 필요가 없다.
alter table public.job_postings
  add constraint job_postings_parse_method_check check (
    parse_method in ('jsonld', 'og', 'llm', 'manual_after_fail', 'manual_direct')
  ),
  add constraint job_postings_parse_duration_ms_check check (
    parse_duration_ms >= 0
  ),
  add constraint job_postings_parse_failed_reason_check check (
    parse_failed_reason in (
      'fetch_failed', 'llm_not_configured', 'llm_failed', 'llm_empty'
    )
  );

-- ---------------------------------------------------------------------------
-- 기존 데이터 백필
-- ---------------------------------------------------------------------------
-- url이 없으면서 source='manual'인 행만 manual_direct로 본다.
-- `source='manual'`만으로 가르면 안 된다 — detectSource()는 모르는 사이트의
-- URL에도 'manual'을 돌려주므로(lib/parsing/source.ts), 파싱해서 저장한 공고도
-- source가 'manual'일 수 있다.
update public.job_postings
   set parse_method = 'manual_direct'
 where source = 'manual'
   and url is null;

-- 나머지 행은 null로 남긴다.
-- 이 기능 이전에 저장된 공고라 어느 단계에서 채워졌는지 기록 자체가 없다.
-- source가 있으니 'og'쯤으로 추정해 채울 수도 있지만, 그러면 측정값이 추측과
-- 섞여 성공률 숫자를 믿을 수 없게 된다. "모름"을 모름으로 두는 편이 낫다.
-- README의 측정 쿼리는 이 null을 '미측정'으로 따로 집계한다.

-- ---------------------------------------------------------------------------
-- parse_attempts
-- ---------------------------------------------------------------------------
-- 측정값은 POST /api/parse에서 만들어지는데 INSERT는 그다음 요청인
-- POST /api/job-postings에서 일어난다. 그 사이를 클라이언트가 값으로 나르면
-- 서버가 클라이언트가 보낸 숫자를 그대로 믿는 꼴이 된다. 그래서 값은 서버가
-- 여기에 적어두고, 클라이언트는 id만 들고 다닌다. (id를 바꿔치기해도 RLS와
-- user_id 때문에 자기 시도만 가리킬 수 있고, 값 자체는 손댈 수 없다)
create table public.parse_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- 저장 요청의 url과 대조한다. 다르면 사용자가 폼에서 URL을 갈아끼운 것이므로
  -- 이 시도를 그 공고의 측정값으로 쓰면 안 된다.
  url text not null,
  source public.job_source not null,
  -- 체인이 멈춘 단계. job_postings.parse_method와 달리 'manual' 하나로 둔다.
  -- 수동 입력 두 종류(after_fail/direct)는 저장 시점에야 갈리기 때문이다.
  method text not null,
  duration_ms integer not null,
  failed_reason text,
  created_at timestamptz not null default now(),

  constraint parse_attempts_method_check check (
    method in ('jsonld', 'og', 'llm', 'manual')
  ),
  constraint parse_attempts_duration_ms_check check (duration_ms >= 0),
  constraint parse_attempts_failed_reason_check check (
    failed_reason in (
      'fetch_failed', 'llm_not_configured', 'llm_failed', 'llm_empty'
    )
  )
);

create index parse_attempts_user_created_idx
  on public.parse_attempts (user_id, created_at desc);

alter table public.parse_attempts enable row level security;

create policy "parse_attempts owner full access"
  on public.parse_attempts
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
