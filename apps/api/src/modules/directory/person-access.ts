export const personReader = {
  routeAccessPolicy: {
    kind: "contextual" as const,
    policy: "directory-person-access",
    resource: { source: "params" as const, field: "userId" },
  },
};
