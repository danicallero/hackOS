"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useState } from "react";
import { BARE_FIELD, Row, RowGroup } from "@/components/common/form-rows";
import { IconButton } from "@/components/common/icon-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";

/** H69: speakers without an account, listed by name. */
export function GuestSpeakersField({
  value,
  onChange,
  title,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  title?: string;
}) {
  const { t } = useLocale();
  const label = title ?? t("guestSpeakersLabel");
  const [name, setName] = useState("");

  function add() {
    const next = name.trim();
    if (next && !value.includes(next)) onChange([...value, next]);
    setName("");
  }

  return (
    <RowGroup title={label}>
      {value.map((guest) => (
        <Row
          key={guest}
          marker={
            <span className="flex h-13 w-5 shrink-0 items-center justify-center">
              <UserAvatar name={guest} image={null} className="size-6 shrink-0" decorative />
            </span>
          }
        >
          <span className="min-w-0 flex-1 truncate text-sm">{guest}</span>
          <IconButton
            label={`${t("removeSpeakerAria")}: ${guest}`}
            size="icon-sm"
            variant="ghost"
            onClick={() => onChange(value.filter((x) => x !== guest))}
          >
            <XIcon className="size-4" />
          </IconButton>
        </Row>
      ))}
      <Row icon={PlusIcon}>
        <Input
          id="guest-speaker-name"
          aria-label={label}
          placeholder={t("name")}
          value={name}
          maxLength={120}
          className={BARE_FIELD}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <Button type="button" variant="ghost" size="sm" disabled={!name.trim()} onClick={add}>
          {t("addAction")}
        </Button>
      </Row>
    </RowGroup>
  );
}
