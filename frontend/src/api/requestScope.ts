/** Owns a request timeout and forwards cancellation from the calling component. */
export function createRequestScope(signal?: AbortSignal, timeoutMs = 10000) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, timeoutMs);
  return {
    controller,
    dispose() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    },
  };
}
