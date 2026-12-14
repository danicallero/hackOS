"use client";

import { DirectoryCatalog } from "./directory-catalog";
import { DEGREES } from "./directory-definitions";

export function DegreesManager() {
  return <DirectoryCatalog definition={DEGREES} />;
}
