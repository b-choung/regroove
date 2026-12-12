import { NextResponse, type NextRequest } from "next/server";
import { internalError, parseJsonBody, requireUser } from "@/lib/api/http";
import { recordParseAttempt } from "@/lib/parse-attempts/repository";
import { parsePastedText } from "@/lib/parsing/parse-pasted-text";
import { createClient } from "@/lib/supabase/server";
import { parseTextRequestSchema, type ParseResponse } from "@/types/parsing";

/**
 * 붙여넣은 공고 본문에서 정보 추출.
 *
 * /api/parse와 달리 어떤 사이트에도 요청을 보내지 않는다. 받은 텍스트만 쓴다.
 * 그래도 로그인 사용자만 호출할 수 있게 막는 이유는, 여기서 Claude를 부르기
 * 때문이다 — 공개해 두면 남이 우리 API 키로 모델을 쓰는 창구가 된다.
 *
 * 추출 실패도 200으로 돌려준다. 사용자 입장에서는 "자동으로 못 채웠으니 직접
 * 입력" 상태이고, 붙여넣은 원문은 그대로 돌려줘서 입력을 잃지 않게 한다.
 */
export async function POST(request: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;

  const body = await parseJsonBody(request, parseTextRequestSchema);
  if (body.response) return body.response;

  try {
    const outcome = await parsePastedText(body.data);
    const client = await createClient();
    const parseId = await recordParseAttempt(client, user.id, outcome);

    return NextResponse.json<ParseResponse>({
      parsed: outcome.result,
      parseId,
    });
  } catch (error) {
    return internalError("POST /api/parse-text", error);
  }
}
