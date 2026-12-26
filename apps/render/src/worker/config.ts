import { findWorkspaceRoot } from "../brand/library.js";

export const SECRET_MIN_LENGTH = 32;

export interface WorkerConfig {
  secret: string;
  port: number;
  timeoutMs: number;
  brandRoots: { repo: string; brandDir: string | null };
}

export function readWorkerConfig(env: NodeJS.ProcessEnv): WorkerConfig {
  const secret = env.RENDER_SECRET ?? "";
  if (secret.length < SECRET_MIN_LENGTH) {
    throw new Error(`RENDER_SECRET must have at least ${SECRET_MIN_LENGTH} characters`);
  }
  return {
    secret,
    port: wholeNumber(env, "RENDER_PORT", 3002, 65_535),
    timeoutMs: wholeNumber(env, "RENDER_TIMEOUT_SECONDS", 300, 3600) * 1000,
    brandRoots: {
      repo: env.HACKOS_REPO_DIR || findWorkspaceRoot(process.cwd()),
      brandDir: env.HACKOS_BRAND_DIR || null,
    },
  };
}

function wholeNumber(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number): number {
  const value = Number(env[name] || fallback);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be a whole number from 1 to ${max}`);
  }
  return value;
}
