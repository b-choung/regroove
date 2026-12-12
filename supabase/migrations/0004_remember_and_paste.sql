-- 0004_remember_and_paste.sql
-- 지원 사이트 교체(리멤버 추가) + 붙여넣기 등록 경로 + 상시채용 구분.
--
-- 한 파일로 두는 이유: enum에 추가한 값을 같은 트랜잭션에서 쓰지 못하는 제약
-- (0002 주석 참고)은 백필이 있을 때만 문제가 된다. 여기엔 백필이 없다.
--
-- 사람인·잡플래닛은 job_source에서 지우지 않는다. 기존 행이 그 값을 쓰고 있고
-- enum은 값 삭제 DDL이 없어 타입을 새로 만들어 캐스팅해야 하기 때문이다.
-- 자동 파싱 대상에서 빼는 일은 코드(lib/parsing/source.ts)에서만 한다.

alter type public.job_source add value if not exists 'remember';

-- ---------------------------------------------------------------------------
-- 상시채용
-- ---------------------------------------------------------------------------
-- deadline is null 하나로는 "마감일이 없는 공고(상시채용)"와 "파싱이 마감일을
-- 못 찾음"이 구분되지 않는다. 원티드는 공고 대부분이 상시채용이라 이 둘이
-- 섞이면 카드에서 마감일이 비는 이유를 영영 알 수 없다.
alter table public.job_postings
  add column is_rolling boolean not null default false;

comment on column public.job_postings.is_rolling is
  '상시채용 여부. 사이트가 마감일 없음을 명시했거나 사용자가 직접 체크한 경우만 true. 파싱 실패로 비어 있는 것과 구분한다.';

-- 마감일이 있으면서 동시에 상시채용일 수는 없다.
-- 앱에서도 같은 규칙을 지키지만(마감일을 넣으면 is_rolling이 꺼진다),
-- API를 직접 호출하는 경로가 있어 DB에서도 막는다.
alter table public.job_postings
  add constraint job_postings_is_rolling_check check (
    is_rolling = false or deadline is null
  );

-- ---------------------------------------------------------------------------
-- 새 파싱 단계: site / paste
-- ---------------------------------------------------------------------------
-- site : 사이트 전용 파서가 페이지 안의 구조화 데이터(__NEXT_DATA__ 등)에서 직접
--        읽어냄. 폴백 체인에서 JSON-LD보다 앞선다.
-- paste: 사용자가 붙여넣은 본문만으로 추출. 외부 사이트에 요청하지 않는다.
--
-- llm으로 뭉뚱그리지 않는 이유는 측정 때문이다. 셋은 비용과 실패 원인이 서로
-- 다르다 - site는 공짜고 사이트 개편에 깨지며, paste는 LLM 비용이 들지만
-- 네트워크 실패가 없다.
alter table public.job_postings
  drop constraint job_postings_parse_method_check,
  add constraint job_postings_parse_method_check check (
    parse_method in (
      'site', 'jsonld', 'og', 'llm', 'paste',
      'manual_after_fail', 'manual_direct'
    )
  );

alter table public.parse_attempts
  drop constraint parse_attempts_method_check,
  add constraint parse_attempts_method_check check (
    method in ('site', 'jsonld', 'og', 'llm', 'paste', 'manual')
  );

-- 붙여넣기는 공고 URL이 선택 입력이라 기록에 url이 없을 수 있다.
alter table public.parse_attempts
  alter column url drop not null;

comment on column public.parse_attempts.url is
  '파싱을 시도한 URL. 붙여넣기 등록(method=paste)은 URL 없이도 가능해 null일 수 있다.';

-- ---------------------------------------------------------------------------
-- parse_attempts.metadata_method
-- ---------------------------------------------------------------------------
-- 0003에서 ('jsonld', 'og')만 허용하게 만든 제약이다. 사이트 전용 파서도
-- 1단계이므로 'site'를 넣지 않으면, 원티드·리멤버 파싱 기록이 전부 insert에서
-- 막힌다. (recordParseAttempt가 diagnostics.metadataMethod를 그대로 적는다)
--
-- 'paste'는 넣지 않는다. 붙여넣기는 1단계(구조화 메타데이터) 자체를 거치지
-- 않아서 metadata_method가 null이다. 여기에 값을 넣는 순간 "1단계가 뭘 해냈나"를
-- 묻는 컬럼에 1단계를 거치지도 않은 경로가 섞인다.
alter table public.parse_attempts
  drop constraint parse_attempts_metadata_method_check,
  add constraint parse_attempts_metadata_method_check check (
    metadata_method in ('site', 'jsonld', 'og')
  );

comment on column public.parse_attempts.metadata_method is
  '1단계(사이트 전용 파서/JSON-LD/OG) 결과. 아무것도 못 찾았거나 1단계를 거치지 않았으면(붙여넣기) null.';
