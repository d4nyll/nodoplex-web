import { useState, useEffect, useCallback } from 'react';
import { NAMESPACE, type NodeType } from '../api/client';

const API_BASE = import.meta.env.NODOPLEX_API_URL ?? 'http://localhost:8080';

export type SSEStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface SSEEvent {
  changeId: number;
  action: string;
  nodeType: string;
  nodeId: string;
  node?: Record<string, unknown>;
  previous?: Record<string, unknown>;
  timestamp: string;
}

interface UseSSEOptions {
  typeFilters?: NodeType[];
  enabled?: boolean;
  maxEvents?: number;
}

export function useSSE(options: UseSSEOptions = {}) {
  const { typeFilters = [], enabled = true, maxEvents = 100 } = options;
  // Status of the current EventSource, 'connecting' until it opens
  const [connectionStatus, setConnectionStatus] = useState<Exclude<SSEStatus, 'disconnected'>>('connecting');
  const [events, setEvents] = useState<SSEEvent[]>([]);
  const typeKey = typeFilters.join(',');

  useEffect(() => {
    if (!enabled) return;

    const params = new URLSearchParams();
    for (const t of typeKey.split(',').filter(Boolean)) {
      params.append('type', t);
    }
    const url = `${API_BASE}/namespaces/${encodeURIComponent(NAMESPACE)}/subscribe${params.toString() ? '?' + params.toString() : ''}`;

    const es = new EventSource(url);

    es.onopen = () => {
      setConnectionStatus('connected');
    };

    const handleEvent = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data) as SSEEvent;
        setEvents((prev) => [data, ...prev].slice(0, maxEvents));
      } catch {
        // ignore malformed events
      }
    };

    es.addEventListener('node.created', handleEvent);
    es.addEventListener('node.updated', handleEvent);
    es.addEventListener('node.deleted', handleEvent);

    es.onerror = () => {
      setConnectionStatus('error');
      // EventSource will auto-reconnect
    };

    return () => {
      es.close();
      setConnectionStatus('connecting');
    };
  }, [enabled, typeKey, maxEvents]);

  const status: SSEStatus = enabled ? connectionStatus : 'disconnected';

  const clearEvents = useCallback(() => setEvents([]), []);

  return { status, events, clearEvents };
}
