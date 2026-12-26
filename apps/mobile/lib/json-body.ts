/**
 * The body and the header of a JSON request, to spread into `apiFetch`'s options. No value sends
 * neither: the API refuses an empty body declared as JSON.
 */
export function jsonBody(value: unknown, headers?: Record<string, string>) {
  if (value === undefined) return headers ? { headers } : {};
  return {
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(value),
  };
}
