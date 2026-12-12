"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  JobPostingForm,
  toFormValues,
  type JobPostingFormValues,
} from "@/components/job-posting/job-posting-form";
import { ParseNotice } from "@/components/job-posting/parse-notice";
import { TextImport } from "@/components/job-posting/text-import";
import { UrlImport } from "@/components/job-posting/url-import";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCreateJobPosting } from "@/hooks/use-job-postings";
import { isApiError } from "@/lib/api/errors";
import { useUiStore } from "@/stores/ui-store";
import type { JobPostingInput } from "@/types/job-posting";
import type { ParsedJobPosting, ParseResponse } from "@/types/parsing";

const FORM_ID = "create-job-posting-form";

export function CreateJobPostingDialog() {
  const isOpen = useUiStore((state) => state.isCreateDialogOpen);
  const closeDialog = useUiStore((state) => state.closeCreateDialog);
  const { mutate, isPending, error, reset } = useCreateJobPosting();

  const [values, setValues] = useState<JobPostingFormValues>(toFormValues);
  const [parsed, setParsed] = useState<ParsedJobPosting | null>(null);
  /**
   * 직전 파싱 시도의 id. 저장할 때 함께 보내면 서버가 어느 단계에서 채워졌는지
   * 기록한다. 파싱이 실패해 사용자가 직접 채워 넣은 경우도 이 id가 있어야
   * manual_direct가 아니라 manual_after_fail로 남는다.
   */
  const [parseId, setParseId] = useState<string | null>(null);
  /** 지원하지 않는 사이트 URL. 값이 있으면 붙여넣기 입력을 열어 채워 둔다. */
  const [unsupportedUrl, setUnsupportedUrl] = useState<string | null>(null);

  function handleOpenChange(open: boolean) {
    if (open) return;
    closeDialog();
    reset();
    setValues(toFormValues());
    setParsed(null);
    setParseId(null);
    setUnsupportedUrl(null);
  }

  /** 자동으로 채운 값만 덮어쓰고, 사용자가 이미 입력한 값은 남긴다. */
  function handleImported({ parsed: result, parseId: id }: ParseResponse) {
    setValues((previous) => {
      const deadline = result.deadline ?? previous.deadline;

      return {
        ...previous,
        // 붙여넣기 등록은 URL이 없을 수 있다. 그때 사용자가 적어 둔 값을 지우지 않는다.
        url: result.url ?? previous.url,
        title: result.title ?? previous.title,
        company: result.company ?? previous.company,
        deadline,
        // 사용자가 먼저 적어 둔 마감일이 남아 있으면 상시채용이 될 수 없다.
        // (스키마도 같은 정리를 하지만, 그전까지 화면에 모순된 상태가 보인다)
        isRolling: deadline ? false : result.isRolling,
        requiredSkills:
          result.requiredSkills.length > 0
            ? result.requiredSkills.join(", ")
            : previous.requiredSkills,
        source: result.source,
        rawContent: result.rawContent ?? previous.rawContent,
      };
    });
    setParsed(result);
    setParseId(id);
  }

  function handleSubmit(input: JobPostingInput) {
    mutate(
      { ...input, parseId: parseId ?? undefined },
      {
        onSuccess: () => handleOpenChange(false),
        onError: (mutationError) => {
          // 필드 에러(invalid_request)는 폼 안에 인라인으로 보여주므로 토스트를 띄우지 않는다.
          if (isApiError(mutationError) && mutationError.fields) return;
          toast.error("공고를 추가하지 못했습니다.", {
            description: mutationError.message,
          });
        },
      },
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>공고 추가</DialogTitle>
          <DialogDescription>
            URL이나 공고 내용을 붙여넣어 자동으로 채우거나, 직접 입력해
            저장합니다.
          </DialogDescription>
        </DialogHeader>

        <UrlImport
          onImported={handleImported}
          onUnsupported={setUnsupportedUrl}
        />
        <TextImport openWithUrl={unsupportedUrl} onImported={handleImported} />
        {parsed && <ParseNotice parsed={parsed} />}

        <JobPostingForm
          formId={FORM_ID}
          values={values}
          onChange={setValues}
          serverFieldErrors={isApiError(error) ? error.fields : undefined}
          onSubmit={handleSubmit}
        />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
          >
            취소
          </Button>
          <Button type="submit" form={FORM_ID} disabled={isPending}>
            {isPending ? "저장 중..." : "저장"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
