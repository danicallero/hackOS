/**
 * H45/H47, H28: organizers paste decimal or DMS coordinates; the API takes signed
 * decimals. O is Spanish "Oeste".
 */

const DMS_PART =
  /(\d{1,3})\s*[°º]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*[′’'])?\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*[″”"])?\s*([NSEWO])?/;

const LAT_HEMISPHERES = new Set(["N", "S"]);
const LON_HEMISPHERES = new Set(["E", "W", "O"]);
const NEGATIVE_HEMISPHERES = new Set(["S", "W", "O"]);

function toNumber(part: string | undefined): number {
  return part ? Number(part.replace(",", ".")) : 0;
}

function fromDmsMatch(match: RegExpMatchArray, axis: "lat" | "lon"): number | null {
  const [, degrees, minutes, seconds, hemisphereRaw] = match;
  const hemisphere = hemisphereRaw?.toUpperCase();
  if (hemisphere && !(axis === "lat" ? LAT_HEMISPHERES : LON_HEMISPHERES).has(hemisphere)) {
    return null;
  }
  const value = toNumber(degrees) + toNumber(minutes) / 60 + toNumber(seconds) / 3600;
  if (toNumber(minutes) >= 60 || toNumber(seconds) >= 60) return null;
  const signed = hemisphere && NEGATIVE_HEMISPHERES.has(hemisphere) ? -value : value;
  return Math.abs(signed) <= (axis === "lat" ? 90 : 180) ? round6(signed) : null;
}

/** About 0.1 m of precision. */
function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Null when unparseable or out of range. */
export function parseCoordinate(input: string, axis: "lat" | "lon"): number | null {
  const raw = input.trim();
  if (!raw) return null;

  if (/^[-+]?\d{1,3}(?:[.,]\d+)?$/.test(raw)) {
    const value = Number(raw.replace(",", "."));
    return Math.abs(value) <= (axis === "lat" ? 90 : 180) ? value : null;
  }

  const match = raw.match(new RegExp(`^${DMS_PART.source}$`, "i"));
  return match ? fromDmsMatch(match, axis) : null;
}

/**
 * Null when not clearly a pair, so callers fall back to single-field handling.
 * DMS pairs come in either order.
 */
export function parseCoordinatePair(input: string): { lat: number; lon: number } | null {
  const raw = input.trim();

  if (raw.includes("°") || raw.includes("º")) {
    const matches = [...raw.matchAll(new RegExp(DMS_PART.source, "gi"))];
    if (matches.length !== 2) return null;
    const byAxis = (axis: "lat" | "lon") =>
      matches
        .filter((m) =>
          (axis === "lat" ? LAT_HEMISPHERES : LON_HEMISPHERES).has(m[4]?.toUpperCase() ?? ""),
        )
        .map((m) => fromDmsMatch(m, axis))[0];
    const lat = byAxis("lat");
    const lon = byAxis("lon");
    return lat != null && lon != null ? { lat, lon } : null;
  }

  // A bare "43,33" is a Spanish decimal, not a pair: a comma separates only when
  // followed by a space or both numbers use dot decimals.
  const pair =
    raw.match(/^([-+]?\d{1,3}(?:\.\d+)?)\s*,\s+([-+]?\d{1,3}(?:[.,]\d+)?)$/) ??
    raw.match(/^([-+]?\d{1,3}\.\d+)\s*,\s*([-+]?\d{1,3}(?:\.\d+)?)$/) ??
    raw.match(/^([-+]?\d{1,3}(?:[.,]\d+)?)\s*;\s*([-+]?\d{1,3}(?:[.,]\d+)?)$/) ??
    raw.match(/^([-+]?\d{1,3}(?:[.,]\d+)?)\s+([-+]?\d{1,3}(?:[.,]\d+)?)$/);
  if (!pair) return null;
  const lat = parseCoordinate(pair[1], "lat");
  const lon = parseCoordinate(pair[2], "lon");
  return lat != null && lon != null ? { lat, lon } : null;
}
