import { useCallback, useEffect, useState } from 'react';

export interface AsyncState<T> { data: T | undefined; error: Error | undefined; loading: boolean; reload: () => void }

function toError(err: unknown): Error { return err instanceof Error ? err : new Error(String(err)); }

/**
 * Runs `fn` on mount, when `deps` change, and on `reload()`. Only the newest run may publish.
 * State changes happen in promise callbacks, never synchronously inside the effect.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => { if (live) setState((s) => ({ ...s, loading: true, error: undefined })); return fn(); })
      .then(
        (data) => { if (live) setState({ data, loading: false }); },
        (err: unknown) => { if (live) setState((s) => ({ data: s.data, loading: false, error: toError(err) })); },
      );
    return () => { live = false; };
    // fn is recreated every render; deps is the caller's statement of what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.error, loading: state.loading, reload };
}

export function errorText(err: unknown): string {
  if (err instanceof Error) return err.message || 'Something went wrong.';
  return String(err);
}
