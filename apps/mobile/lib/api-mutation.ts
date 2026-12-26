import { apiFetch } from "./api";
import { jsonBody } from "./json-body";

export function apiMutation<T>(path: string, body?: unknown, method = "POST"): Promise<T> {
  return apiFetch<T>(path, { method, ...jsonBody(body) });
}
