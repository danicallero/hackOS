/** Holds one task at a time and can cancel it. */
export class Slot {
  #current: { controller: AbortController; ended: Promise<void> } | null = null;

  get taken(): boolean {
    return this.#current !== null;
  }

  /** The caller looks at `taken` first; the slot is taken before this returns. */
  async run<T>(task: (controller: AbortController) => Promise<T>): Promise<T> {
    if (this.#current) throw new Error("The slot is taken");
    const controller = new AbortController();
    let release = () => {};
    const ended = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.#current = { controller, ended };
    try {
      return await task(controller);
    } finally {
      this.#current = null;
      release();
    }
  }

  /** Settles once the task has cleaned up after itself. */
  async cancel(): Promise<void> {
    this.#current?.controller.abort();
    await this.#current?.ended;
  }
}
