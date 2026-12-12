/**
 * Supabase 스키마 타입 (snake_case, DB 원본 형태).
 *
 * 지금은 `supabase/migrations/0001_init.sql`을 손으로 옮겨 적은 것이다.
 * 스키마가 바뀌면 아래 명령으로 재생성해 덮어쓰는 것을 권장한다.
 *   npx supabase gen types typescript --project-id <ref> --schema public > types/database.ts
 *
 * 애플리케이션 코드는 이 타입을 직접 쓰지 않고 `types/job-posting.ts`의
 * camelCase 도메인 타입을 사용한다. (변환은 `lib/mappers/`)
 */

export type JobStatusRow =
  | "interested"
  | "applying"
  | "applied"
  | "document_passed"
  | "interview"
  | "result";

/**
 * 공고를 본 사이트. 사람인·잡플래닛·그룹바이는 자동 파싱 대상이 아니지만
 * 출처로는 인식한다. (0005 주석 참고 - 출처와 자동 파싱 지원은 다른 목록이다)
 */
export type JobSourceRow =
  "saramin" | "wanted" | "jobplanet" | "remember" | "groupby" | "manual";

/**
 * 파싱 측정 컬럼은 Postgres enum이 아니라 text + check 제약이다.
 * (이유는 `supabase/migrations/0002_parse_telemetry.sql` 주석 참고)
 * 그래서 `Database["public"]["Enums"]`에는 나타나지 않고, 여기서 리터럴 유니온으로만
 * 좁힌다. DB가 거부하는 값을 타입이 먼저 막아주는 건 동일하다.
 */
export type ParseMethodRow =
  | "site"
  | "jsonld"
  | "og"
  | "llm"
  | "paste"
  | "manual_after_fail"
  | "manual_direct";

export type ParseFailureReasonRow =
  "fetch_failed" | "llm_not_configured" | "llm_failed" | "llm_empty";

/** parse_attempts.method. 수동 입력이 두 갈래로 갈리기 전 단계라 'manual' 하나다. */
export type ParseAttemptMethodRow =
  "site" | "jsonld" | "og" | "llm" | "paste" | "manual";

/** 1단계(사이트 전용 파서 / JSON-LD / OG) 결과. LLM 단계가 없는 값이다. */
export type MetadataMethodRow = "site" | "jsonld" | "og";

/**
 * Row 타입은 interface가 아니라 type alias로 선언한다.
 * TypeScript는 interface에 암시적 인덱스 시그니처를 부여하지 않아서,
 * supabase-js의 `Record<string, unknown>` 제약을 만족하지 못한다.
 * 그러면 Database 전체가 GenericSchema에서 탈락해 테이블 타입이 never로 붕괴한다.
 */
export type JobPostingRow = {
  id: string;
  user_id: string;
  url: string | null;
  company: string;
  title: string;
  deadline: string | null;
  /** 마감일 없음이 확인된 공고. deadline이 null일 때만 true일 수 있다. */
  is_rolling: boolean;
  required_skills: string[];
  status: JobStatusRow;
  source: JobSourceRow;
  raw_content: string | null;
  position: number;
  /** 이 기능 이전에 저장된 행은 null(미측정)이다. */
  parse_method: ParseMethodRow | null;
  parse_duration_ms: number | null;
  parse_failed_reason: ParseFailureReasonRow | null;
  created_at: string;
  updated_at: string;
};

export type ParseAttemptRow = {
  id: string;
  user_id: string;
  /** 붙여넣기 등록(method='paste')은 URL 없이도 가능해 null일 수 있다. */
  url: string | null;
  source: JobSourceRow;
  method: ParseAttemptMethodRow;
  duration_ms: number;
  failed_reason: ParseFailureReasonRow | null;
  /** 1단계가 해낸 것. method가 'llm'으로 덮여도 여기엔 남는다. */
  metadata_method: MetadataMethodRow | null;
  /** 1단계가 남긴 빈 필드 = 2단계를 부른 이유. */
  missing_after_metadata: string[] | null;
  /** 2단계가 채운 필드. 빈 배열 = 소득 없음, null = 진단 컬럼 추가 이전 행. */
  llm_filled: string[] | null;
  created_at: string;
};

export type NoteRow = {
  id: string;
  job_posting_id: string;
  content: string;
  created_at: string;
};

export type UserSkillProfileRow = {
  user_id: string;
  skills: string[];
  experience_years: number;
  created_at: string;
  updated_at: string;
};

export interface Database {
  public: {
    Tables: {
      // `Relationships`는 PostgREST 조인 추론용이라 생략하면 안 된다.
      // 없으면 이 타입이 supabase-js의 GenericSchema 제약을 만족하지 못해
      // 테이블 타입 전체가 never로 붕괴하고, insert/update가 통째로 타입 에러가 난다.
      job_postings: {
        Row: JobPostingRow;
        Insert: Omit<JobPostingRow, "id" | "created_at" | "updated_at"> &
          Partial<Pick<JobPostingRow, "id" | "created_at" | "updated_at">>;
        Update: Partial<JobPostingRow>;
        Relationships: [];
      };
      parse_attempts: {
        Row: ParseAttemptRow;
        Insert: Omit<ParseAttemptRow, "id" | "created_at"> &
          Partial<Pick<ParseAttemptRow, "id" | "created_at">>;
        Update: Partial<ParseAttemptRow>;
        Relationships: [];
      };
      notes: {
        Row: NoteRow;
        Insert: Omit<NoteRow, "id" | "created_at"> &
          Partial<Pick<NoteRow, "id" | "created_at">>;
        Update: Partial<NoteRow>;
        Relationships: [
          {
            foreignKeyName: "notes_job_posting_id_fkey";
            columns: ["job_posting_id"];
            isOneToOne: false;
            referencedRelation: "job_postings";
            referencedColumns: ["id"];
          },
        ];
      };
      user_skill_profiles: {
        Row: UserSkillProfileRow;
        Insert: Omit<UserSkillProfileRow, "created_at" | "updated_at"> &
          Partial<Pick<UserSkillProfileRow, "created_at" | "updated_at">>;
        Update: Partial<UserSkillProfileRow>;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: Record<never, never>;
    Enums: {
      job_status: JobStatusRow;
      job_source: JobSourceRow;
    };
    CompositeTypes: Record<never, never>;
  };
}
