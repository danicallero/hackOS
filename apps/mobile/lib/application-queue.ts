/** H13: the list an application was opened from, so the next one opens without going back. */
let queue: number[] = [];

export const setApplicationQueue = (ids: number[]) => {
  queue = ids;
};

/** The neighbours of an application, or none when it was opened from elsewhere. */
export function applicationNeighbours(id: number) {
  const at = queue.indexOf(id);
  return at < 0 ? null : { previous: queue[at - 1] ?? null, next: queue[at + 1] ?? null };
}
