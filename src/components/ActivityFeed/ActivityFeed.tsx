import { useState } from 'react';
import {
  shortTitle,
  api,
  optionalInt,
  unwrap,
  userHeader,
  type Change,
  type ChangeEntry,
  type Edge,
  type Node,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { useAppContext } from '../Layout/AppContext';
import { useSubscription, type SubscriptionStatus } from '../../hooks/useSubscription';
import { FilterGroupsEditor } from './FilterGroupsEditor';
import styles from './ActivityFeed.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

function formatTime(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

const KIND_LABELS: Record<Change['kind'], string> = {
  creation: 'created',
  update: 'updated',
  deletion: 'deleted',
};

function show(value: unknown): string {
  if (value === undefined) return '(none)';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

// What changed between the Node before and the Node after an update
function nodeDiff(before: Node, after: Node): string {
  const parts: string[] = [];
  for (const key of ['title', 'description', 'status', 'assignee'] as const) {
    if (before.fields[key] !== after.fields[key]) {
      parts.push(`${key}: ${show(before.fields[key])} → ${show(after.fields[key])}`);
    }
  }
  if (JSON.stringify(before.fields.outputs) !== JSON.stringify(after.fields.outputs)) {
    parts.push(`outputs: ${before.fields.outputs.length} → ${after.fields.outputs.length}`);
  }
  if (before.archivedMark !== after.archivedMark) parts.push(`archived mark: ${before.archivedMark} → ${after.archivedMark}`);
  if (before.archived !== after.archived) parts.push(`archived: ${before.archived} → ${after.archived}`);
  // The rest of the state of a Node is the Edges that point from it
  return parts.length > 0 ? parts.join('; ') : 'its Edges changed';
}

function ChangeSummary({ change }: { change: Change }) {
  const { graph } = useAppContext();
  const kind = <span className={`${styles.eventAction} ${styles[change.kind]}`}>{KIND_LABELS[change.kind]}</span>;

  if (change.entity === 'node') {
    const before = change.before as Node | undefined;
    const after = change.after as Node | undefined;
    const node = (after ?? before)!;
    return (
      <>
        {kind}
        <TypeBadge type={node.type} />
        <span className={styles.eventNodeTitle}>{shortTitle(node.fields.title)}</span>
        {before && after && <span className={styles.diff}>{nodeDiff(before, after)}</span>}
      </>
    );
  }

  const before = change.before as Edge | undefined;
  const after = change.after as Edge | undefined;
  const edge = (after ?? before)!;
  const title = (id: string) => shortTitle(graph.byId.get(id)?.fields.title ?? `${id.slice(0, 8)}...`);
  return (
    <>
      {kind}
      <span className={styles.edgeKind}>{edge.kind} Edge</span>
      <span className={styles.eventNodeTitle}>
        {title(edge.tailId)} → {title(edge.headId)}
      </span>
      {before && after && before.priority !== after.priority && (
        <span className={styles.diff}>priority: {before.priority} → {after.priority}</span>
      )}
    </>
  );
}

// One change. Click it to see the Node or the Edge before and after the change.
function ChangeLine({ change }: { change: Change }) {
  return (
    <details>
      <summary className={styles.changeLine}>
        <ChangeSummary change={change} />
      </summary>
      <div className={styles.changeDetail}>
        <div>
          <div className={styles.filterLabel}>before</div>
          <pre className="mono">{change.before ? JSON.stringify(change.before, null, 2) : '(none: a creation)'}</pre>
        </div>
        <div>
          <div className={styles.filterLabel}>after</div>
          <pre className="mono">{change.after ? JSON.stringify(change.after, null, 2) : '(none: a deletion)'}</pre>
        </div>
      </div>
    </details>
  );
}

function ChangeEntryItem({ entry }: { entry: ChangeEntry }) {
  return (
    <div className={styles.eventItem}>
      <div className={styles.entryHeader}>
        <span className={styles.eventTime}>{formatTime(entry.time)}</span>
        <span className={styles.entryUser}>{entry.userId}</span>
        <span className={styles.eventChangeId}>#{entry.changeId}</span>
      </div>
      {entry.changes.map((change, i) => (
        <ChangeLine key={i} change={change} />
      ))}
    </div>
  );
}

const statusLabel: Record<SubscriptionStatus, string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting...',
  connected: 'Connected',
  reconnecting: 'Reconnecting...',
  ended: 'Ended',
};

export function ActivityFeed() {
  const { slug: sidebarSlug } = useAppContext();

  // The Product whose Changefeed this page reads. A deleted Product isn't in
  // the sidebar, but its Changefeed stays readable for a time.
  const [slug, setSlug] = useState(sidebarSlug);
  const [latestChangeId, setLatestChangeId] = useState<number | undefined>();
  const [latestError, setLatestError] = useState<unknown>(null);

  const readLatest = async () => {
    setLatestError(null);
    try {
      const result = await unwrap(
        api.GET('/products/{slug}/latest-change-id', { params: { path: { slug }, header: userHeader() } }),
      );
      setLatestChangeId(result.latestChangeId);
    } catch (err) {
      setLatestError(err);
    }
  };

  // The JSON text of the filter groups of both the subscription and the
  // poll, or '' for the default filter group
  const [filterGroups, setFilterGroups] = useState('');

  // Subscription
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [liveStartText, setLiveStartText] = useState('');
  const [liveStart, setLiveStart] = useState<number | undefined>();
  const { status, entries, error: liveError, clearEntries, lastChangeId } = useSubscription({
    slug,
    filterGroups,
    startChangeId: liveStart,
    enabled: liveEnabled,
  });

  const connect = () => {
    setLiveStart(optionalInt(liveStartText));
    setLiveEnabled(true);
  };
  const disconnect = () => {
    setLiveEnabled(false);
    // Store the Change ID of the last Change Entry, to continue from it
    const stored = lastChangeId ?? liveStart;
    if (stored !== undefined) setLiveStartText(String(stored));
  };

  // Poll
  const [pollStart, setPollStart] = useState('0');
  const [pollLimit, setPollLimit] = useState('50');
  const [pollResults, setPollResults] = useState<ChangeEntry[]>([]);
  const [pollLoading, setPollLoading] = useState(false);
  const [pollError, setPollError] = useState<unknown>(null);
  const [pollLatest, setPollLatest] = useState<number | undefined>();
  const [pollNext, setPollNext] = useState<number | undefined>();

  const handlePoll = async () => {
    setPollLoading(true);
    setPollError(null);
    const limit = Number(pollLimit);
    try {
      const page = await unwrap(
        api.GET('/products/{slug}/poll', {
          params: {
            path: { slug },
            header: userHeader(),
            query: { startChangeId: Number(pollStart), limit, filterGroups: filterGroups || undefined },
          },
        }),
      );
      setPollResults(page.changeEntries);
      setPollLatest(page.latestChangeId);
      // Store the Change ID of the last Change Entry. After the last page,
      // store the latest Change ID, so the next poll skips the Change Entries
      // that didn't match the filters.
      const last = page.changeEntries[page.changeEntries.length - 1];
      setPollNext(page.changeEntries.length < limit || !last ? page.latestChangeId : last.changeId);
    } catch (err) {
      setPollError(err);
    } finally {
      setPollLoading(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.section}>
        <div className={styles.pollForm}>
          <span className={styles.pollLabel}>Changefeed of Product:</span>
          {/* Commit on blur, so each keystroke doesn't open a new subscription */}
          <input
            key={slug}
            className={styles.pollInput}
            style={{ width: 280 }}
            defaultValue={slug}
            onBlur={(e) => e.target.value !== slug && setSlug(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <button className={styles.toggleBtn} onClick={readLatest}>Read latest Change ID</button>
          {latestChangeId !== undefined && <span className={styles.statusText}>Latest Change ID: {latestChangeId}</span>}
        </div>
        {latestError != null && <ErrorMessage className={styles.error} error={latestError} />}
      </div>

      <FilterGroupsEditor applied={filterGroups} onApply={setFilterGroups} />

      {/* Subscription */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <span className={styles.sectionTitle}>Live Changes (Subscribe)</span>
            <span className={`${styles.statusDot} ${styles[status]}`} />
            <span className={styles.statusText}>{statusLabel[status]}</span>
            {lastChangeId !== undefined && (
              <span className={styles.statusText}>Stored Change ID: {lastChangeId}</span>
            )}
          </div>
          <div className={styles.controls}>
            {entries.length > 0 && (
              <button className={styles.clearBtn} onClick={clearEntries}>Clear</button>
            )}
            {!liveEnabled && (
              <>
                <span className={styles.pollLabel}>Start Change ID:</span>
                <input
                  className={styles.pollInput}
                  type="number"
                  min={0}
                  value={liveStartText}
                  onChange={(e) => setLiveStartText(e.target.value)}
                  placeholder="latest"
                  title="Exclusive. Empty: start at the latest Change ID"
                />
              </>
            )}
            <button className={styles.toggleBtn} onClick={liveEnabled ? disconnect : connect}>
              {liveEnabled ? 'Disconnect' : 'Connect'}
            </button>
          </div>
        </div>

        {liveError != null && <ErrorMessage className={styles.error} error={liveError} />}

        <div className={styles.eventList}>
          {entries.length === 0 ? (
            <div className={styles.emptyEvents}>
              {status === 'ended'
                ? 'The subscription ended. Click Disconnect, then Connect, to subscribe again.'
                : liveEnabled
                  ? 'Waiting for changes...'
                  : 'Click Connect to subscribe. Disconnect stores the last Change ID, so Connect continues from it.'}
            </div>
          ) : (
            entries.map((entry) => <ChangeEntryItem key={entry.changeId} entry={entry} />)
          )}
        </div>
      </div>

      {/* Poll */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionTitle}>Poll Changes</span>
          {pollLatest !== undefined && (
            <span className={styles.statusText}>Latest Change ID in the response: {pollLatest}</span>
          )}
        </div>

        <div className={styles.pollForm}>
          <span className={styles.pollLabel}>Start Change ID (exclusive):</span>
          <input
            className={styles.pollInput}
            type="number"
            min={0}
            value={pollStart}
            onChange={(e) => setPollStart(e.target.value)}
          />
          <span className={styles.pollLabel}>Limit:</span>
          <input
            className={styles.pollInput}
            type="number"
            min={1}
            max={1000}
            value={pollLimit}
            onChange={(e) => setPollLimit(e.target.value)}
          />
          <button className={styles.pollBtn} onClick={handlePoll} disabled={pollLoading}>
            {pollLoading ? 'Fetching...' : 'Fetch'}
          </button>
          {pollNext !== undefined && (
            <button
              className={styles.clearBtn}
              onClick={() => setPollStart(String(pollNext))}
              title="Use the stored Change ID as the start Change ID of the next poll"
              style={{ whiteSpace: 'nowrap' }}
            >
              Continue from stored Change ID {pollNext}
            </button>
          )}
        </div>

        {pollError != null && <ErrorMessage className={styles.error} error={pollError} />}

        <div className={styles.eventList}>
          {pollResults.length === 0 ? (
            <div className={styles.emptyEvents}>
              No Change Entries. Enter a start Change ID and click Fetch.
            </div>
          ) : (
            pollResults.map((entry) => <ChangeEntryItem key={entry.changeId} entry={entry} />)
          )}
        </div>
      </div>
    </div>
  );
}
