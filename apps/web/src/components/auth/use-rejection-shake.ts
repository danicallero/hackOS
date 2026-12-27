"use client";

import { type RefObject, useEffect } from "react";
import { animate } from "@/lib/motion";

const SHAKE_PX = [0, -8, 7, -5, 3, 0];

/** H4: a refusal shakes the card, as on the phone. Every refusal is a new object. */
export function useRejectionShake(
  form: RefObject<HTMLElement | null>,
  refusal: object | undefined,
) {
  useEffect(() => {
    const card = form.current?.closest("[data-auth-card]");
    if (!refusal || !card) return;
    animate(
      card,
      SHAKE_PX.map((x) => ({ transform: `translateX(${x}px)` })),
      { time: "--motion-travel", curve: "linear" },
    );
  }, [form, refusal]);
}
