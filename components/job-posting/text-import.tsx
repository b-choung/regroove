"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { ClipboardPasteIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parsePastedText } from "@/lib/api/parsing";
import { RAW_CONTENT_MAX } from "@/types/job-posting";
import { parseTextRequestSchema, type ParseResponse } from "@/types/parsing";

/**
 * 공고 내용 붙여넣기 → 자동 채우기.
 *
 * 자동 파싱이 막힌 사이트(사람인·잡플래닛·그룹바이)와 사내 공고처럼 URL로는
 * 손쓸 수 없는 공고를 등록하는 길이다. 서버는 어떤 사이트에도 접근하지 않고
 * 받은 텍스트만 쓴다.
 *
 * URL 불러오기보다 손이 더 가는 경로라 details로 접어 둔다. 지원하지 않는
 * 사이트 URL을 넣었을 때는 부모가 openWithUrl로 열어 준다.
 */
export function TextImport({
  openWithUrl,
  onImported,
}: {
  /** 값이 들어오면 열면서 URL 칸을 채운다. (지원하지 않는 사이트 안내에서 이어짐) */
  openWithUrl?: string | null;
  onImported: (response: ParseResponse) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  /**
   * null이면 "아직 손대지 않음"이라 openWithUrl이 채운다. 한 번이라도 입력하면
   * 사용자 값이 이긴다. prop을 effect로 state에 복사하면 사용자가 고쳐 둔 값을
   * 덮어쓰는 쪽이 되므로 동기화 대신 파생시킨다.
   */
  const [typedUrl, setTypedUrl] = useState<string | null>(null);
  const url = typedUrl ?? openWithUrl ?? "";

  const { mutate, isPending } = useMutation({
    mutationFn: parsePastedText,
    onSuccess: onImported,
    onError: (mutationError) =>
      toast.error("공고 내용을 읽지 못했습니다.", {
        description: mutationError.message,
      }),
  });

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // 서버와 같은 스키마로 먼저 검증한다. 2만 자를 보내 놓고 거절당하는 것보다
    // 보내기 전에 알려주는 쪽이 낫다. (서버도 같은 스키마로 다시 검증한다)
    const result = parseTextRequestSchema.safeParse({
      text,
      url: url.trim() || null,
    });

    if (!result.success) {
      const { fieldErrors } = z.flattenError(result.error);
      setError(fieldErrors.text?.[0] ?? fieldErrors.url?.[0] ?? null);
      return;
    }

    setError(null);
    mutate(result.data);
  }

  const tooLong = text.length > RAW_CONTENT_MAX;

  return (
    <details open={Boolean(openWithUrl)} className="rounded-md border p-3">
      <summary className="cursor-pointer text-body">공고 내용 붙여넣기</summary>

      {/* 공고 입력 폼과 별개의 form이다. 같은 form 안에 있으면 여기서 엔터를
          쳤을 때 공고가 저장돼 버린다. */}
      <form onSubmit={handleSubmit} className="mt-3 space-y-3" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="import-text">공고 내용</Label>
          <Textarea
            id="import-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="공고 페이지에서 내용을 복사해 붙여넣으세요."
            rows={6}
            disabled={isPending}
          />
          <p
            className={
              tooLong
                ? "text-caption text-destructive"
                : "text-caption text-muted-foreground"
            }
          >
            {text.length.toLocaleString()} / {RAW_CONTENT_MAX.toLocaleString()}
            자
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="import-text-url" className="gap-1.5">
            공고 원문 URL
            <span className="text-caption font-normal text-muted-foreground">
              (선택)
            </span>
          </Label>
          <Input
            id="import-text-url"
            type="url"
            value={url}
            onChange={(event) => setTypedUrl(event.target.value)}
            placeholder="https://www.saramin.co.kr/..."
            disabled={isPending}
          />
          <p className="text-caption text-muted-foreground">
            저장만 하고 페이지를 가져오지는 않습니다.
          </p>
        </div>

        {error && <p className="text-caption text-destructive">{error}</p>}

        <Button type="submit" variant="outline" disabled={isPending}>
          <ClipboardPasteIcon />
          {isPending ? "읽는 중..." : "내용에서 채우기"}
        </Button>
      </form>
    </details>
  );
}
