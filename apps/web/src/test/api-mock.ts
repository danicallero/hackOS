import { vi } from "vitest";

// Use with `vi.mock("@/lib/api", () => import("@/test/api-mock"))`.
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const isNotFoundError = (err: unknown) => (err as { status?: number })?.status === 404;

export const api = { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() };
