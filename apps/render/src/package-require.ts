import { createRequire } from "node:module";

/** Resolves and loads files from the packages @hackos/render depends on. */
export const packageRequire = createRequire(import.meta.url);
