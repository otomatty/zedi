const DAY_MS = 86_400_000;
const JST_OFFSET_MS = 9 * 3_600_000;

export const msUntilJstMidnight = (now: number): number =>
  DAY_MS - ((now + JST_OFFSET_MS) % DAY_MS);
