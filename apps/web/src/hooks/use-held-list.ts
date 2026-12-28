"use client";

import { createUseHeldList } from "@hackos/shared/held-list";
import { useState } from "react";

/** H50, H55 (docs/design/ui-standard.md §3): see `HeldList` for what stays and for how long. */
export const useHeldList = createUseHeldList(useState);
