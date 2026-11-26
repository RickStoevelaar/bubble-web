/**
 * Registry of reviewed arcade-level batches (the human-style review against the original screenshots, Task 5b).
 * Pure data. sha256 = sha256 of JSON.stringify(arcadeLevels.slice(from - 1, to)) of the committed
 * shared/src/levels/arcade-levels.json: a pinned batch never changes silently (a later batch that has to touch an
 * earlier round updates that hash in the same commit). Verified by shared/test/arcade-batches.test.ts.
 */
export interface ArcadeBatch {
  name: string;
  /** First and last round of the batch, inclusive. */
  from: number;
  to: number;
  sha256: string;
}

export const ARCADE_BATCHES: readonly ArcadeBatch[] = [
  { name: "arcade 1-10", from: 1, to: 10, sha256: "3b612bd6c987fc943a577c334f93446fad5096a7972b3e196b1d0a2144b00eb0" },
];
