/** @import { LabProblem } from "../server.js" */

/** A request the lab refused, with what to show and where. */
export class Refusal extends Error {
  /** @param {LabProblem} problem */
  constructor({ message, parts }) {
    super(message);
    this.parts = parts;
  }
}

/**
 * @param {string} path
 * @param {RequestInit} [init]
 */
export async function request(path, init) {
  const response = await fetch(path, init);
  if (!response.ok) throw new Refusal(await response.json());
  return response;
}

/**
 * @param {string} path
 * @param {RequestInit} [init]
 */
export const ask = async (path, init) => (await request(path, init)).json();

/** @param {unknown} error */
export const reasonOf = (error) =>
  error instanceof Refusal
    ? error.message
    : "The lab does not answer. Is the command still running?";

/**
 * @template {HTMLElement} Kind
 * @param {string} id
 * @param {new () => Kind} kind
 */
export function byId(id, kind) {
  const found = document.getElementById(id);
  if (!(found instanceof kind)) throw new Error(`No #${id}`);
  return found;
}
