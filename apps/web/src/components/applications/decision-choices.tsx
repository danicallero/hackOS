"use client";

// Accept / reject / reserve choices shared by the bulk "Decide" menu and the
// response modal's decision menu (H14). Clicking a choice files it in the
// active decision wave; hovering opens the earlier waves it could go to.

import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";

export type DecisionChoice = "accepted" | "rejected" | "rejected_resubmit" | "waitlist";

export interface DecisionWaves {
  active: number;
  all: number[];
}

const LABELS = {
  accepted: "accept",
  rejected: "reject",
  rejected_resubmit: "rejectAllowResubmit",
  waitlist: "moveToWaitlist",
} as const;

export function DecisionChoiceItems({
  choices,
  waves,
  disabled,
  onChoose,
  onClose,
}: {
  choices: DecisionChoice[];
  waves?: DecisionWaves;
  disabled?: boolean;
  /** `wave` is undefined for the active wave. */
  onChoose: (choice: DecisionChoice, wave?: number) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  return choices.map((choice) => {
    const variant = choice === "accepted" || choice === "waitlist" ? "default" : "destructive";
    if (!waves || waves.all.length < 2) {
      return (
        <DropdownMenuItem
          key={choice}
          variant={variant}
          disabled={disabled}
          onSelect={() => onChoose(choice)}
        >
          {t(LABELS[choice])}
        </DropdownMenuItem>
      );
    }
    return (
      <DropdownMenuSub key={choice}>
        <DropdownMenuSubTrigger
          disabled={disabled}
          className={variant === "destructive" ? "text-destructive" : undefined}
          onClick={() => {
            onChoose(choice);
            onClose();
          }}
        >
          {t(LABELS[choice])}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent style={{ direction: "ltr" }}>
          {waves.all.map((number) => (
            <DropdownMenuItem
              key={number}
              onSelect={() => onChoose(choice, number === waves.active ? undefined : number)}
            >
              {t(number === waves.active ? "activeDecisionWave" : "decisionWave", {
                wave: number,
              })}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  });
}

/** Return to draft: click for the plain return, hover for the late-submission and auto-accept variants. */
export function ReturnToDraftItems({
  disabled,
  onChoose,
  onClose,
}: {
  disabled?: boolean;
  onChoose: (allowLate: boolean, autoAccept: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        disabled={disabled}
        onClick={() => {
          onChoose(false, false);
          onClose();
        }}
      >
        <FileTextIcon aria-hidden="true" />
        {t("returnToDraft")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        align="start"
        className="w-72 max-w-[calc(100vw-2rem)]"
        style={{ direction: "ltr" }}
      >
        <DropdownMenuItem
          className="whitespace-normal leading-snug"
          onSelect={() => onChoose(false, false)}
        >
          {t("returnToDraftOpen")}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="whitespace-normal leading-snug"
          onSelect={() => onChoose(true, false)}
        >
          {t("returnToDraftLate")}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="whitespace-normal leading-snug"
          onSelect={() => onChoose(true, true)}
        >
          {t("returnToDraftAutoAccept")}
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
