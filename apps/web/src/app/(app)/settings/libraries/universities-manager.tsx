"use client";

import { DirectoryCatalog } from "./directory-catalog";
import { UNIVERSITIES } from "./directory-definitions";

export function UniversitiesManager() {
  return <DirectoryCatalog definition={UNIVERSITIES} />;
}
