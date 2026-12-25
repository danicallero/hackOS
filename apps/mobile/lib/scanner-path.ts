/**
 * Surfaces that mount QrCamera/NfcReader (general scanner, activity scanner,
 * person operations under every tab): a prompt waits until the operator
 * leaves them.
 */
export function isScannerPath(pathname: string): boolean {
  return (
    /^\/scan(\/|$)/.test(pathname) ||
    /^\/activities\/\d+(\/|$)/.test(pathname) ||
    /^\/(activities|others)\/person(\/|$)/.test(pathname)
  );
}
