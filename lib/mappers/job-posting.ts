import type {
  JobPostingRow,
  NoteRow,
  UserSkillProfileRow,
} from "@/types/database";
import type { ParseTelemetry } from "@/lib/job-postings/parse-telemetry";
import type {
  JobPosting,
  JobPostingInput,
  Note,
  UserSkillProfile,
  UserSkillProfileInput,
} from "@/types/job-posting";

/** DB row(snake_case) → 도메인 객체(camelCase) */
export function toJobPosting(row: JobPostingRow): JobPosting {
  return {
    id: row.id,
    userId: row.user_id,
    url: row.url,
    company: row.company,
    title: row.title,
    deadline: row.deadline,
    isRolling: row.is_rolling,
    requiredSkills: row.required_skills,
    status: row.status,
    source: row.source,
    rawContent: row.raw_content,
    position: row.position,
    parseMethod: row.parse_method,
    parseDurationMs: row.parse_duration_ms,
    parseFailedReason: row.parse_failed_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * 도메인 입력 → DB insert payload.
 *
 * 측정값(telemetry)은 input과 분리해서 받는다. input은 클라이언트가 보낸 폼
 * 내용이고 telemetry는 서버가 parse_attempts에서 읽어온 값이라, 한 객체로
 * 합쳐두면 "어디까지가 클라이언트 말인지"가 호출부에서 안 보인다.
 */
export function toJobPostingInsert(
  input: JobPostingInput,
  userId: string,
  position: number,
  telemetry: ParseTelemetry,
): Omit<JobPostingRow, "id" | "created_at" | "updated_at"> {
  return {
    user_id: userId,
    url: input.url,
    company: input.company,
    title: input.title,
    deadline: input.deadline,
    is_rolling: input.isRolling,
    required_skills: input.requiredSkills,
    status: input.status,
    source: input.source,
    raw_content: input.rawContent,
    position,
    parse_method: telemetry.method,
    parse_duration_ms: telemetry.durationMs,
    parse_failed_reason: telemetry.failedReason,
  };
}

/**
 * 도메인 부분 업데이트 → DB update payload.
 * undefined인 필드는 payload에서 제외해 불필요한 컬럼 덮어쓰기를 막는다.
 */
export function toJobPostingUpdate(
  patch: Partial<JobPostingInput> & { position?: number },
): Partial<JobPostingRow> {
  const row: Partial<JobPostingRow> = {};
  if (patch.url !== undefined) row.url = patch.url;
  if (patch.company !== undefined) row.company = patch.company;
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.deadline !== undefined) row.deadline = patch.deadline;
  if (patch.isRolling !== undefined) row.is_rolling = patch.isRolling;
  if (patch.requiredSkills !== undefined)
    row.required_skills = patch.requiredSkills;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.source !== undefined) row.source = patch.source;
  if (patch.rawContent !== undefined) row.raw_content = patch.rawContent;
  if (patch.position !== undefined) row.position = patch.position;
  return row;
}

export function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    jobPostingId: row.job_posting_id,
    content: row.content,
    createdAt: row.created_at,
  };
}

/** 도메인 입력 → DB upsert payload (사용자당 1행) */
export function toUserSkillProfileUpsert(
  input: UserSkillProfileInput,
  userId: string,
): Omit<UserSkillProfileRow, "created_at" | "updated_at"> {
  return {
    user_id: userId,
    skills: input.skills,
    experience_years: input.experienceYears,
  };
}

export function toUserSkillProfile(row: UserSkillProfileRow): UserSkillProfile {
  return {
    userId: row.user_id,
    skills: row.skills,
    experienceYears: Number(row.experience_years),
  };
}
