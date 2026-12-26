export interface DiffPiece {
  text: string;
  change?: "added" | "removed";
}

/** Longer texts are shown whole: comparing every pair of words would stall the page. */
const MAX_WORDS = 800;

/** Null when the texts are too long to compare word by word. */
export function diffWords(before: string, after: string): DiffPiece[] | null {
  const left = before.split(/(\s+)/);
  const right = after.split(/(\s+)/);
  if (left.length > MAX_WORDS || right.length > MAX_WORDS) return null;
  const width = right.length + 1;
  const common = new Uint16Array((left.length + 1) * width);
  for (let i = left.length - 1; i >= 0; i -= 1)
    for (let j = right.length - 1; j >= 0; j -= 1)
      common[i * width + j] =
        left[i] === right[j]
          ? common[(i + 1) * width + j + 1]! + 1
          : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);

  const pieces: DiffPiece[] = [];
  const push = (text: string, change?: DiffPiece["change"]) => {
    const last = pieces.at(-1);
    if (last && last.change === change) last.text += text;
    else if (text) pieces.push(change ? { text, change } : { text });
  };
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      push(left[i]!);
      i += 1;
      j += 1;
    } else if (
      j >= right.length ||
      (i < left.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)
    ) {
      push(left[i]!, "removed");
      i += 1;
    } else {
      push(right[j]!, "added");
      j += 1;
    }
  }
  return pieces;
}
