import { useState, useEffect, useCallback } from 'react';
import { API_BASE, ApiError, api, getUserId, unwrap, userHeader, type ChangeEntry } from '../api/client';

export type SubscriptionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'ended';

// A browser EventSource doesn't expose the body of a refused request. The
// same request with fetch gets the refusal. If the server accepts it instead,
// the request is aborted at once.
async function refusalOf(url: string): Promise<Error> {
  const controller = new AbortController();
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.ok) return new Error(`The subscription ended (status ${response.status})`);
    const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
    return new ApiError(
      body?.code ?? response.headers.get('Nodoplex-Error-Code') ?? `http_${response.status}`,
      body?.message ?? response.statusText,
    );
  } catch (err) {
    return err instanceof Error ? err : new Error(String(err));
  } finally {
    controller.abort();
  }
}

interface UseSubscriptionOptions {
  slug: string;
  // The JSON text of the filter groups, or '' for the default filter group
  filterGroups: string;
  // The stored Change ID to continue from, or undefined to start at the latest Change ID
  startChangeId?: number;
  enabled: boolean;
  maxEntries?: number;
}

// Subscribes to the Changefeed of a Product, and keeps the newest Change Entries first
export function useSubscription({ slug, filterGroups, startChangeId, enabled, maxEntries = 100 }: UseSubscriptionOptions) {
  const [connectionStatus, setConnectionStatus] = useState<Exclude<SubscriptionStatus, 'disconnected'>>('connecting');
  const [entries, setEntries] = useState<ChangeEntry[]>([]);
  // The Change ID of the last Change Entry that the subscription pushed, which
  // a client stores to continue from it later
  const [lastChangeId, setLastChangeId] = useState<number>();
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!enabled || !slug) return;
    let current = true;
    let source: EventSource | undefined;

    // Without a stored Change ID, start at the latest Change ID, so the
    // subscription misses nothing if it connects again before its first
    // message. After a message, the EventSource sends the id of the last
    // message in Last-Event-ID, and the server reads the start Change ID from
    // that header instead.
    const start =
      startChangeId !== undefined
        ? Promise.resolve({ latestChangeId: startChangeId })
        : unwrap(api.GET('/products/{slug}/latest-change-id', { params: { path: { slug }, header: userHeader() } }));
    start.then(
      ({ latestChangeId }) => {
        if (!current) return;
        // An EventSource can't set headers, so the user ID goes in the query
        const params = new URLSearchParams({ userId: getUserId(), startChangeId: String(latestChangeId) });
        if (filterGroups) params.set('filterGroups', filterGroups);
        const url = `${API_BASE}/products/${encodeURIComponent(slug)}/subscribe?${params}`;
        const es = new EventSource(url);
        source = es;

        es.onopen = () => {
          setConnectionStatus('connected');
          setError(null);
        };
        es.onmessage = (e: MessageEvent<string>) => {
          const entry = JSON.parse(e.data) as ChangeEntry;
          setEntries((prev) => [entry, ...prev].slice(0, maxEntries));
          setLastChangeId(entry.changeId);
        };
        // The server ends a subscription with an `end` message that holds an Error
        es.addEventListener('end', (e: MessageEvent<string>) => {
          es.close();
          setConnectionStatus('ended');
          const body = JSON.parse(e.data) as { code: string; message: string };
          setError(new ApiError(body.code, body.message));
        });
        es.onerror = () => {
          if (es.readyState !== EventSource.CLOSED) {
            // The EventSource connects again by itself
            setConnectionStatus('reconnecting');
            return;
          }
          setConnectionStatus('ended');
          refusalOf(url).then((err) => current && setError(err));
        };
      },
      (err) => {
        if (!current) return;
        setConnectionStatus('ended');
        setError(err);
      },
    );

    return () => {
      current = false;
      source?.close();
      setConnectionStatus('connecting');
      setError(null);
    };
  }, [slug, filterGroups, startChangeId, enabled, maxEntries]);

  const status: SubscriptionStatus = enabled ? connectionStatus : 'disconnected';
  const clearEntries = useCallback(() => setEntries([]), []);

  return { status, entries, error, clearEntries, lastChangeId };
}
