"use client";

import { useState } from "react";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  JOB_SOURCES,
  JOB_SOURCE_LABELS,
  JOB_STATUS_LABELS,
  KANBAN_COLUMNS,
  jobPostingInputSchema,
  type JobPosting,
  type JobPostingInput,
  type JobSource,
  type JobStatus,
} from "@/types/job-posting";

/**
 * 공고 입력 폼.
 *
 * 폼은 문자열만 다루고(빈 문자열 = 미입력), 도메인 값 변환과 검증은
 * jobPostingInputSchema 한 곳에서 처리한다. 서버 API도 같은 스키마로
 * 검증하므로 클라이언트/서버 규칙이 갈라지지 않는다.
 */

export interface JobPostingFormValues {
  url: string;
  company: string;
  title: string;
  deadline: string;
  /** 상시채용. 마감일을 채우면 자동으로 꺼진다(둘은 배타적이다). */
  isRolling: boolean;
  /** 쉼표로 구분한 기술스택. 3주차 자동 추출 결과도 같은 칸에 채운다. */
  requiredSkills: string;
  status: JobStatus;
  source: JobSource;
  rawContent: string;
}

export function toFormValues(jobPosting?: JobPosting): JobPostingFormValues {
  return {
    url: jobPosting?.url ?? "",
    company: jobPosting?.company ?? "",
    title: jobPosting?.title ?? "",
    deadline: jobPosting?.deadline ?? "",
    isRolling: jobPosting?.isRolling ?? false,
    requiredSkills: jobPosting?.requiredSkills.join(", ") ?? "",
    status: jobPosting?.status ?? "interested",
    source: jobPosting?.source ?? "manual",
    rawContent: jobPosting?.rawContent ?? "",
  };
}

function toInput(values: JobPostingFormValues) {
  return {
    url: values.url.trim() || null,
    company: values.company.trim(),
    title: values.title.trim(),
    deadline: values.deadline.trim() || null,
    isRolling: values.isRolling,
    requiredSkills: values.requiredSkills
      .split(",")
      .map((skill) => skill.trim())
      .filter(Boolean),
    status: values.status,
    source: values.source,
    rawContent: values.rawContent.trim() || null,
  };
}

interface JobPostingFormProps {
  /** 다이얼로그 푸터의 제출 버튼이 form 밖에 있어서 id로 연결한다. */
  formId: string;
  /**
   * 입력값은 부모가 들고 있는다(controlled).
   *
   * 폼이 자체 state를 쥐고 있으면, URL 파싱 결과를 채우려는 부모가 사용자의
   * 진행 중인 입력을 볼 수 없어 그대로 날려버린다. 실제로 그렇게 한 번 깨졌다.
   */
  values: JobPostingFormValues;
  onChange: (values: JobPostingFormValues) => void;
  /** 서버가 돌려준 필드별 에러(invalid_request). */
  serverFieldErrors?: Record<string, string[]>;
  onSubmit: (input: JobPostingInput) => void;
}

export function JobPostingForm({
  formId,
  values,
  onChange,
  serverFieldErrors,
  onSubmit,
}: JobPostingFormProps) {
  // 검증 결과는 폼의 관심사라 그대로 안에 둔다.
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  function update<K extends keyof JobPostingFormValues>(
    key: K,
    value: JobPostingFormValues[K],
  ) {
    onChange({ ...values, [key]: value });
  }

  /**
   * 마감일을 채우면 상시채용 체크를 함께 끈다.
   *
   * 스키마도 같은 정리를 하지만(clearRollingWhenDated), 그쪽은 제출 시점이라
   * 그때까지 "마감일 2월 3일 + 상시채용 체크됨"이 화면에 남아 사용자를 헷갈리게 한다.
   */
  function updateDeadline(deadline: string) {
    onChange({
      ...values,
      deadline,
      isRolling: deadline.trim() ? false : values.isRolling,
    });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = jobPostingInputSchema.safeParse(toInput(values));
    if (!result.success) {
      setErrors(z.flattenError(result.error).fieldErrors as typeof errors);
      return;
    }

    setErrors({});
    onSubmit(result.data);
  }

  /** 마감일이 있으면 상시채용은 성립하지 않는다. (DB check 제약과 같은 규칙) */
  const hasDeadline = values.deadline.trim() !== "";

  const fieldError = (key: keyof JobPostingFormValues) =>
    errors[key]?.[0] ?? serverFieldErrors?.[key]?.[0];

  const fieldId = (key: keyof JobPostingFormValues) => `${formId}-${key}`;

  return (
    // noValidate: type="url"/type="date"의 브라우저 기본 검증이 제출을 먼저 막으면
    // 우리 zod 메시지가 뜰 기회가 없다. 입력 타입은 모바일 키보드용으로만 남기고
    // 검증 메시지는 스키마 한 곳에서 관리한다.
    <form id={formId} onSubmit={handleSubmit} className="space-y-5" noValidate>
      <Field
        id={fieldId("company")}
        label="회사명"
        error={fieldError("company")}
      >
        <Input
          id={fieldId("company")}
          value={values.company}
          onChange={(event) => update("company", event.target.value)}
          placeholder="가나다컴퍼니"
          autoFocus
        />
      </Field>

      <Field
        id={fieldId("title")}
        label="공고 제목"
        error={fieldError("title")}
      >
        <Input
          id={fieldId("title")}
          value={values.title}
          onChange={(event) => update("title", event.target.value)}
          placeholder="프론트엔드 개발자"
        />
      </Field>

      <Field
        id={fieldId("url")}
        label="공고 URL"
        error={fieldError("url")}
        optional
      >
        <Input
          id={fieldId("url")}
          type="url"
          value={values.url}
          onChange={(event) => update("url", event.target.value)}
          placeholder="https://www.wanted.co.kr/wd/12345"
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field
          id={fieldId("deadline")}
          label="마감일"
          error={fieldError("deadline")}
          optional
        >
          <Input
            id={fieldId("deadline")}
            type="date"
            value={values.deadline}
            onChange={(event) => updateDeadline(event.target.value)}
          />
        </Field>

        <Field id={fieldId("source")} label="출처" error={fieldError("source")}>
          <Select
            items={JOB_SOURCE_LABELS}
            value={values.source}
            onValueChange={(value) => update("source", value as JobSource)}
          >
            <SelectTrigger id={fieldId("source")} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {JOB_SOURCES.map((source) => (
                <SelectItem key={source} value={source}>
                  {JOB_SOURCE_LABELS[source]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {/*
        shadcn Checkbox를 들이지 않고 네이티브 input을 쓴다. 체크박스 하나 때문에
        컴포넌트를 추가할 이유가 없고, label로 감싸면 접근성도 기본으로 따라온다.
      */}
      <label
        className={cn(
          "flex w-fit items-center gap-2 text-body",
          hasDeadline && "text-muted-foreground",
        )}
      >
        <input
          id={fieldId("isRolling")}
          type="checkbox"
          className="size-4 accent-primary"
          checked={values.isRolling}
          disabled={hasDeadline}
          onChange={(event) => update("isRolling", event.target.checked)}
        />
        상시채용
      </label>

      <Field
        id={fieldId("status")}
        label="진행 상태"
        error={fieldError("status")}
      >
        <Select
          items={JOB_STATUS_LABELS}
          value={values.status}
          onValueChange={(value) => update("status", value as JobStatus)}
        >
          <SelectTrigger id={fieldId("status")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {KANBAN_COLUMNS.map((column) => (
              <SelectItem key={column.status} value={column.status}>
                {column.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field
        id={fieldId("requiredSkills")}
        label="기술스택"
        error={fieldError("requiredSkills")}
        hint="쉼표로 구분 (예: TypeScript, React, Next.js)"
        optional
      >
        <Input
          id={fieldId("requiredSkills")}
          value={values.requiredSkills}
          onChange={(event) => update("requiredSkills", event.target.value)}
          placeholder="TypeScript, React"
        />
      </Field>

      {/*
        원문은 읽기 좋은 형태로 아래 JobPostingContent가 따로 보여준다. 여기 칸은
        고쳐야 할 때만 열면 되는데, 수천 자짜리 textarea가 펼쳐져 있으면 저장
        버튼까지 한참 스크롤해야 한다. details는 상태 관리 없이 네이티브로 접힌다.
      */}
      <details>
        <summary className="cursor-pointer text-caption text-muted-foreground hover:text-foreground">
          공고 원문 / 메모 직접 고치기
        </summary>
        <div className="mt-2">
          <Field
            id={fieldId("rawContent")}
            label="공고 원문 / 메모"
            error={fieldError("rawContent")}
            hint="자동 파싱이 실패하면 원문을 붙여 두면 스킬 추출에 쓴다."
            optional
          >
            <Textarea
              id={fieldId("rawContent")}
              value={values.rawContent}
              onChange={(event) => update("rawContent", event.target.value)}
              rows={4}
            />
          </Field>
        </div>
      </details>
    </form>
  );
}

interface FieldProps {
  /** label과 입력 요소를 잇는 id. 스크린리더와 테스트가 모두 이 연결에 의존한다. */
  id: string;
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  children: React.ReactNode;
}

function Field({ id, label, error, hint, optional, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="gap-1.5">
        {label}
        {optional && (
          <span className="text-caption font-normal text-muted-foreground">
            (선택)
          </span>
        )}
      </Label>
      {children}
      {error ? (
        <p className="text-caption text-destructive">{error}</p>
      ) : (
        hint && <p className="text-caption text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}
