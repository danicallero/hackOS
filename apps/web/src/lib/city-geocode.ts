import {
  canonicalRegion,
  countryCode as countryCodeFor,
  countryName,
  placeKey,
  spanishCommunity,
  spanishProvinceCapital,
} from "@hackos/shared/places";

// H27: no network. Unknown cities fall back to the province capital, then the
// region's largest place, then the national capital, so every attendee still counts.

interface CityIndex {
  countries: string[];
  regions: string[];
  rows: [
    name: string,
    ascii: string | 0,
    region: number,
    country: number,
    lat: number,
    lon: number,
    district?: 1,
  ][];
  capitals: Record<string, [lat: number, lon: number]>;
}

export interface CityPlace {
  /** "City, Province, Country". */
  label: string;
  n: number;
  lat: number;
  lon: number;
  /** Only the region or country could be placed. */
  approximate: boolean;
  region: string;
}

export interface PlacedCities {
  places: CityPlace[];
  /** Country not recognized either. */
  unplaced: number;
}

interface Candidate {
  region: Set<string>;
  district: boolean;
  country: string;
  lat: number;
  lon: number;
}

// Articles that GeoNames and answers disagree on.
const ARTICLE = /^(?:o|a|os|as|el|la|los|las|els|les|l) (?=\S)/;
const bare = (spelling: string) => spelling.replace(ARTICLE, "");
// Short words ("y", "de") do not count when matching regions.
const words = (text: string) =>
  new Set(
    placeKey(text)
      .split(" ")
      .filter((word) => word.length > 3),
  );

/** A missing province leaves two parts. */
export function parseCityLabel(label: string): {
  city: string;
  province: string;
  country: string;
} {
  const parts = label.split(",").map((part) => part.trim());
  if (parts.length >= 3) {
    const country = parts.pop() ?? "";
    const province = parts.pop() ?? "";
    return { city: parts.join(", "), province, country };
  }
  const [city = "", other = ""] = parts;
  return countryCodeFor(other)
    ? { city, province: "", country: other }
    : { city, province: other, country: "" };
}

/** Keeps row order. */
export function placeCities(
  index: CityIndex,
  rows: Array<{ label: string; n: number }>,
): PlacedCities {
  const byName = new Map<string, Candidate[]>();
  const byBareName = new Map<string, Candidate[]>();
  const regions: Candidate[] = [];
  const add = (map: Map<string, Candidate[]>, spelling: string, candidate: Candidate) => {
    const list = map.get(spelling) ?? [];
    // Rows are sorted by population, so the first candidate is the largest.
    if (!list.includes(candidate)) list.push(candidate);
    map.set(spelling, list);
  };
  const seenRegions = new Set<string>();
  for (const [name, ascii, region, country, lat, lon, district] of index.rows) {
    const candidate: Candidate = {
      region: words(
        canonicalRegion(index.regions[region] ?? "", countryName(index.countries[country] ?? "")),
      ),
      district: district === 1,
      country: index.countries[country] ?? "",
      lat,
      lon,
    };
    for (const spelling of ascii ? [name, ascii] : [name]) {
      add(byName, placeKey(spelling), candidate);
      add(byBareName, bare(placeKey(spelling)), candidate);
    }
    if (!seenRegions.has(`${country}:${region}`)) {
      seenRegions.add(`${country}:${region}`);
      regions.push(candidate);
    }
  }

  const places: CityPlace[] = [];
  let unplaced = 0;
  for (const row of rows) {
    if (row.n <= 0) continue;
    const parts = parseCityLabel(row.label);
    const code = parts.country ? countryCodeFor(parts.country) : null;
    const inCountry = (candidate: Candidate) => !code || candidate.country === code;
    const exact = (byName.get(placeKey(parts.city)) ?? []).filter(inCountry);
    const candidates = exact.length
      ? exact
      : (byBareName.get(bare(placeKey(parts.city))) ?? []).filter(inCountry);
    const regionName =
      spanishCommunity(parts.province, parts.country) ??
      canonicalRegion(parts.province, parts.country);
    const province = words(regionName);
    const region = `${code ?? placeKey(parts.country)}:${placeKey(regionName)}`;
    const match =
      candidates.find((candidate) => [...province].some((word) => candidate.region.has(word))) ??
      candidates.find((candidate) => !candidate.district) ??
      candidates[0];
    if (match) {
      places.push({
        label: row.label,
        n: row.n,
        lat: match.lat,
        lon: match.lon,
        approximate: false,
        region,
      });
      continue;
    }
    const capitalName = spanishProvinceCapital(parts.province, parts.country);
    const provinceCapital = capitalName
      ? (byName.get(placeKey(capitalName)) ?? []).find(inCountry)
      : undefined;
    if (provinceCapital) {
      places.push({
        label: row.label,
        n: row.n,
        lat: provinceCapital.lat,
        lon: provinceCapital.lon,
        approximate: true,
        region,
      });
      continue;
    }
    const inRegion = province.size
      ? regions.find(
          (candidate) =>
            inCountry(candidate) && [...province].some((word) => candidate.region.has(word)),
        )
      : undefined;
    if (inRegion) {
      places.push({
        label: row.label,
        n: row.n,
        lat: inRegion.lat,
        lon: inRegion.lon,
        approximate: true,
        region,
      });
      continue;
    }
    const capital = code ? index.capitals[code] : undefined;
    if (capital) {
      places.push({
        label: row.label,
        n: row.n,
        lat: capital[0],
        lon: capital[1],
        approximate: true,
        region,
      });
      continue;
    }
    unplaced += row.n;
  }
  return { places, unplaced };
}

let indexPromise: Promise<CityIndex> | null = null;
export function loadCityIndex(): Promise<CityIndex> {
  indexPromise ??= import("@/lib/data/cities.json").then(
    (module) => (module.default ?? module) as unknown as CityIndex,
  );
  indexPromise.catch(() => {
    indexPromise = null;
  });
  return indexPromise;
}
