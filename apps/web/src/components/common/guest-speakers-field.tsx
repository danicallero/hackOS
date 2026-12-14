"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useState } from "react";
import { BARE_FIELD, Row, RowGroup } from "@/components/common/form-rows";
import { IconButton } from "@/components/common/icon-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";

/** H69: speakers without an account, listed by name. */
export function GuestSpeakersField({
  value,
  onChange,
  grouped = false,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  /** Drawn as a card of the schedule creator's rows. */
  grouped?: boolean;
}) {
  const { t } = useLocale();
  const [name, setName] = useState("");

  function add() {
    const next = name.trim();
    if (next && !value.includes(next)) onChange([...value, next]);
    setName("");
  }

  if (grouped)
    return (
      <RowGroup title={t("guestSpeakersLabel")}>
        {value.map((guest) => (
          <Row key={guest} icon={UserIcon}>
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
            aria-label={t("guestSpeakersLabel")}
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

  return (
    <div className="space-y-2">
      <Label htmlFor="guest-speaker-name">{t("guestSpeakersLabel")}</Label>
      <div className="flex gap-2">
        <Input
          id="guest-speaker-name"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <Button type="button" variant="outline" disabled={!name.trim()} onClick={add}>
          {t("addAction")}
        </Button>
      </div>
      {value.length > 0 && (
        <ul className="divide-y">
          {value.map((guest) => (
            <li key={guest} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 truncate text-sm">{guest}</span>
              <IconButton
                label={`${t("removeSpeakerAria")}: ${guest}`}
                size="icon-sm"
                variant="ghost"
                onClick={() => onChange(value.filter((x) => x !== guest))}
              >
                <XIcon className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
