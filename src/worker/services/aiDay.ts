const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export const jstDay = (now: number): string =>
  new Date(now + JST_OFFSET_MS).toISOString().slice(0, 10);
