"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { canMove, motionMs, motionToken } from "@/lib/motion";
import { Code } from "./doc-kit";

const STEPS = 60;

/** The browser's own reading of the token, so the drawing cannot differ from what plays. */
function curvePath(easing: string) {
  const effect = new KeyframeEffect(null, null, { duration: STEPS, fill: "both", easing });
  const animation = new Animation(effect);
  const points = Array.from({ length: STEPS + 1 }, (_, step) => {
    animation.currentTime = step;
    const progress = effect.getComputedTiming().progress ?? 0;
    return `${((step / STEPS) * 100).toFixed(2)},${(100 - progress * 100).toFixed(2)}`;
  });
  return `M${points.join("L")}`;
}

const CURVES = [
  { token: "--ease-fade", use: "dsUseEaseFade", from: { opacity: 0 }, to: { opacity: 1 } },
  {
    token: "--ease-move",
    use: "dsUseEaseMove",
    from: { left: "0", transform: "none" },
    to: { left: "100%", transform: "translateX(-100%)" },
  },
] as const satisfies readonly {
  token: `--ease-${string}`;
  use: MessageKey;
  from: Keyframe;
  to: Keyframe;
}[];

function CurveExample({ token, use, from, to }: (typeof CURVES)[number]) {
  const { t } = useLocale();
  const [path, setPath] = useState("");
  const piece = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (typeof KeyframeEffect === "function") setPath(curvePath(motionToken(token)));
  }, [token]);
  function play() {
    if (!piece.current || !canMove(piece.current)) return;
    piece.current.animate([from, to], {
      duration: motionMs("--motion-travel"),
      easing: motionToken(token),
    });
  }
  return (
    <div className="min-w-0 space-y-3 text-sm">
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="h-32 w-full overflow-visible border-b border-l border-border"
      >
        <path
          d={path}
          fill="none"
          vectorEffect="non-scaling-stroke"
          className="stroke-primary stroke-2"
        />
      </svg>
      <div aria-hidden="true" className="relative h-8">
        <span ref={piece} className="absolute top-0 size-8 rounded-control bg-primary" style={to} />
      </div>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0">
          <Code>{token}</Code>
          <span className="block">{t(use)}</span>
        </p>
        <Button variant="outline" onClick={play}>
          {t("dsMotionPlay")}
        </Button>
      </div>
    </div>
  );
}

export function CurveExamples() {
  return (
    <div className="grid gap-10 py-4 sm:grid-cols-2">
      {CURVES.map((curve) => (
        <CurveExample key={curve.token} {...curve} />
      ))}
    </div>
  );
}
