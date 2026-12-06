-- 0003_parse_diagnostics.sql
-- 파싱이 왜 2단계(LLM)까지 내려갔는지, 그래서 LLM이 실제로 무엇을 채웠는지 남긴다.
--
-- 배경: 등록한 공고가 전부 parse_method='llm'으로 기록돼 원인을 볼 수 없었다.
-- 이유가 두 겹이었다.
--
--   게이트 A — 2단계 호출 조건이 "네 필드가 전부 찼는가"인데, OG 경로는
--     deadline과 requiredSkills를 상수(null, '{}')로 반환한다. OG 규격에 그런
--     항목이 없기 때문이다. 그래서 OG까지 간 파싱은 100% 2단계로 내려간다.
--
--   게이트 B — 2단계 라벨이 "LLM이 응답했는가" 기준이라, 전 필드 null인 빈
--     응답이 와도 llm으로 승격됐다. 결과적으로 parse_method='og'는 "OG로
--     충분했다"가 아니라 "Claude 호출이 실패했다"를 뜻하고 있었다.
--
-- 게이트 B는 코드에서 고쳤고(= 라벨 정의 변경, 아래 기준일 참고), 게이트 A를
-- 눈으로 볼 수 있게 진단 컬럼을 여기 추가한다.
--
-- 진단 정보를 job_postings가 아니라 parse_attempts에 두는 이유: 이건 파싱 로그다.
-- 저장까지 가지 않은 시도도 같은 질문의 대상이고, job_postings는 요약으로 둔다.

-- ---------------------------------------------------------------------------
-- 라벨 정의 변경 기준일: 2026-12-06
-- ---------------------------------------------------------------------------
-- 이날 이전 행의 parse_method='llm'은 "2단계를 거쳤다"는 뜻이고,
-- 이후 행은 "2단계가 실제로 필드를 채웠다"는 뜻이다. 의미가 다르므로 섞어서
-- 집계하면 안 된다. 기존 행은 어느 쪽이었는지 복원할 기록이 없어 재계산하지
-- 않고 그대로 둔다. README의 측정 쿼리는 전부 이 날짜 이후만 본다.
--
-- 코드 배포일이 이보다 늦어지면 이 날짜와 README의 날짜를 실제 배포일로
-- 고쳐야 한다. 두 곳이 어긋나면 집계가 조용히 틀어진다.

alter table public.parse_attempts
  -- 1단계가 해낸 것. method가 'llm'으로 덮여도 여기에는 남는다.
  add column metadata_method text,
  -- 1단계가 남긴 빈 필드 = 2단계로 내려간 이유.
  add column missing_after_metadata text[],
  -- 2단계가 실제로 채운 필드. 빈 배열이면 불렀는데 소득이 없었다는 뜻이다.
  -- null은 "기록 이전 행"이라 빈 배열과 구분해야 한다.
  add column llm_filled text[];

comment on column public.parse_attempts.metadata_method is
  '1단계(JSON-LD/OG) 결과. 아무것도 못 찾았으면 null.';
comment on column public.parse_attempts.missing_after_metadata is
  '1단계 후에도 비어 있던 필드. 2단계를 호출한 이유다.';
comment on column public.parse_attempts.llm_filled is
  '2단계가 실제로 채운 필드. 빈 배열 = 호출했지만 소득 없음, null = 이 컬럼 추가 이전 행.';

-- 원소는 types/parsing.ts의 ParsedField를 그대로 쓴다(camelCase).
-- '<@'는 "왼쪽이 오른쪽에 포함되는가"이고, null·빈 배열은 통과한다.
alter table public.parse_attempts
  add constraint parse_attempts_metadata_method_check check (
    metadata_method in ('jsonld', 'og')
  ),
  add constraint parse_attempts_missing_after_metadata_check check (
    missing_after_metadata <@ array['title', 'company', 'deadline', 'requiredSkills']
  ),
  add constraint parse_attempts_llm_filled_check check (
    llm_filled <@ array['title', 'company', 'deadline', 'requiredSkills']
  );
