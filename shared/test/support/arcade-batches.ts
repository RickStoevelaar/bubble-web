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
  { name: "arcade 11-20", from: 11, to: 20, sha256: "40ca3635ce7ae688ac6492c61e4f1c66ce93fbb0861c762206f5f7f7e17632dd" },
  { name: "arcade 21-30", from: 21, to: 30, sha256: "7a6d65928fb8eb56f3ecf837b229920ee3612a88d007de1b2f1199fe7c1857dc" },
  { name: "arcade 31-40", from: 31, to: 40, sha256: "70e9fd82b313785a7cb4a610c7a80ac4bcae43588ddc57515daf40b888f3a56c" },
  { name: "arcade 41-50", from: 41, to: 50, sha256: "c958b0b4e28c0edad7f868d9b098297cbce9c49bd252790f43b6f8a807ac1ead" },
  { name: "arcade 51-60", from: 51, to: 60, sha256: "2db16e8751c7e73fb1a033ca6a0787baf8d50845cc849621c0d8c757b695f092" },
  { name: "arcade 61-70", from: 61, to: 70, sha256: "7102977d85f986c04956c0c60c8cb2def296ac8078a2102e7090557756837789" },
  { name: "arcade 71-80", from: 71, to: 80, sha256: "07cb8855119eb8369d8a8c6f6392406366f6ade7af861d7824fbc6c19348aa8d" },
  { name: "arcade 81-90", from: 81, to: 90, sha256: "c84ad0b1a3edb6a2b0ca447df3937ae49d5ddb978c5a17a10abd445b75569220" },
  { name: "arcade 91-99", from: 91, to: 99, sha256: "df71eec3aa29592bb201658089dc854cb6bd0bd726e19c904dbded838357023b" },
];
