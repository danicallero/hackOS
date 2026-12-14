/**
 * The app's one way to report a failed action. Screens call `showError`; the
 * topmost mounted `ErrorToastHost` draws it (a sheet mounts its own host
 * because a native modal covers the root one).
 */
export interface ToastError {
  message: string;
  /** Only for transient failures (network, timeout, 429, 5xx): R038. */
  onRetry?: () => void;
}

let current: ToastError | null = null;
const hosts: symbol[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function showError(error: string | ToastError): void {
  // A new object restarts the toast's entrance and countdown, also for the same message.
  current = typeof error === "string" ? { message: error } : { ...error };
  emit();
}

export function dismissError(): void {
  if (!current) return;
  current = null;
  emit();
}

export function currentError(): ToastError | null {
  return current;
}

export function subscribeErrors(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function registerErrorHost(id: symbol): () => void {
  hosts.push(id);
  emit();
  return () => {
    hosts.splice(hosts.indexOf(id), 1);
    emit();
  };
}

export function isActiveErrorHost(id: symbol): boolean {
  return hosts[hosts.length - 1] === id;
}

export function resetErrorToast(): void {
  current = null;
  hosts.length = 0;
  emit();
}
