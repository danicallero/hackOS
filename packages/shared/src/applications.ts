/**
 * Applications module (H12, H56): file fields carry an optional
 * shareable_with_sponsors flag; the applicant's per-response consent is
 * stored as a sibling key in the free-form `responses` jsonb, next to the
 * uploaded file's own key. Both API and web import this convention from one
 * place so the `__shared_with_sponsors` suffix never drifts between them.
 */
export function sponsorShareKey(fieldKey: string): string {
  return `${fieldKey}__shared_with_sponsors`;
}

/**
 * H11/H12 reserved question keys: a form field whose `key` matches one
 * (case-insensitive) is synced with the matching `users` profile column. Adding
 * one takes, besides the entry here: the `users` column, exposure on `GET /api/me`
 * and the web `Me` type, a sync on submit in
 * apps/api/src/modules/applications/service.ts (see `extractDni`), prefill in
 * apps/web/src/app/(app)/my-applications/[id]/page.tsx, and copy in
 * `RESERVED_KEY_DESC` (apps/web/src/components/forms/questions-card.tsx).
 */
export const RESERVED_FIELD_KEYS = [{ key: "dni" }] as const;

/**
 * H11, H12: the section of the shirt size and dietary questions the platform adds to a form. A form
 * stores it only to place it before another section; otherwise it comes last. The `__` prefix cannot
 * collide with builder-generated section keys.
 */
export const LOGISTICS_SECTION_KEY = "__logistics__";
