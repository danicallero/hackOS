"use client";

// #1083

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthFrame } from "@/components/auth/auth-frame";
import { PdfCheck } from "@/components/certificates/pdf-check";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";

/** Accepts the bare code or the link the QR points to. */
function codeFrom(value: string): string {
  const trimmed = value.trim();
  const fromLink = /\/verify\/([^/?#\s]+)/.exec(trimmed)?.[1];
  return fromLink ?? trimmed;
}

// Matches the API's minimum code length.
const MIN_CODE_LENGTH = 16;

export default function VerifyRootPage() {
  const { t } = useLocale();
  const router = useRouter();
  const [value, setValue] = useState("");
  const [tooShort, setTooShort] = useState(false);
  const code = codeFrom(value);

  return (
    <AuthFrame access>
      <AuthCard title={t("certificateVerifyTitle")}>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.length >= MIN_CODE_LENGTH) {
              router.push(`/verify/${encodeURIComponent(code)}`);
              return;
            }
            setTooShort(true);
            document.getElementById("certificate-csv")?.focus();
          }}
        >
          <Label htmlFor="certificate-csv" required>
            {t("certificateCodeLabel")}
          </Label>
          <Input
            id="certificate-csv"
            aria-required
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setTooShort(false);
            }}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
            className="font-mono"
            aria-invalid={tooShort}
            aria-describedby={tooShort ? "certificate-csv-error" : undefined}
          />
          {tooShort && (
            <FieldError id="certificate-csv-error">{t("certificateCodeTooShort")}</FieldError>
          )}
          <Button type="submit">{t("certificateVerifyAction")}</Button>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-4">
            <PdfCheck />
          </div>
        </form>
      </AuthCard>
    </AuthFrame>
  );
}
