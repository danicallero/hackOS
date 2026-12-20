import type { ComponentProps } from "react";
import type { PanelTone } from "@/components/common/chart-panel";
import type { Modal } from "@/components/common/modal";
import type { SidePanelEditor } from "@/components/common/side-panel-editor";
import type { Alert } from "@/components/ui/alert";
import type { Button } from "@/components/ui/button";
import type { Input } from "@/components/ui/input";
import type { Section } from "@/components/ui/surface";
import type { Tone } from "@/lib/tones";

/**
 * The variants each documented component accepts, typed against the component's
 * own props: a variant added or removed there fails the type check here until
 * the list (and so the page) is updated.
 */
type Listed<All, List extends readonly All[]> = [Exclude<All, List[number]>] extends [never]
  ? true
  : never;
type Assert<T extends true> = T;

type ButtonProps = ComponentProps<typeof Button>;

export const BUTTON_VARIANTS = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const satisfies readonly NonNullable<ButtonProps["variant"]>[];
export const BUTTON_SIZES = [
  "default",
  "xs",
  "lg",
  "icon",
  "icon-xs",
] as const satisfies readonly NonNullable<ButtonProps["size"]>[];
export type ButtonVariantsListed = Assert<
  Listed<NonNullable<ButtonProps["variant"]>, typeof BUTTON_VARIANTS>
>;
export type ButtonSizesListed = Assert<
  Listed<NonNullable<ButtonProps["size"]>, typeof BUTTON_SIZES>
>;

export const TONES = [
  "neutral",
  "brand",
  "success",
  "warning",
  "danger",
  "info",
] as const satisfies readonly Tone[];
export type TonesListed = Assert<Listed<Tone, typeof TONES>>;

type AlertVariant = NonNullable<ComponentProps<typeof Alert>["variant"]>;
export const ALERT_VARIANTS = [
  "default",
  "destructive",
  "warning",
  "success",
] as const satisfies readonly AlertVariant[];
export type AlertVariantsListed = Assert<Listed<AlertVariant, typeof ALERT_VARIANTS>>;

type InputSize = NonNullable<ComponentProps<typeof Input>["size"]>;
export const INPUT_SIZES = ["default", "lg"] as const satisfies readonly InputSize[];
export type InputSizesListed = Assert<Listed<InputSize, typeof INPUT_SIZES>>;

type ModalSize = NonNullable<ComponentProps<typeof Modal>["size"]>;
export const MODAL_SIZES = ["sm", "md", "lg", "xl"] as const satisfies readonly ModalSize[];
export type ModalSizesListed = Assert<Listed<ModalSize, typeof MODAL_SIZES>>;

type EditorSize = NonNullable<ComponentProps<typeof SidePanelEditor>["size"]>;
export const EDITOR_SIZES = [
  "default",
  "wide",
  "expanded",
] as const satisfies readonly EditorSize[];
export type EditorSizesListed = Assert<Listed<EditorSize, typeof EDITOR_SIZES>>;

type SurfacePadding = NonNullable<ComponentProps<typeof Section>["padding"]>;
export const SURFACE_PADDINGS = [
  "none",
  "compact",
  "default",
  "spacious",
] as const satisfies readonly SurfacePadding[];
export type SurfacePaddingsListed = Assert<Listed<SurfacePadding, typeof SURFACE_PADDINGS>>;

export const PANEL_TONES = [
  "neutral",
  "success",
  "danger",
  "warning",
  "info",
] as const satisfies readonly PanelTone[];
export type PanelTonesListed = Assert<Listed<PanelTone, typeof PANEL_TONES>>;

export const union = (values: readonly string[]) => values.join(" | ");
