import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, ParseAttemptRow } from "@/types/database";
import type { ParseOutcome } from "@/types/parsing";

/**
 * parse_attempts 데이터 접근 계층.
 *
 * 측정값은 POST /api/parse가 만들고 INSERT는 POST /api/job-postings에서 일어난다.
 * 그 사이를 클라이언트가 값으로 나르면 서버가 클라이언트가 보낸 숫자를 그대로
 * 믿게 되므로, 값은 여기에 적어두고 클라이언트에는 id만 넘긴다.
 *
 * 소유권은 다른 테이블과 마찬가지로 RLS가 담당한다. 남의 시도 id를 들고 와도
 * 0행이 돌아온다.
 */

type Client = SupabaseClient<Database>;

/**
 * 파싱 시도를 기록하고 id를 돌려준다.
 *
 * 실패하면 던지지 않고 null을 돌려준다. 측정은 부가 기능이라, 기록이 안 됐다고
 * 사용자가 공고를 불러오지 못할 이유가 없다.
 */
export async function recordParseAttempt(
  client: Client,
  userId: string,
  outcome: ParseOutcome,
): Promise<string | null> {
  const { data, error } = await client
    .from("parse_attempts")
    .insert({
      user_id: userId,
      url: outcome.result.url,
      source: outcome.result.source,
      // 체인이 멈춘 단계. 수동 입력 두 갈래는 저장 시점에야 갈린다.
      method: outcome.kind === "filled" ? outcome.method : "manual",
      duration_ms: outcome.durationMs,
      failed_reason: outcome.kind === "failed" ? outcome.reason : null,
      metadata_method: outcome.diagnostics.metadataMethod,
      missing_after_metadata: outcome.diagnostics.missingAfterMetadata,
      llm_filled: outcome.diagnostics.llmFilled,
    })
    .select("id")
    .single();

  if (error) {
    console.error("[parsing] 파싱 시도 기록 실패", error);
    return null;
  }
  return data.id;
}

export async function findParseAttempt(
  client: Client,
  id: string,
): Promise<ParseAttemptRow | null> {
  const { data, error } = await client
    .from("parse_attempts")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  return data;
}
