import type { FormSection, TemplateField } from "@hackos/shared/forms";
import { MAX_IMAGES_PER_FIELD } from "@hackos/shared/forms";
import { Image } from "expo-image";
import { Fragment, type ReactNode, useState } from "react";
import { Linking, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { ExpandableText } from "@/components/expandable-text";
import { FieldLibraryPicker } from "@/components/field-library-picker";
import { usePrivateFile } from "@/components/file-viewer";
import { ImageStrip } from "@/components/image-strip";
import { Separator, ToggleRow } from "@/components/native-ui";
import { loadingImageStyle, useApiImage } from "@/components/person-avatar";
import { PhotoCarousel } from "@/components/photo-carousel";
import { PressableFeedback } from "@/components/pressable-feedback";
import { FieldRow, OpenSection as Section } from "@/components/project-ui";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import type { ProjectFile } from "@/lib/projects";
import { colors, radius, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

export function localizedFormText(
  value: { en: string; es: string; gl: string },
  language: "en" | "es" | "gl",
) {
  return value[language] || value.en || value.es || value.gl;
}

/** H16/H20: native controls consume the same schema as applications. */
/** Only web links are handed to the system; free text never reaches `Linking`. */
function isHttpUrl(value: string) {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

export function DynamicForm({
  template,
  sections,
  responses,
  disabled = false,
  readOnly = false,
  onChange,
  onUpload,
  files = [],
  uploading = null,
}: {
  template: TemplateField[];
  sections: FormSection[];
  responses: Record<string, unknown>;
  disabled?: boolean;
  readOnly?: boolean;
  onChange?: (key: string, value: unknown) => void;
  onUpload?: (field: TemplateField) => void;
  files?: ProjectFile[];
  /** The field whose upload is running, shown in place of its add control. */
  uploading?: string | null;
}) {
  const { t, language } = useLocale();
  const viewer = usePrivateFile({
    errorMessage: t("projectFileError"),
    missingTitle: t("projectFileMissing"),
    shareLabel: t("projectShareFile"),
  });
  const [carousel, setCarousel] = useState<{ photos: ProjectFile[]; index: number } | null>(null);
  const fileFor = (key: unknown) =>
    typeof key === "string" ? files.find((entry) => entry.objectKey === key) : undefined;
  const requiredLabel = (item: TemplateField) =>
    item.required && !readOnly ? t("projectRequired") : undefined;
  const hint = (item: TemplateField) =>
    item.help_text && !readOnly ? localizedFormText(item.help_text, language) : undefined;
  const answered = (item: TemplateField) => {
    const value = responses[item.key];
    if (Array.isArray(value)) return value.length > 0;
    return value != null && value !== "";
  };
  const isChoice = (item: TemplateField) => item.kind === "select" || item.kind === "multiselect";
  const row = (item: TemplateField) => {
    const label = localizedFormText(item.label, language);
    const value = responses[item.key];
    const file = fileFor(value);
    if (item.kind === "checkbox" && !readOnly) {
      return (
        <ToggleRow
          key={item.key}
          label={label}
          value={value === true}
          disabled={disabled}
          onChange={(checked) => onChange?.(item.key, checked)}
        />
      );
    }
    if (item.kind === "images") {
      const keys = Array.isArray(value) ? value.filter((key) => typeof key === "string") : [];
      const editable = !readOnly && !disabled;
      const photos = keys.flatMap((key) => fileFor(key) ?? []);
      if (readOnly && !photos.length) return null;
      return (
        <FieldRow key={item.key} label={label} required={requiredLabel(item)} hint={hint(item)}>
          <ImageStrip tileWidth={PHOTO_WIDTH} gap={10} inside={16}>
            {photos.map((photo, index) => (
              <PhotoTile
                key={photo.objectKey}
                file={photo}
                label={label}
                onOpen={() => setCarousel({ photos, index })}
                onRemove={
                  editable
                    ? () =>
                        onChange?.(
                          item.key,
                          keys.filter((current) => current !== photo.objectKey),
                        )
                    : undefined
                }
                removeLabel={t("projectRemovePhoto")}
              />
            ))}
            {uploading === item.key ? (
              <View style={[tileStyle, { alignItems: "center", justifyContent: "center" }]}>
                <AppActivityIndicator
                  accessibilityLabel={t("projectUploading")}
                  color={colors.secondaryLabel}
                />
              </View>
            ) : editable && keys.length < MAX_IMAGES_PER_FIELD ? (
              <PressableFeedback
                feedback="opacity"
                accessibilityRole="button"
                accessibilityLabel={t("projectAddPhotos")}
                onPress={() => onUpload?.(item)}
                style={[
                  tileStyle,
                  {
                    alignItems: "center",
                    gap: 6,
                    justifyContent: "center",
                    width: photos.length ? 120 : PHOTO_WIDTH,
                  },
                ]}
              >
                <SymbolView name="plus" tintColor={colors.accent} size={24} accessible={false} />
                <Text style={{ color: colors.accent, fontSize: type.subhead.fontSize }}>
                  {t("projectAddPhotos")}
                </Text>
              </PressableFeedback>
            ) : null}
          </ImageStrip>
        </FieldRow>
      );
    }
    if (item.kind === "file" && (file || !readOnly)) {
      return (
        <FieldRow key={item.key} label={label} required={requiredLabel(item)} hint={hint(item)}>
          {file ? (
            <Attachment
              file={file}
              opening={viewer.pending === file.url}
              onOpen={() =>
                viewer.open({
                  path: file.url,
                  fileName: file.fileName,
                  mimeType: file.mimeType,
                  title: file.fileName,
                })
              }
              onRemove={readOnly || disabled ? undefined : () => onChange?.(item.key, null)}
              removeLabel={t("projectRemoveFile")}
            />
          ) : uploading === item.key ? (
            <View style={{ alignItems: "center", flexDirection: "row", gap: 10, minHeight: 44 }}>
              <AppActivityIndicator color={colors.secondaryLabel} />
              <Text style={{ color: colors.secondaryLabel, fontSize: type.body.fontSize }}>
                {t("projectUploading")}
              </Text>
            </View>
          ) : (
            <PressableFeedback
              feedback="opacity"
              accessibilityRole="button"
              accessibilityLabel={t("projectUpload")}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => onUpload?.(item)}
              style={{ alignItems: "center", flexDirection: "row", gap: 10, minHeight: 44 }}
            >
              <SymbolView
                name="plus.circle.fill"
                tintColor={colors.accent}
                size={22}
                accessible={false}
              />
              <Text style={{ color: colors.accent, fontSize: type.body.fontSize }}>
                {t("projectUpload")}
              </Text>
            </PressableFeedback>
          )}
        </FieldRow>
      );
    }
    if (readOnly) {
      const isLink = typeof value === "string" && isHttpUrl(value);
      const text = displayAnswer(item, value, language);
      return (
        <FieldRow key={item.key} label={label}>
          {isLink ? (
            <PressableFeedback
              feedback="row"
              accessibilityRole="link"
              accessibilityLabel={value as string}
              onPress={() => void Linking.openURL(value as string)}
              style={{ alignItems: "center", flexDirection: "row", gap: 12, minHeight: 28 }}
            >
              <Text
                numberOfLines={1}
                style={{ color: colors.label, flex: 1, fontSize: type.body.fontSize }}
              >
                {hostOf(value as string)}
              </Text>
              <SymbolView
                name="arrow.up.right"
                tintColor={colors.tertiaryLabel}
                size={14}
                weight="semibold"
                accessible={false}
              />
            </PressableFeedback>
          ) : item.kind === "textarea" && text.length > 160 ? (
            <ExpandableText text={text} />
          ) : (
            <Text selectable style={{ color: colors.label, fontSize: type.body.fontSize }}>
              {text}
            </Text>
          )}
        </FieldRow>
      );
    }
    if (item.kind === "library")
      return (
        <FieldRow key={item.key} label={label} required={requiredLabel(item)} hint={hint(item)}>
          <FieldLibraryPicker
            libraryId={item.library_id}
            title={label}
            value={
              Array.isArray(value)
                ? value.filter((value): value is string => typeof value === "string")
                : []
            }
            onChange={(values) => onChange?.(item.key, values)}
            disabled={disabled}
          />
        </FieldRow>
      );
    const numeric = item.kind === "number" || item.kind === "birth_year";
    const openable = typeof value === "string" && isHttpUrl(value) ? value : null;
    return (
      <FieldRow key={item.key} label={label} required={requiredLabel(item)} hint={hint(item)}>
        <View style={{ alignItems: "flex-start", flexDirection: "row", gap: 12 }}>
          <TextInput
            accessibilityLabel={label}
            editable={!disabled}
            value={value == null ? "" : String(value)}
            multiline={item.kind === "textarea"}
            scrollEnabled={false}
            keyboardType={
              numeric
                ? "numeric"
                : item.kind === "phone"
                  ? "phone-pad"
                  : item.validation?.text_condition === "url"
                    ? "url"
                    : "default"
            }
            autoCapitalize={item.validation?.text_condition ? "none" : "sentences"}
            maxLength={item.validation?.max_length}
            placeholder={
              item.placeholder
                ? localizedFormText(item.placeholder, language)
                : item.validation?.text_condition === "url"
                  ? "https://"
                  : t("formAnswerPlaceholder")
            }
            placeholderTextColor={colors.tertiaryLabel}
            onChangeText={(next) =>
              onChange?.(item.key, numeric ? (next === "" ? null : Number(next)) : next)
            }
            style={{
              color: colors.label,
              flex: 1,
              fontSize: type.body.fontSize,
              minHeight: item.kind === "textarea" ? 88 : 28,
              padding: 0,
              textAlignVertical: "top",
            }}
          />
          {openable ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={openable}
              hitSlop={10}
              onPress={() => void Linking.openURL(openable)}
            >
              <SymbolView
                name="arrow.up.right.square"
                tintColor={colors.accent}
                size={22}
                accessible={false}
              />
            </Pressable>
          ) : null}
        </View>
      </FieldRow>
    );
  };
  const choice = (item: TemplateField) => {
    const value = responses[item.key];
    const label = localizedFormText(item.label, language);
    return (
      <Section key={item.key} title={label}>
        {(item.options ?? []).map((option, index) => {
          const selected =
            item.kind === "multiselect"
              ? Array.isArray(value) && value.includes(option.value)
              : value === option.value;
          return (
            <View key={option.value}>
              {index > 0 ? <Separator trailingInset={16} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={localizedFormText(option.label, language)}
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => {
                  const list = Array.isArray(value) ? value : [];
                  onChange?.(
                    item.key,
                    item.kind === "select"
                      ? selected
                        ? null
                        : option.value
                      : selected
                        ? list.filter((v) => v !== option.value)
                        : [...list, option.value],
                  );
                }}
                style={{
                  alignItems: "center",
                  flexDirection: "row",
                  gap: 12,
                  minHeight: 50,
                  opacity: disabled ? 0.5 : 1,
                  paddingHorizontal: 16,
                }}
              >
                <Text style={{ color: colors.label, flex: 1, fontSize: type.body.fontSize }}>
                  {localizedFormText(option.label, language)}
                </Text>
                {selected ? (
                  <SymbolView
                    name="checkmark"
                    tintColor={colors.accent}
                    size={17}
                    weight="semibold"
                    accessible={false}
                  />
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </Section>
    );
  };
  /** Consecutive plain fields share one inset group; a choice field is its own group. */
  const group = (items: TemplateField[], title?: string) => {
    const blocks: ReactNode[] = [];
    let run: TemplateField[] = [];
    const flush = () => {
      if (!run.length) return;
      const current = run;
      blocks.push(
        <Section
          key={`${title ?? "form"}:${current[0].key}`}
          title={blocks.length ? undefined : title}
        >
          {current.map((item, index) => (
            <View key={item.key}>
              {index > 0 ? <Separator trailingInset={16} /> : null}
              {row(item)}
            </View>
          ))}
        </Section>,
      );
      run = [];
    };
    // A read-only page shows what was answered, never an empty field.
    for (const item of readOnly ? items.filter(answered) : items) {
      if (isChoice(item) && !readOnly) {
        flush();
        blocks.push(choice(item));
      } else {
        run.push(item);
      }
    }
    flush();
    return blocks;
  };
  return (
    <>
      {viewer.viewer}
      {carousel ? (
        <PhotoCarousel
          photos={carousel.photos}
          initialIndex={carousel.index}
          onClose={() => setCarousel(null)}
        />
      ) : null}
      {group(template.filter((item) => !item.section_key && !item.after_section_key))}
      {sections.map((section) => (
        <Fragment key={section.key}>
          {group(
            template.filter((item) => item.section_key === section.key),
            localizedFormText(section.title, language),
          )}
          {group(template.filter((item) => item.after_section_key === section.key))}
        </Fragment>
      ))}
    </>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function displayAnswer(field: TemplateField, value: unknown, language: "en" | "es" | "gl"): string {
  if (value == null) return "—";
  if (Array.isArray(value)) return value.map((v) => displayAnswer(field, v, language)).join(", ");
  if (typeof value === "object")
    return String(
      (value as { filename?: string; name?: string }).filename ??
        (value as { name?: string }).name ??
        "—",
    );
  const option = field.options?.find((item) => item.value === value);
  return option ? localizedFormText(option.label, language) : String(value);
}

/** Photo-list carousel tiles: 4:3, wide enough that the next one peeks in. */
const PHOTO_WIDTH = 160;
const PHOTO_HEIGHT = 120;
const tileStyle = {
  backgroundColor: colors.elevatedSurface,
  borderCurve: "continuous",
  borderRadius: radius.container,
  height: PHOTO_HEIGHT,
  overflow: "hidden",
  width: PHOTO_WIDTH,
} as const;

/** "PDF · 1.2 MB": the file's own type and size, as Files and Mail show them. */
export function fileSummary(file: Pick<ProjectFile, "mimeType" | "size" | "fileName">) {
  const subtype = file.mimeType.split("/")[1] ?? "";
  const type = (subtype === "jpeg" ? "JPEG" : subtype || file.fileName.split(".").pop() || "")
    .split(/[.+-]/)[0]
    .toUpperCase();
  if (!file.size) return type;
  const size =
    file.size < 1024 * 1024
      ? `${Math.max(1, Math.round(file.size / 1024))} KB`
      : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
  return type ? `${type} · ${size}` : size;
}

function Thumbnail({
  file,
  width,
  height,
  label,
}: {
  file: ProjectFile;
  width: number;
  height: number;
  label: string;
}) {
  const large = height > 60;
  const isImage = file.mimeType.startsWith("image/");
  const preview = useApiImage(isImage && !file.previewUri ? (file.thumbnailUrl ?? file.url) : null);
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.elevatedSurface,
        borderCurve: "continuous",
        borderRadius: large ? 14 : 8,
        height,
        justifyContent: "center",
        overflow: "hidden",
        width,
      }}
    >
      {!preview.loaded && !file.previewUri ? (
        <SymbolView
          name={isImage ? "photo" : "doc.fill"}
          tintColor={colors.secondaryLabel}
          size={large ? 28 : 20}
          accessible={false}
        />
      ) : null}
      {file.previewUri ? (
        <Image
          source={{ uri: file.previewUri }}
          accessibilityLabel={label}
          contentFit="cover"
          style={{ height, width }}
        />
      ) : preview.props ? (
        <Image
          {...preview.props}
          accessibilityLabel={label}
          contentFit="cover"
          style={[{ height, width }, !preview.loaded && loadingImageStyle]}
        />
      ) : null}
    </View>
  );
}

/** A file answer as one attachment row: preview, name, type and size; tap to view. */
function Attachment({
  file,
  opening,
  onOpen,
  onRemove,
  removeLabel,
}: {
  file: ProjectFile;
  /** The file is downloading before it opens. */
  opening: boolean;
  onOpen: () => void;
  onRemove?: () => void;
  removeLabel: string;
}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: 12, paddingTop: 4 }}>
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityLabel={`${file.fileName}, ${fileSummary(file)}`}
        accessibilityState={{ busy: opening }}
        disabled={opening}
        onPress={onOpen}
        style={{ alignItems: "center", flex: 1, flexDirection: "row", gap: 12 }}
      >
        <Thumbnail file={file} width={44} height={44} label={file.fileName} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            numberOfLines={accessibilityText ? undefined : 1}
            style={{ color: colors.label, fontSize: type.body.fontSize }}
          >
            {file.fileName}
          </Text>
          <Text style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}>
            {fileSummary(file)}
          </Text>
        </View>
        {opening ? <AppActivityIndicator color={colors.secondaryLabel} /> : null}
      </PressableFeedback>
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          hitSlop={10}
          onPress={onRemove}
        >
          <SymbolView
            name="xmark.circle.fill"
            tintColor={colors.tertiaryLabel}
            size={22}
            accessible={false}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

/** One photo of a photo-list answer: a square thumbnail with a corner remove button. */
function PhotoTile({
  file,
  label,
  onOpen,
  onRemove,
  removeLabel,
}: {
  file: ProjectFile;
  label: string;
  onOpen: () => void;
  onRemove?: () => void;
  removeLabel: string;
}) {
  return (
    <View style={{ height: PHOTO_HEIGHT, width: PHOTO_WIDTH }}>
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="imagebutton"
        accessibilityLabel={`${label}, ${file.fileName}`}
        onPress={onOpen}
      >
        <Thumbnail file={file} width={PHOTO_WIDTH} height={PHOTO_HEIGHT} label={file.fileName} />
      </PressableFeedback>
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${removeLabel}, ${file.fileName}`}
          hitSlop={8}
          onPress={onRemove}
          style={{ position: "absolute", right: 8, top: 8 }}
        >
          <SymbolView
            name="xmark.circle.fill"
            tintColor="rgba(255,255,255,0.92)"
            size={24}
            accessible={false}
          />
        </Pressable>
      ) : null}
    </View>
  );
}
