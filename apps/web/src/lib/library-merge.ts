export interface MergeValue {
  id: number;
  name: string;
  /** What a merge would move away from this value. */
  usage: number;
}

export interface MergeRequest {
  ids: readonly number[];
  /** The ids are a suggestion, so each of them can be taken out. */
  suggested?: boolean;
}

/** Goes through the suggested groups. Merging or dismissing one moves on to the next. */
export interface DuplicateReview {
  position: number;
  total: number;
  onMove: (position: number) => void;
  onDismiss: () => Promise<unknown>;
}
