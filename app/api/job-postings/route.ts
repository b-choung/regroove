import { NextResponse, type NextRequest } from "next/server";
import {
  apiError,
  internalError,
  parseJsonBody,
  requireUser,
} from "@/lib/api/http";
import {
  DuplicateUrlError,
  RollingWithDeadlineError,
  createJobPosting,
  listJobPostings,
} from "@/lib/job-postings/repository";
import {
  MANUAL_DIRECT,
  toParseTelemetry,
} from "@/lib/job-postings/parse-telemetry";
import { toJobPosting } from "@/lib/mappers/job-posting";
import { findParseAttempt } from "@/lib/parse-attempts/repository";
import { createClient } from "@/lib/supabase/server";
import { jobPostingCreateSchema } from "@/types/job-posting";

/** 로그인 사용자의 공고 전체 목록. 컬럼별 그룹핑은 클라이언트가 한다. */
export async function GET() {
  const { user, response } = await requireUser();
  if (response) return response;

  try {
    const client = await createClient();
    const rows = await listJobPostings(client, user.id);
    return NextResponse.json({ jobPostings: rows.map(toJobPosting) });
  } catch (error) {
    return internalError("GET /api/job-postings", error);
  }
}

export async function POST(request: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;

  const body = await parseJsonBody(request, jobPostingCreateSchema);
  if (body.response) return body.response;

  const { parseId, ...input } = body.data;

  try {
    const client = await createClient();
    // 측정값은 클라이언트가 보낸 숫자가 아니라 서버가 적어둔 기록에서 읽는다.
    const attempt = parseId ? await findParseAttempt(client, parseId) : null;
    const telemetry = parseId
      ? toParseTelemetry(attempt, input.url)
      : MANUAL_DIRECT;
    const row = await createJobPosting(client, user.id, input, telemetry);
    return NextResponse.json(
      { jobPosting: toJobPosting(row) },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof DuplicateUrlError) {
      return apiError(409, "duplicate_url", error.message);
    }
    if (error instanceof RollingWithDeadlineError) {
      return apiError(422, "invalid_request", error.message);
    }
    return internalError("POST /api/job-postings", error);
  }
}
