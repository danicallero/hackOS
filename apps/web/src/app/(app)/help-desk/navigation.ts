/** H64-H66: an allowlist, so a crafted return destination is refused. */
export function requestListSource(value: string | null): string | null {
  return value &&
    /^\/help-desk(?:\/(?:requests|inbox))?\?tab=(?:help|mine|open|claims)$/.test(value)
    ? value
    : null;
}
