export function mergeAbortSignals(
  external: AbortSignal | undefined,
  internal: AbortController,
): AbortSignal {
  if (external === undefined) {
    return internal.signal;
  }
  return AbortSignal.any([external, internal.signal]);
}
