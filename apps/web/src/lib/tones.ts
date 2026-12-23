/** Shared so status colors mean the same everywhere; values are theme tokens, never hex. */
export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

export const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-muted-foreground",
  brand: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  info: "bg-info",
};

export const TONE_ICON: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  brand: "text-primary",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  info: "text-info",
};

export const TONE_WASH: Record<Tone, string> = {
  neutral: "bg-muted",
  brand: "bg-primary/10",
  success: "bg-success/10",
  warning: "bg-warning/20 dark:bg-warning/10",
  danger: "bg-destructive/10",
  info: "bg-info/10",
};
