"use client";

// H11. Drag is the fast path; the up/down buttons are the keyboard-reliable fallback.

import {
  type CollisionDetection,
  closestCenter,
  type DragEndEvent,
  type DragStartEvent,
  pointerWithin,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { LOGISTICS_SECTION_KEY, RESERVED_FIELD_KEYS } from "@hackos/shared/applications";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import {
  BuilderList,
  BuilderRowPreview,
  closeForDrag,
  rowUnderPointer,
} from "@/components/common/builder-row";
import { SortableOverlay } from "@/components/common/drag-handle";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection } from "@/components/common/page-section";
import { SaveStatus } from "@/components/common/save-status";
import { SortableArea } from "@/components/common/sortable-area";
import { SubmitButton } from "@/components/common/submit-button";
import { TranslateButton } from "@/components/common/translation-review";
import { FieldEditor, fieldMeta } from "@/components/forms/field-editor/field-editor";
import { AddFieldMenu, FieldKindIcon } from "@/components/forms/field-editor/field-kinds";
import { LogisticsSectionRow } from "@/components/forms/field-editor/logistics-section";
import { SectionEditor } from "@/components/forms/field-editor/section-editor";
import { FormPreviewSheet } from "@/components/forms/form-preview";
import {
  DragHandle,
  DroppableBlock,
  SortableField,
  SortableSection,
} from "@/components/forms/questions-dnd";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Surface } from "@/components/ui/surface";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { hasI18nText, serializeApplicationField } from "@/lib/application-field-serialize";
import {
  logisticsPreviewFields,
  storedSections,
  withLogisticsSection,
} from "@/lib/application-form";
import { generatedFieldKey } from "@/lib/application-workflow";
import {
  type ApplicationForm,
  type FieldKind,
  type FormSection,
  OPTION_KINDS,
  type TemplateField,
} from "@/lib/applications";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import type { SaveState } from "@/lib/save-state";
import { toast } from "@/lib/toast";
import { applyReviewedTexts, type ReviewedText, reviewTextsOf } from "@/lib/translations";
import { cn } from "@/lib/utils";

/**
 * `key` is generated from the label and can collide while editing, so it cannot be the sortable
 * id. Never sent to the API.
 */
interface EditableField extends TemplateField {
  _id: string;
}
interface EditableSection extends FormSection {
  _id: string;
}

/** H11/H12: new reserved keys need an entry here. */
const RESERVED_KEY_DESC: Record<string, MessageKey> = {
  dni: "reservedKeyDni",
};

function mkId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

function withIds<T>(items: T[]): (T & { _id: string })[] {
  return items.map((item) => ({ ...item, _id: mkId() }));
}

export function newField(index: number, kind: FieldKind = "text"): EditableField {
  return {
    _id: mkId(),
    key: `field_${index + 1}`,
    label: { ...EMPTY_I18N },
    kind,
    required: false,
    retention_mode: "none",
    ...(OPTION_KINDS.includes(kind) ? { options: [{ value: "", label: { ...EMPTY_I18N } }] } : {}),
  };
}

/** Logistics stays in the list while its questions are off, so turning them on keeps its place. */
function editableSections(sections: FormSection[]): EditableSection[] {
  return withIds(withLogisticsSection(sections, true));
}

function newSection(index: number): EditableSection {
  return {
    _id: mkId(),
    key: `section_${index + 1}`,
    title: { ...EMPTY_I18N },
  };
}

/** `section: null` is the ungrouped bucket, rendered first. */
interface Block {
  id: string;
  section: EditableSection | null;
  fields: EditableField[];
}

function buildBlocks(fields: EditableField[], sections: EditableSection[]): Block[] {
  const knownKeys = new Set(sections.map((s) => s.key));
  const ungrouped = fields.filter(
    (f) =>
      (!f.section_key || !knownKeys.has(f.section_key)) &&
      (!f.after_section_key || !knownKeys.has(f.after_section_key)),
  );
  const blocks: Block[] = [{ id: "ungrouped", section: null, fields: ungrouped }];
  for (const s of sections) {
    blocks.push({
      id: `section:${s.key}`,
      section: s,
      fields: fields.filter((f) => f.section_key === s.key),
    });
    blocks.push({
      id: `after-section:${s.key}`,
      section: null,
      fields: fields.filter((f) => !f.section_key && f.after_section_key === s.key),
    });
  }
  return blocks;
}

// H11: a question or section lands where the pointer is, and a question before a block. Without a
// pointer (keyboard) only questions and empty blocks count: a full block would win over its rows.
const questionCollision: CollisionDetection = (args) => {
  const among = (accepts: (data: Record<string, unknown> | undefined) => boolean) => ({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => accepts(c.data.current)),
  });
  if (args.active.data.current?.type === "section") {
    const sections = among((data) => data?.type === "section");
    const under = pointerWithin(sections);
    return under.length > 0 ? under : closestCenter(sections);
  }
  for (const type of ["field", "block"]) {
    const under = pointerWithin(among((data) => data?.type === type));
    if (under.length > 0) return under;
  }
  return closestCenter(
    among((data) => data?.type === "field" || (data?.type === "block" && data.empty === true)),
  );
};

function isContainerId(id: string): boolean {
  return id === "ungrouped" || id.startsWith("section:") || id.startsWith("after-section:");
}

function blockIdForField(field: EditableField, sections: EditableSection[]): string {
  return field.section_key && sections.some((s) => s.key === field.section_key)
    ? `section:${field.section_key}`
    : field.after_section_key && sections.some((s) => s.key === field.after_section_key)
      ? `after-section:${field.after_section_key}`
      : "ungrouped";
}

export function QuestionsCard({
  form,
  onSaved,
  onDirtyChange,
  saveDefinition,
}: {
  form: Pick<ApplicationForm, "id" | "name" | "template" | "sections"> &
    Partial<Pick<ApplicationForm, "ask_shirt_size" | "ask_food_intolerances">>;
  /** H16 */
  saveDefinition?: (definition: {
    template: TemplateField[];
    sections: FormSection[];
    field_renames: { from: string; to: string }[];
    library_deletions: string[];
  }) => Promise<unknown>;
  onSaved: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t, language } = useLocale();
  const [fields, setFields] = useState<EditableField[]>(() => withIds(form.template));
  const originalFieldsRef = useRef(new Map<string, { key: string; kind: string }>());
  const [sections, setSections] = useState<EditableSection[]>(() =>
    editableSections(form.sections),
  );
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  // Set only while dragging: drives the drop placeholders and the DragOverlay clone.
  const [dragActive, setDragActive] = useState<{ id: string; type: "field" | "section" } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [libraryDirty, setLibraryDirty] = useState(false);
  const [discardLibraryEdits, setDiscardLibraryEdits] = useState<(() => void) | null>(null);
  const requestLibraryAction = (action: () => void) => {
    if (libraryDirty) setDiscardLibraryEdits(() => action);
    else action();
  };
  const requestFieldChange = (next: string | null) =>
    requestLibraryAction(() => setActiveFieldId(next));
  const [libraryDeletions, setLibraryDeletions] = useState<string[]>([]);
  const [libraryRemoval, setLibraryRemoval] = useState<{ id: string; kind?: FieldKind } | null>(
    null,
  );
  const [preview, setPreview] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const { intolerances } = useFoodIntolerances();
  const { sizes: shirtSizes } = useShirtSizes();

  useEffect(() => {
    if (saveState !== "saved") return;
    const seededFields = withIds(form.template);
    originalFieldsRef.current = new Map(
      seededFields.map((field) => [field._id, { key: field.key, kind: field.kind }]),
    );
    setFields(seededFields);
    setSections(editableSections(form.sections));
  }, [form.template, form.sections, saveState]);

  useEffect(() => {
    onDirtyChange?.(saveState !== "saved" || libraryDirty);
  }, [saveState, onDirtyChange, libraryDirty]);

  // Mirrors the server's enrichTemplate (H12): previewing only `fields` would hide the shirt-size
  // and dietary fields the logistics toggles add at submit.
  const hasLogisticsFields = Boolean(form.ask_shirt_size || form.ask_food_intolerances);
  const logisticsFields = logisticsPreviewFields(
    form.ask_shirt_size ?? false,
    form.ask_food_intolerances ?? false,
    intolerances,
    shirtSizes,
  );
  const previewFields = [...fields, ...logisticsFields];
  const ownSections = sections.filter((s) => s.key !== LOGISTICS_SECTION_KEY);
  const shownSections = hasLogisticsFields ? sections : ownSections;
  const previewSections = withLogisticsSection(sections, hasLogisticsFields);

  // H11/H12: a form without the reserved profile keys still saves; it only stops syncing them.
  const presentKeys = new Set(fields.map((f) => f.key.trim().toLowerCase()));
  const missingReservedKeys =
    saveDefinition || fields.length === 0
      ? []
      : RESERVED_FIELD_KEYS.map((r) => r.key).filter((k) => !presentKeys.has(k));

  const blocks = buildBlocks(fields, sections);
  const ungroupedBlock = blocks[0];

  // #935/H16: a form has at most one profile CV field and one project
  // description field, so choosing one clears the rest.
  const update = (id: string, patch: Partial<TemplateField>) =>
    setFields((prev) =>
      prev.map((f) =>
        f._id === id
          ? { ...f, ...patch }
          : {
              ...f,
              ...(patch.profile_cv && f.profile_cv ? { profile_cv: false } : {}),
              ...(patch.project_description && f.project_description
                ? { project_description: false }
                : {}),
            },
      ),
    );

  const updateUnsaved = (id: string, patch: Partial<TemplateField>) => {
    setSaveState("unsaved");
    update(id, patch);
  };

  const moveWithinBlock = (id: string, dir: -1 | 1) =>
    setFields((prev) => {
      const field = prev.find((f) => f._id === id);
      if (!field) return prev;
      const blockId = blockIdForField(field, sections);
      const siblingIds = prev
        .filter((f) => blockIdForField(f, sections) === blockId)
        .map((f) => f._id);
      const posInBlock = siblingIds.indexOf(id);
      const targetPos = posInBlock + dir;
      if (targetPos < 0 || targetPos >= siblingIds.length) return prev;
      const otherId = siblingIds[targetPos];
      const i = prev.findIndex((f) => f._id === id);
      const j = prev.findIndex((f) => f._id === otherId);
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      setSaveState("unsaved");
      return next;
    });

  const applyRemove = (id: string) => {
    setSaveState("unsaved");
    setFields((prev) => prev.filter((f) => f._id !== id));
    setActiveFieldId((prev) => (prev === id ? null : prev));
  };

  const remove = (id: string) => {
    const field = fields.find((item) => item._id === id);
    if (field?.library_id) {
      setLibraryRemoval({ id });
      return;
    }
    applyRemove(id);
  };
  const add = (kind: FieldKind = "text") => {
    setSaveState("unsaved");
    const field = newField(fields.length, kind);
    setFields((prev) => [...prev, field]);
    setActiveFieldId(field._id);
  };

  const addToSection = (sectionKey: string, kind: FieldKind = "text") => {
    setSaveState("unsaved");
    const field = { ...newField(fields.length, kind), section_key: sectionKey };
    setFields((prev) => [...prev, field]);
    setActiveFieldId(field._id);
  };

  const duplicateField = (id: string) => {
    setSaveState("unsaved");
    setFields((prev) => {
      const i = prev.findIndex((f) => f._id === id);
      if (i === -1) return prev;
      const original = prev[i];
      const copy: EditableField = {
        ...original,
        library_id: undefined,
        _id: mkId(),
        retention_mode: "none",
        anonymous_audit_dimension: undefined,
        key: generatedFieldKey(
          `${original.label[language] || original.key}_copy`,
          prev.map((f) => f.key),
        ),
      };
      const next = [...prev];
      next.splice(i + 1, 0, copy);
      setActiveFieldId(copy._id);
      return next;
    });
  };

  const updateSection = (id: string, patch: Partial<FormSection>) => {
    setSaveState("unsaved");
    setSections((prev) => prev.map((s) => (s._id === id ? { ...s, ...patch } : s)));
  };

  const moveSection = (id: string, dir: -1 | 1) => {
    const neighbor = shownSections[shownSections.findIndex((s) => s._id === id) + dir];
    if (neighbor) handleSectionDragEnd(id, neighbor._id);
  };

  const removeSection = (id: string) => {
    setSaveState("unsaved");
    const removedKey = sections.find((s) => s._id === id)?.key;
    setSections((prev) => prev.filter((s) => s._id !== id));
    setFields((prev) =>
      prev.map((f) => ({
        ...f,
        ...(f.section_key === removedKey ? { section_key: undefined } : {}),
        ...(f.after_section_key === removedKey ? { after_section_key: undefined } : {}),
      })),
    );
  };

  const addSection = () => {
    setSaveState("unsaved");
    setSections((prev) => {
      const placed = storedSections(prev);
      return [...placed, newSection(ownSections.length), ...prev.slice(placed.length)];
    });
  };

  const setKind = (id: string, kind: FieldKind) => {
    const field = fields.find((f) => f._id === id);
    updateUnsaved(id, {
      kind,
      options: OPTION_KINDS.includes(kind)
        ? field?.options?.length
          ? field.options
          : [{ value: "", label: { ...EMPTY_I18N } }]
        : undefined,
      // H27: only city questions can be charted on the globe.
      ...(field?.statistics?.visualization === "globe" && kind !== "city"
        ? { statistics: { ...field.statistics, visualization: undefined } }
        : {}),
    });
  };

  function handleFieldDragEnd(activeId: string, overId: string) {
    setFields((prev) => {
      const activeField = prev.find((f) => f._id === activeId);
      if (!activeField) return prev;

      let destBlockId: string;
      let overFieldId: string | null = null;
      if (isContainerId(overId)) {
        destBlockId = overId;
      } else {
        const overField = prev.find((f) => f._id === overId);
        if (!overField) return prev;
        destBlockId = blockIdForField(overField, sections);
        overFieldId = overId;
      }

      // Match the sortable destination when moving within a block (issue #849).
      if (overFieldId && blockIdForField(activeField, sections) === destBlockId) {
        return arrayMove(
          prev,
          prev.findIndex((field) => field._id === activeId),
          prev.findIndex((field) => field._id === overFieldId),
        );
      }

      const destSectionKey = destBlockId.startsWith("section:")
        ? destBlockId.slice("section:".length)
        : undefined;
      const afterSectionKey = destBlockId.startsWith("after-section:")
        ? destBlockId.slice("after-section:".length)
        : undefined;
      const movedField: EditableField = {
        ...activeField,
        section_key: destSectionKey,
        after_section_key: afterSectionKey,
      };

      const withoutActive = prev.filter((f) => f._id !== activeId);
      if (!overFieldId) return [...withoutActive, movedField];
      const insertAt = withoutActive.findIndex((f) => f._id === overFieldId);
      const next = [...withoutActive];
      next.splice(insertAt === -1 ? next.length : insertAt, 0, movedField);
      return next;
    });
    setSaveState("unsaved");
  }

  function handleSectionDragEnd(activeId: string, overId: string) {
    setSections((prev) => {
      const oldIndex = prev.findIndex((s) => s._id === activeId);
      if (oldIndex === -1) return prev;
      const newIndex = prev.findIndex((s) => s._id === overId);
      if (newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
    setSaveState("unsaved");
  }

  function handleDragStart(event: DragStartEvent) {
    const type = event.active.data.current?.type;
    if (event.active.id === activeFieldId) closeForDrag(event, () => setActiveFieldId(null));
    if (type === "section" || type === "field") {
      setDragActive({ id: String(event.active.id), type });
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    setDragActive(null);
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;
    const type = active.data.current?.type;
    if (type === "section") handleSectionDragEnd(activeId, overId);
    else if (type === "field") handleFieldDragEnd(activeId, overId);
  }

  function validate(): string | null {
    const sectionSeen = new Set<string>();
    for (const s of sections) {
      if (!s.key.trim()) return t("everySectionNeedsKey");
      if (!/^[a-zA-Z0-9_.-]+$/.test(s.key))
        return t("sectionKeyMustBeAlphanumeric", { key: s.key });
      if (sectionSeen.has(s.key)) return t("duplicateSectionKey", { key: s.key });
      sectionSeen.add(s.key);
    }
    const seen = new Set<string>();
    for (const f of fields) {
      if (!f.key.trim()) return t("everyQuestionNeedsKey");
      if (!/^[a-zA-Z0-9_.-]+$/.test(f.key)) return t("keyMustBeAlphanumeric", { key: f.key });
      if (seen.has(f.key)) return t("duplicateKey", { key: f.key });
      seen.add(f.key);
      if (
        (f.section_key && !sectionSeen.has(f.section_key)) ||
        (f.after_section_key && !sectionSeen.has(f.after_section_key))
      ) {
        return t("fieldReferencesMissingSection", { key: f.key });
      }
      if (OPTION_KINDS.includes(f.kind)) {
        const opts = f.options ?? [];
        if (opts.length === 0) return t("needsAtLeastOneOption", { key: f.key });
        const optSeen = new Set<string>();
        for (const o of opts) {
          if (!o.value.trim()) return t("optionWithNoValue", { key: f.key });
          if (optSeen.has(o.value)) return t("duplicateOption", { key: f.key, value: o.value });
          optSeen.add(o.value);
        }
      }
    }
    return null;
  }

  function save() {
    const err = validate();
    if (err) {
      toast.error(err, t("saveQuestions"));
      return;
    }
    void doSave();
  }

  async function doSave() {
    setSaving(true);
    setSaveState("saving");
    try {
      const definition = {
        template: fields.map(serializeApplicationField),
        library_deletions: libraryDeletions,
        field_renames: fields.flatMap((field) => {
          const previous = originalFieldsRef.current.get(field._id);
          return previous && previous.key !== field.key && previous.kind === field.kind
            ? [{ from: previous.key, to: field.key }]
            : [];
        }),
        sections: storedSections(sections).map((s) => ({
          key: s.key.trim(),
          title: s.title,
          ...(hasI18nText(s.description) ? { description: s.description } : {}),
        })),
      };
      if (saveDefinition) await saveDefinition(definition);
      else await api.patch<ApplicationForm>(`/api/applications/${form.id}`, definition);
      await onSaved();
      setSaveState("saved");
      setLibraryDeletions([]);
      toast.success(t("questionsSaved"), { compactTitle: t("saveQuestions") });
    } catch (e) {
      setSaveState("error");
      toast.error(apiErrorText(e, t, t("couldNotSaveQuestions")), t("saveQuestions"));
    } finally {
      setSaving(false);
    }
  }

  function applyTranslations(approved: ReviewedText[]) {
    const next = applyReviewedTexts({ fields, sections: ownSections }, approved);
    const translated = new Map(next.sections.map((s) => [s._id, s]));
    setSaveState("unsaved");
    setFields(next.fields);
    setSections((prev) => prev.map((s) => translated.get(s._id) ?? s));
  }

  function renderFields(block: Block) {
    return (
      <SortableContext
        items={block.fields.map((f) => f._id)}
        strategy={verticalListSortingStrategy}
      >
        {block.fields.map((field, i) => (
          <SortableField key={field._id} id={field._id}>
            {(drag) => (
              <FieldEditor
                fieldId={field._id}
                field={field}
                availableSections={ownSections}
                index={i}
                count={block.fields.length}
                primaryLocale={language}
                existingKeys={fields.filter((f) => f._id !== field._id).map((f) => f.key)}
                dragHandle={
                  <DragHandle
                    {...drag}
                    label={t("dragToReorder")}
                    // Dragging closes the question, which would lose its unsaved library edits.
                    disabled={libraryDirty && activeFieldId === field._id}
                  />
                }
                projectMode={Boolean(saveDefinition)}
                formId={form.id}
                onLibraryDirtyChange={setLibraryDirty}
                active={activeFieldId === field._id}
                onActivate={() => requestFieldChange(field._id)}
                onDeactivate={() => requestFieldChange(null)}
                onChange={(patch) => updateUnsaved(field._id, patch)}
                onKind={(k) => {
                  if (field.library_id && k !== "library") {
                    setLibraryRemoval({ id: field._id, kind: k });
                    return;
                  }
                  setKind(field._id, k);
                }}
                onMove={(dir) => moveWithinBlock(field._id, dir)}
                onDuplicate={() => requestLibraryAction(() => duplicateField(field._id))}
                onRemove={() => remove(field._id)}
              />
            )}
          </SortableField>
        ))}
      </SortableContext>
    );
  }

  function renderBlock(block: Block, onAdd?: (kind: FieldKind) => void) {
    return (
      <BuilderList>
        {renderFields(block)}
        {onAdd && (
          <div className="px-1 py-2">
            <AddFieldMenu
              projectMode={Boolean(saveDefinition)}
              onSelect={(kind) => requestLibraryAction(() => onAdd(kind))}
              variant="ghost"
            />
          </div>
        )}
      </BuilderList>
    );
  }

  return (
    <PageSection
      title={t("formFields")}
      action={
        <>
          <TranslateButton
            texts={reviewTextsOf({ fields, sections: ownSections }, t)}
            onApply={applyTranslations}
            disabled={saving}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => setPreview(true)}
            disabled={previewFields.length === 0}
          >
            <EyeIcon aria-hidden="true" />
            {t("preview")}
          </Button>
          <FormPreviewSheet
            open={preview}
            onOpenChange={setPreview}
            name={form.name}
            fields={previewFields}
            sections={previewSections}
          />
        </>
      }
    >
      <div className="space-y-(--space-within-section) pt-2">
        <AlertModal
          open={discardLibraryEdits !== null}
          onOpenChange={(open) => !open && setDiscardLibraryEdits(null)}
          title={t("unsavedChanges")}
          description={t("unsavedChangesConfirm")}
          cancelLabel={t("cancel")}
          confirmLabel={t("discardLibraryChanges")}
          destructive
          onConfirm={() => {
            const element = document.querySelector(`[data-field-id="${activeFieldId}"]`);
            const top = element?.getBoundingClientRect().top;
            flushSync(() => discardLibraryEdits?.());
            if (top !== undefined && element?.isConnected)
              window.scrollBy({ top: element.getBoundingClientRect().top - top });
            setDiscardLibraryEdits(null);
          }}
        />
        <AlertModal
          open={libraryRemoval !== null}
          onOpenChange={(open) => !open && setLibraryRemoval(null)}
          title={t("deleteFieldLibraryTitle")}
          description={t("deleteFieldLibraryDescription")}
          confirmLabel={t("remove")}
          cancelLabel={t("cancel")}
          destructive
          onConfirm={() => {
            if (!libraryRemoval) return;
            const field = fields.find((item) => item._id === libraryRemoval.id);
            if (field?.library_id)
              setLibraryDeletions((ids) => [...new Set([...ids, field.library_id!])]);
            if (libraryRemoval.kind) setKind(libraryRemoval.id, libraryRemoval.kind);
            else applyRemove(libraryRemoval.id);
            setLibraryRemoval(null);
          }}
        />
        {fields.length === 0 && ownSections.length === 0 ? (
          <EmptyState
            art="list"
            title={t("noQuestionsYet")}
            description={t("noQuestionsYetDesc")}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <AddFieldMenu
                  projectMode={Boolean(saveDefinition)}
                  onSelect={(kind) => requestLibraryAction(() => add(kind))}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => requestLibraryAction(addSection)}
                >
                  <PlusIcon aria-hidden="true" />
                  {t("addSection")}
                </Button>
              </div>
            }
          />
        ) : (
          <SortableArea
            modifiers={[rowUnderPointer]}
            collisionDetection={questionCollision}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setDragActive(null)}
          >
            <div className="space-y-4">
              <DroppableBlock
                id="ungrouped"
                empty={ungroupedBlock.fields.length === 0}
                label={t("noSection")}
              >
                {renderBlock(ungroupedBlock, (kind) => add(kind))}
              </DroppableBlock>
              <SortableContext
                items={shownSections.map((s) => s._id)}
                strategy={verticalListSortingStrategy}
              >
                {shownSections.map((section, sectionIdx) => {
                  if (section.key === LOGISTICS_SECTION_KEY)
                    return (
                      <SortableSection key={section._id} id={section._id}>
                        {(sectionDrag) => (
                          <LogisticsSectionRow
                            fields={logisticsFields}
                            index={sectionIdx}
                            count={shownSections.length}
                            dragHandle={
                              <DragHandle {...sectionDrag} label={t("dragSectionToReorder")} />
                            }
                            onMove={(dir) => moveSection(section._id, dir)}
                          />
                        )}
                      </SortableSection>
                    );
                  const block = blocks.find((b) => b.id === `section:${section.key}`)!;
                  const after = blocks.find((b) => b.id === `after-section:${section.key}`)!;
                  const name = section.title[language] || section.key;
                  return (
                    <SortableSection key={section._id} id={section._id}>
                      {(sectionDrag) => (
                        <>
                          <DroppableBlock
                            id={block.id}
                            empty={block.fields.length === 0}
                            label={name}
                          >
                            <section aria-label={name}>
                              <SectionEditor
                                section={section}
                                index={sectionIdx}
                                count={shownSections.length}
                                primaryLocale={language}
                                existingKeys={sections
                                  .filter((s) => s._id !== section._id)
                                  .map((s) => s.key)}
                                dragHandle={
                                  <DragHandle {...sectionDrag} label={t("dragSectionToReorder")} />
                                }
                                onChange={(patch) => updateSection(section._id, patch)}
                                onMove={(dir) => moveSection(section._id, dir)}
                                onRemove={() => removeSection(section._id)}
                              />
                              {renderBlock(block, (kind) => addToSection(section.key, kind))}
                            </section>
                          </DroppableBlock>
                          {/* Its height is there before the drag: a zone that appeared with it
                              would move the questions away from the pointer. */}
                          <DroppableBlock
                            id={after.id}
                            empty={after.fields.length === 0}
                            label={t("applicationDropAfterSection", { name })}
                            className={cn(
                              "mt-4 flex h-10 items-center justify-center border border-dashed px-3 text-sm",
                              dragActive?.type === "field"
                                ? "text-muted-foreground"
                                : "border-transparent",
                            )}
                            overClassName="border-primary bg-primary/5 text-foreground"
                          >
                            {dragActive?.type === "field" && (
                              <p className="truncate">
                                {t("applicationDropAfterSection", { name })}
                              </p>
                            )}
                          </DroppableBlock>
                          {after.fields.length > 0 && (
                            <div className="mt-4">{renderBlock(after)}</div>
                          )}
                        </>
                      )}
                    </SortableSection>
                  );
                })}
              </SortableContext>
              <Button
                type="button"
                variant="outline"
                onClick={() => requestLibraryAction(addSection)}
              >
                <PlusIcon aria-hidden="true" />
                {t("addSection")}
              </Button>
            </div>
            <SortableOverlay>
              {dragActive?.type === "field" &&
                (() => {
                  const field = fields.find((f) => f._id === dragActive.id);
                  return (
                    field && (
                      <BuilderRowPreview
                        icon={
                          <FieldKindIcon
                            kind={field.kind}
                            className="size-4 text-muted-foreground"
                          />
                        }
                        title={field.label[language] || field.key}
                        meta={fieldMeta(field, Boolean(saveDefinition), t)}
                      />
                    )
                  );
                })()}
              {dragActive?.type === "section" &&
                (() => {
                  const section = sections.find((s) => s._id === dragActive.id);
                  return (
                    section && (
                      <Surface
                        padding="compact"
                        className="shadow-overlay outline-2 outline-primary"
                      >
                        <div className="type-row-title">
                          {section.title[language] || section.key}
                        </div>
                      </Surface>
                    )
                  );
                })()}
            </SortableOverlay>
          </SortableArea>
        )}
        {!saveDefinition && (
          <Collapsible>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" className="text-muted-foreground -ml-2">
                <CaretDownIcon aria-hidden="true" className="size-4" />
                {t("reservedKeysToggle")}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="text-muted-foreground space-y-2 pt-2 pb-2 text-sm text-pretty">
              <p>{t("reservedKeysDesc")}</p>
              <ul className="list-disc space-y-1 pl-5">
                {RESERVED_FIELD_KEYS.map((r) => (
                  <li key={r.key}>
                    <code className="bg-muted rounded-control px-1 py-0.5 text-xs">{r.key}</code>:{" "}
                    {t(RESERVED_KEY_DESC[r.key])}
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        )}
      </div>
      {missingReservedKeys.length > 0 && (
        <Alert variant="warning" role="status" className="mt-(--space-within-section)">
          <AlertTitle>{t("missingReservedKeyTitle")}</AlertTitle>
          <AlertDescription>
            {t("missingReservedKeyDesc", { keys: missingReservedKeys.join(", ") })}
          </AlertDescription>
        </Alert>
      )}
      <ActionGroup className="form-action-footer justify-end">
        <SaveStatus state={saving ? "saving" : saveState} showIcon={!saving} className="mr-auto" />
        {libraryDirty && (
          <span className="text-sm text-muted-foreground">{t("saveLibraryBeforeForm")}</span>
        )}
        <SubmitButton type="button" pending={saving} disabled={libraryDirty} onClick={save}>
          {t("saveQuestions")}
        </SubmitButton>
      </ActionGroup>
    </PageSection>
  );
}
