"use client";

import { useMemo } from "react";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";

export interface AudienceRole {
  id: number;
  name: string;
}

/**
 * H59. Without schedule access there is no list, so `role:<id>` audiences read as
 * a generic "Roles".
 */
export function useAudienceRoles({ enabled = true }: { enabled?: boolean } = {}) {
  const resource = useServerResource(
    ["schedule", "audience-roles"],
    (signal) => api.get<AudienceRole[]>("/api/schedule/audience-roles", { signal }),
    { enabled },
  );
  const roles = Array.isArray(resource.data) ? resource.data : [];
  const names = useMemo(() => new Map(roles.map((role) => [role.id, role.name])), [roles]);
  return {
    roles,
    names,
    error: resource.error,
    loading: resource.loading,
    reload: resource.reload,
  };
}
