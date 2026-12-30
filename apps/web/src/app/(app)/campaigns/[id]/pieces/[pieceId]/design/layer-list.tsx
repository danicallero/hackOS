"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { EmptyLine } from "@/components/common/empty-state";
import { PageSection } from "@/components/common/page-section";
import { PlainButton } from "@/components/common/plain-button";
import { SortableArea } from "@/components/common/sortable-area";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { LAYER_ICONS, layerName } from "./layer-copy";
import type { DesignEditor } from "./use-design-editor";

/** The first one is in front of all the others, as they are seen. */
export function LayerList({
  editor,
  variant,
}: {
  editor: DesignEditor;
  variant: CampaignPieceVariant;
}) {
  const { t } = useLocale();
  const layers = editor.design.layers.toReversed();
  const ids = layers.map(({ id }) => id);

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const [from, to] = [ids.indexOf(String(active.id)), ids.indexOf(String(over.id))];
    editor.order(arrayMove(ids, from, to).toReversed());
  }

  return (
    <PageSection title={t("campaignDesignLayers")}>
      {layers.length === 0 && <EmptyLine>{t("campaignDesignNoLayers")}</EmptyLine>}
      <SortableArea onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul>
            {layers.map((layer) => {
              const name = layerName(layer, variant, t);
              const Icon = LAYER_ICONS[layer.kind];
              const isSelected = layer.id === editor.selected?.id;
              return (
                <li key={layer.id}>
                  <SortableItem id={layer.id}>
                    {(drag) => (
                      <div
                        className={cn(
                          "flex items-center gap-1 rounded-control",
                          isSelected && "bg-accent",
                        )}
                      >
                        <DragHandle {...drag} label={t("dragToReorderAria", { name })} />
                        <PlainButton
                          aria-pressed={isSelected}
                          onClick={() => editor.select(layer.id)}
                          className={cn(
                            "flex min-h-control min-w-0 flex-1 items-center gap-2 text-left text-sm",
                            layer.hidden && "text-muted-foreground",
                          )}
                        >
                          <Icon aria-hidden="true" className="size-4 shrink-0" />
                          <span className="truncate">{name}</span>
                          {layer.lock !== "none" && (
                            <>
                              <LockSimpleIcon
                                aria-hidden="true"
                                className="ml-auto size-4 shrink-0 text-muted-foreground"
                              />
                              <span className="sr-only">{t("campaignDesignLocked")}</span>
                            </>
                          )}
                        </PlainButton>
                        <IconButton
                          variant="ghost"
                          label={t(
                            layer.hidden ? "campaignDesignShowLayer" : "campaignDesignHideLayer",
                            { name },
                          )}
                          onClick={() => editor.patch(layer.id, { hidden: !layer.hidden })}
                        >
                          {layer.hidden ? (
                            <EyeSlashIcon aria-hidden="true" />
                          ) : (
                            <EyeIcon aria-hidden="true" />
                          )}
                        </IconButton>
                      </div>
                    )}
                  </SortableItem>
                </li>
              );
            })}
          </ul>
        </SortableContext>
      </SortableArea>
    </PageSection>
  );
}
