// #935.

/** Must match apps/mobile/app.json and app.config.ts. */
const PACKAGES = ["com.hackudc.os", "com.hackudc.os.debug"];

export function certFingerprints(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter((item) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(item));
}

/** Without fingerprints, company-tag links open the web page. */
export function assetLinks(fingerprintsEnv: string | undefined) {
  const certs = certFingerprints(fingerprintsEnv);
  if (certs.length === 0) return [];
  return PACKAGES.map((packageName) => ({
    relation: [
      "delegate_permission/common.handle_all_urls",
      ...(packageName === "com.hackudc.os" ? ["delegate_permission/common.get_login_creds"] : []),
    ],
    target: {
      namespace: "android_app",
      package_name: packageName,
      sha256_cert_fingerprints: certs,
    },
  }));
}
