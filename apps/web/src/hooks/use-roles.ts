"use client";

import { PERMISSIONS_RESOURCES } from "@/lib/permissions-resources";
import { rolesApi } from "@/lib/roles-api";
import type { RoleSummary } from "@/lib/types";
import { useServerResource } from "./use-server-resource";

/** A failed read is `error`, never an empty list that reads as "no roles exist". */
export function useRoles({ enabled = true }: { enabled?: boolean } = {}): {
  roles: RoleSummary[];
  error: unknown;
  reload: () => Promise<unknown>;
} {
  const { data, error, reload } = useServerResource(
    PERMISSIONS_RESOURCES.roles,
    (signal) => rolesApi.list(signal),
    { enabled },
  );
  return { roles: data ?? [], error, reload };
}
