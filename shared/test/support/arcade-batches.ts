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
  { name: "arcade 11-20", from: 11, to: 20, sha256: "b5e422ba14675c4fc4d18203574c013ec7c4681a78a732804ee17a637927e1c2" },
  { name: "arcade 21-30", from: 21, to: 30, sha256: "0a0b5af2dd9952530bc30e451738f2b4b8c1ad5f64d35703afc747015b03f212" },
  { name: "arcade 31-40", from: 31, to: 40, sha256: "8781e17836ed0fd522ca9da5b90d5dab828320cc5926951c328b4261401205fa" },
  { name: "arcade 41-50", from: 41, to: 50, sha256: "5e4300e7e02424bfc95766abf2d3b30b2ce0baf1af2144f3a197c578089e9001" },
  { name: "arcade 51-60", from: 51, to: 60, sha256: "98f80e318450205b908b17e59f62b31507e46260ecbee2144a9b8f21589ea474" },
  { name: "arcade 61-70", from: 61, to: 70, sha256: "e82e9734429f1969e3700dd0122240f619733d625738ad65b948ecf70042ae07" },
  { name: "arcade 71-80", from: 71, to: 80, sha256: "d1b7e8cf7398d17f068b152aad114e643da123657fe306bfaa69fd61a3abfe57" },
  { name: "arcade 81-90", from: 81, to: 90, sha256: "85fb2da992847a79eb300c66c161ab94eb67199c2e388a3c3308bcee61a59415" },
  { name: "arcade 91-99", from: 91, to: 99, sha256: "055a9b856af5bf8215bf54deabfe094cdf75b7761030f2c1a7f9238d7e67e891" },
];
