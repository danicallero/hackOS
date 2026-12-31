"use client";

import { starterDesign } from "@hackos/shared/campaign-design";
import type { CampaignPieceVersion } from "@hackos/shared/campaigns";
import { useMemo } from "react";
import { DesignCanvas } from "@/app/(app)/campaigns/[id]/pieces/[pieceId]/design/design-canvas";
import { LayerList } from "@/app/(app)/campaigns/[id]/pieces/[pieceId]/design/layer-list";
import { useDesignEditor } from "@/app/(app)/campaigns/[id]/pieces/[pieceId]/design/use-design-editor";
import { usePieceDraft } from "@/app/(app)/campaigns/[id]/pieces/[pieceId]/use-piece-draft";
import { PageHeader } from "@/components/common/page-header";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { DoDont, type Guideline, textGuideline } from "./doc-kit";

function Selection({ ringed = false }: { ringed?: boolean }) {
  return (
    <div className="grid h-24 w-full place-items-center rounded-control bg-foreground">
      <span
        className={cn(
          "h-12 w-24 outline-2 outline-foreground",
          ringed && "ring-3 ring-background outline-primary",
        )}
      />
    </div>
  );
}

const RULES: readonly Guideline[] = [
  {
    do: { text: "dsDocCanvasDo1", demo: <Selection ringed /> },
    dont: { text: "dsDocCanvasDont1", demo: <Selection /> },
  },
  {
    do: {
      text: "dsDocCanvasDo2",
      demo: <Input aria-label="X" defaultValue="80" className="w-24" />,
    },
    dont: { text: "dsDocCanvasDont2", demo: <Selection ringed /> },
  },
  textGuideline("dsDocCanvasDo3", "dsDocCanvasDont3"),
];

export function CanvasSpecimen() {
  const { t } = useLocale();
  const title = t("openingCeremonyPlaceholder");
  const version = useMemo(
    (): CampaignPieceVersion => ({
      ...{ number: 1, template: { id: "design", version: 1 }, languages: ["es"], missing: {} },
      ...{ author: null, createdAt: "2027-01-01T00:00:00.000Z", design: starterDesign([]) },
      content: { es: { fields: { text1: title }, images: {} } },
    }),
    [title],
  );
  const editor = useDesignEditor(usePieceDraft(version));
  const variant = version.content.es;
  if (!editor || !variant) return null;
  return (
    <div className="space-y-(--page-section-gap)">
      <PageHeader headingLevel={2} reserveNavigation={false} title={title} />
      <div className="grid items-start gap-x-(--column-gap) gap-y-(--page-section-gap) lg:grid-cols-[minmax(0,1fr)_360px]">
        <DesignCanvas
          editor={editor}
          variant={variant}
          piece={null}
          title={title}
          isWide
          editable
          onWrite={() => {}}
        />
        <LayerList editor={editor} variant={variant} />
      </div>
      <DoDont items={RULES} />
    </div>
  );
}
