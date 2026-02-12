import { useState, useEffect, useRef, useCallback } from 'react';
import type { NodeType, ChangeEntry } from '../api/client';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';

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
  const [status, setStatus] = useState<SSEStatus>('disconnected');
  const [events, setEvents] = useState<SSEEvent[]>([]);
  const esRef = useRef<EventSource | null>(null);

  const connect = useCallback(() => {
    if (esRef.current) {
      esRef.current.close();
    }

    const params = new URLSearchParams();
    for (const t of typeFilters) {
      params.append('type', t);
    }
    const url = `${API_BASE}/subscribe${params.toString() ? '?' + params.toString() : ''}`;

    setStatus('connecting');
    const es = new EventSource(url);
    esRef.current = es;

    es.onopen = () => {
      setStatus('connected');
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
      setStatus('error');
      // EventSource will auto-reconnect
    };
  }, [typeFilters.join(','), maxEvents]);

  const disconnect = useCallback(() => {
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }
    setStatus('disconnected');
  }, []);

  useEffect(() => {
    if (enabled) {
      connect();
    } else {
      disconnect();
    }
    return () => disconnect();
  }, [enabled, connect, disconnect]);

  const clearEvents = useCallback(() => setEvents([]), []);

  return { status, events, clearEvents, connect, disconnect };
}
