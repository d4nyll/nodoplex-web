import { useState, useCallback } from 'react';
import {
  api,
  NAMESPACE,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  type NodeType,
  type ChangeEntry,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { useSSE, type SSEStatus } from '../../hooks/useSSE';
import styles from './ActivityFeed.module.css';

function formatTime(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function ActivityFeed() {
  // SSE
  const [sseEnabled, setSSEEnabled] = useState(false);
  const [sseTypeFilters, setSSETypeFilters] = useState<NodeType[]>([]);
  const { status, events, clearEvents } = useSSE({
    typeFilters: sseTypeFilters,
    enabled: sseEnabled,
  });

  // Polling
  const [pollType, setPollType] = useState<NodeType>('task');
  const [pollSince, setPollSince] = useState('');
  const [pollResults, setPollResults] = useState<ChangeEntry[]>([]);
  const [pollLoading, setPollLoading] = useState(false);
  const [pollNextSince, setPollNextSince] = useState<number | undefined>();

  const toggleSSEType = (type: NodeType) => {
    setSSETypeFilters((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type],
    );
  };

  const handlePoll = useCallback(async () => {
    setPollLoading(true);
    try {
      const { data } = await api.GET('/namespaces/{namespace}/changes', {
        params: {
          path: { namespace: NAMESPACE },
          query: {
            type: pollType,
            since: pollSince ? Number(pollSince) : undefined,
            limit: 50,
          },
        },
      });
      if (data) {
        setPollResults(data.changes);
        setPollNextSince(data.nextSince);
      }
    } catch {
      // silently handle
    } finally {
      setPollLoading(false);
    }
  }, [pollType, pollSince]);

  const statusLabel: Record<SSEStatus, string> = {
    disconnected: 'Disconnected',
    connecting: 'Connecting...',
    connected: 'Connected',
    error: 'Reconnecting...',
  };

  return (
    <div className={styles.wrapper}>
      {/* SSE Live Feed */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <span className={styles.sectionTitle}>Live Changes (SSE)</span>
            <span className={`${styles.statusDot} ${styles[status]}`} />
            <span className={styles.statusText}>{statusLabel[status]}</span>
          </div>
          <div className={styles.controls}>
            {events.length > 0 && (
              <button className={styles.clearBtn} onClick={clearEvents}>Clear</button>
            )}
            <button
              className={styles.toggleBtn}
              onClick={() => setSSEEnabled((e) => !e)}
            >
              {sseEnabled ? 'Disconnect' : 'Connect'}
            </button>
          </div>
        </div>

        {sseEnabled && (
          <div className={styles.typeFilters}>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginRight: 'var(--space-1)' }}>Filter:</span>
            {sseTypeFilters.length === 0 && (
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>All types</span>
            )}
            {NODE_TYPES.map((t) => (
              <button
                key={t}
                className={`${styles.typeChip} ${sseTypeFilters.includes(t) ? styles.active : ''}`}
                onClick={() => toggleSSEType(t)}
                style={{
                  background: sseTypeFilters.includes(t) ? `var(--color-${t}-bg)` : 'transparent',
                  color: `var(--color-${t})`,
                  borderColor: sseTypeFilters.includes(t) ? `var(--color-${t})` : 'var(--border-default)',
                }}
              >
                {NODE_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        )}

        <div className={styles.eventList}>
          {events.length === 0 ? (
            <div className={styles.emptyEvents}>
              {sseEnabled
                ? 'Waiting for changes...'
                : 'Click Connect to start receiving live changes'}
            </div>
          ) : (
            events.map((evt, i) => (
              <div key={`${evt.changeId}-${i}`} className={styles.eventItem}>
                <span className={styles.eventTime}>{formatTime(evt.timestamp)}</span>
                <span className={`${styles.eventAction} ${styles[evt.action]}`}>
                  {evt.action}
                </span>
                <div className={styles.eventBody}>
                  <TypeBadge type={evt.nodeType as NodeType} />
                  <span className={styles.eventNodeTitle}>
                    {evt.node && typeof evt.node === 'object' && 'title' in evt.node
                      ? String(evt.node.title)
                      : evt.nodeId.slice(0, 8) + '...'}
                  </span>
                </div>
                <span className={styles.eventChangeId}>#{evt.changeId}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Poll Changes */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionTitle}>Poll Changes</span>
        </div>

        <div className={styles.pollForm}>
          <span className={styles.pollLabel}>Type:</span>
          <select
            className={styles.pollSelect}
            value={pollType}
            onChange={(e) => setPollType(e.target.value as NodeType)}
          >
            {NODE_TYPES.map((t) => (
              <option key={t} value={t}>{NODE_TYPE_LABELS[t]}</option>
            ))}
          </select>
          <span className={styles.pollLabel}>Since ID:</span>
          <input
            className={styles.pollInput}
            value={pollSince}
            onChange={(e) => setPollSince(e.target.value)}
            placeholder="0"
          />
          <button
            className={styles.pollBtn}
            onClick={handlePoll}
            disabled={pollLoading}
          >
            {pollLoading ? 'Fetching...' : 'Fetch'}
          </button>
          {pollNextSince != null && (
            <button
              className={styles.clearBtn}
              onClick={() => setPollSince(String(pollNextSince))}
              title="Use nextSince as the new since value"
              style={{ whiteSpace: 'nowrap' }}
            >
              Next →
            </button>
          )}
        </div>

        <div className={styles.eventList}>
          {pollResults.length === 0 ? (
            <div className={styles.emptyEvents}>
              Enter a changeId and click Fetch to see changes
            </div>
          ) : (
            pollResults.map((entry) => (
              <div key={entry.changeId} className={styles.eventItem}>
                <span className={styles.eventTime}>{formatTime(entry.timestamp)}</span>
                <span className={`${styles.eventAction} ${styles[entry.action]}`}>
                  {entry.action}
                </span>
                <div className={styles.eventBody}>
                  <TypeBadge type={entry.nodeType} />
                  <span className={styles.eventNodeTitle}>
                    {entry.node && 'title' in entry.node
                      ? String(entry.node.title)
                      : entry.nodeId.slice(0, 8) + '...'}
                  </span>
                </div>
                <span className={styles.eventChangeId}>#{entry.changeId}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
