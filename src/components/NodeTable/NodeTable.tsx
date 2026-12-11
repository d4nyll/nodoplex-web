import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import {
  shortTitle,
  api,
  splitList,
  unwrap,
  userHeader,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  STATUSES,
  STATUS_LABELS,
  type ListNodesQuery,
  type Node,
  type NodeType,
  type Status,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { CheckList } from '../common/CheckList';
import { StatusBadge, BlockedBadge, ArchivedBadge } from '../common/StatusBadge';
import { useAppContext } from '../Layout/AppContext';
import styles from './NodeTable.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

interface NodeTableProps {
  onSelectNode: (nodeId: string) => void;
}

// The ListNodes filters whose values are Node ids
type RelationFilter = 'childrenOf' | 'descendantsOf' | 'parentsOf' | 'ancestorsOf' | 'dependentsOf' | 'prerequisitesOf';

const RELATION_LABELS: Record<RelationFilter, string> = {
  childrenOf: 'Children of',
  descendantsOf: 'Descendants of',
  parentsOf: 'Parents of',
  ancestorsOf: 'Ancestors of',
  dependentsOf: 'Dependents of',
  prerequisitesOf: 'Prerequisites of',
};

// The values of the archived filter for each choice. Absent: the server uses [false].
const ARCHIVED_VALUES = { default: undefined, archived: [true], both: [false, true] };

const TYPE_OPTIONS = NODE_TYPES.map((t) => ({ value: t, label: NODE_TYPE_LABELS[t] }));
const STATUS_OPTIONS = STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }));

// The values of an assignee or watcher filter. The empty text matches no assignee or no watchers.
function userValues(text: string, none: boolean): string[] | undefined {
  const values = [...splitList(text), ...(none ? [''] : [])];
  return values.length > 0 ? values : undefined;
}

// Lists the Nodes of the Product with ListNodes, one page at a time
export function NodeTable({ onSelectNode }: NodeTableProps) {
  const { graph, slug, includeArchived, refreshKey } = useAppContext();

  // Filters
  const [search, setSearch] = useState('');
  // The search that the query sends, 300 ms after the last keystroke
  const [sentSearch, setSentSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSentSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [types, setTypes] = useState<NodeType[]>([]);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [assignees, setAssignees] = useState('');
  const [noAssignee, setNoAssignee] = useState(false);
  const [watchers, setWatchers] = useState('');
  const [noWatchers, setNoWatchers] = useState(false);
  const [archived, setArchived] = useState<keyof typeof ARCHIVED_VALUES>(includeArchived ? 'both' : 'default');
  // Follow the "Include archived" setting of the sidebar when it changes
  const [prevIncludeArchived, setPrevIncludeArchived] = useState(includeArchived);
  if (includeArchived !== prevIncludeArchived) {
    setPrevIncludeArchived(includeArchived);
    setArchived(includeArchived ? 'both' : 'default');
  }
  const [blocked, setBlocked] = useState<'' | 'true' | 'false'>('');
  const [relations, setRelations] = useState<{ filter: RelationFilter; id: string }[]>([]);
  const [newRelation, setNewRelation] = useState<RelationFilter>('childrenOf');
  const [newRelationId, setNewRelationId] = useState('');

  // Sort and page size
  const [sort, setSort] = useState<'lastUpdated' | 'priority'>('lastUpdated');
  const [direction, setDirection] = useState<'descending' | 'ascending'>('descending');
  const [limit, setLimit] = useState('25');

  const query: ListNodesQuery = {
    search: sentSearch || undefined,
    type: types.length > 0 ? types : undefined,
    status: statuses.length > 0 ? statuses : undefined,
    assignee: userValues(assignees, noAssignee),
    watcher: userValues(watchers, noWatchers),
    archived: ARCHIVED_VALUES[archived],
    blocked: blocked === '' ? undefined : [blocked === 'true'],
    sort,
    direction: sort === 'lastUpdated' ? direction : undefined,
    limit: Number(limit),
  };
  for (const r of relations) (query[r.filter] ??= []).push(r.id);
  const queryKey = JSON.stringify(query);

  // Keyset pagination: the start of each page after the first is the
  // lastKey and the id of the last Node of the page before it
  const [cursors, setCursors] = useState<{ key: number; id: string }[]>([]);
  const [prevQueryKey, setPrevQueryKey] = useState(queryKey);
  if (queryKey !== prevQueryKey) {
    setPrevQueryKey(queryKey);
    setCursors([]);
  }

  const [page, setPage] = useState<{ nodes: Node[]; lastKey?: number } | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!slug) return;
    let current = true;
    const cursor = cursors[cursors.length - 1];
    unwrap(
      api.GET('/products/{slug}/nodes', {
        params: {
          path: { slug },
          header: userHeader(),
          query: { ...(JSON.parse(queryKey) as ListNodesQuery), startAfterKey: cursor?.key, startAfterId: cursor?.id },
        },
      }),
    ).then(
      (result) => {
        if (!current) return;
        setPage(result);
        setError(null);
      },
      (err) => {
        if (!current) return;
        setPage(null);
        setError(err);
      },
    );
    return () => {
      current = false;
    };
  }, [slug, queryKey, cursors, refreshKey]);

  const nodes = page?.nodes ?? [];
  const last = nodes[nodes.length - 1];
  const parentId = query.childrenOf?.length === 1 ? query.childrenOf[0] : undefined;
  // The priority of the Hierarchical Edge from the Node to the Parent that childrenOf names
  const priorityOf = (node: Node) =>
    graph.edges.find((e) => e.kind === 'hierarchical' && e.tailId === node.id && e.headId === parentId)?.priority;
  const titleOf = (id: string) => shortTitle(graph.byId.get(id)?.fields.title ?? id);

  return (
    <div className={styles.wrapper}>
      <div className={styles.filters}>
        <div className={styles.filterRow}>
          <span className={styles.filterLabel}>Search</span>
          <input
            className={styles.searchInput}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Text in the title or description"
          />
        </div>
        <div className={styles.filterRow}>
          <span className={styles.filterLabel}>Type</span>
          <CheckList options={TYPE_OPTIONS} values={types} onChange={setTypes} />
        </div>
        <div className={styles.filterRow}>
          <span className={styles.filterLabel}>Status</span>
          <CheckList options={STATUS_OPTIONS} values={statuses} onChange={setStatuses} />
          <span className={styles.filterLabel}>Blocked</span>
          <select className={styles.filterSelect} value={blocked} onChange={(e) => setBlocked(e.target.value as typeof blocked)}>
            <option value="">No filter</option>
            <option value="true">Blocked</option>
            <option value="false">Not blocked</option>
          </select>
          <span className={styles.filterLabel}>Archived</span>
          <select
            className={styles.filterSelect}
            value={archived}
            onChange={(e) => setArchived(e.target.value as typeof archived)}
          >
            <option value="default">Not archived (default)</option>
            <option value="archived">Archived</option>
            <option value="both">Archived or not</option>
          </select>
        </div>
        <div className={styles.filterRow}>
          <span className={styles.filterLabel}>Assignee</span>
          <input
            className={styles.searchInput}
            value={assignees}
            onChange={(e) => setAssignees(e.target.value)}
            placeholder="User IDs, comma-separated"
          />
          <CheckList
            options={[{ value: true, label: 'No assignee' }]}
            values={noAssignee ? [true] : []}
            onChange={(v) => setNoAssignee(v.length > 0)}
          />
          <span className={styles.filterLabel}>Watcher</span>
          <input
            className={styles.searchInput}
            value={watchers}
            onChange={(e) => setWatchers(e.target.value)}
            placeholder="User IDs, comma-separated"
          />
          <CheckList
            options={[{ value: true, label: 'No watchers' }]}
            values={noWatchers ? [true] : []}
            onChange={(v) => setNoWatchers(v.length > 0)}
          />
        </div>
        <div className={styles.filterRow}>
          <select
            className={styles.filterSelect}
            value={newRelation}
            onChange={(e) => setNewRelation(e.target.value as RelationFilter)}
          >
            {(Object.keys(RELATION_LABELS) as RelationFilter[]).map((r) => (
              <option key={r} value={r}>{RELATION_LABELS[r]}</option>
            ))}
          </select>
          <select className={styles.filterSelect} value={newRelationId} onChange={(e) => setNewRelationId(e.target.value)}>
            <option value="">Choose a Node</option>
            {graph.nodes.map((n) => (
              <option key={n.id} value={n.id}>{NODE_TYPE_LABELS[n.type]}: {shortTitle(n.fields.title)}</option>
            ))}
          </select>
          <button
            className={styles.pageBtn}
            disabled={!newRelationId}
            onClick={() => setRelations((prev) => [...prev, { filter: newRelation, id: newRelationId }])}
          >
            Add filter
          </button>
          {relations.map((r, i) => (
            <span key={i} className={styles.chip}>
              {RELATION_LABELS[r.filter]} {titleOf(r.id)}
              <button title="Remove the filter" onClick={() => setRelations((prev) => prev.filter((_, j) => j !== i))}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
        <div className={styles.filterRow}>
          <span className={styles.filterLabel}>Sort</span>
          <select className={styles.filterSelect} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="lastUpdated">Last updated (version, then id)</option>
            <option value="priority">Priority under the Parent of "Children of" (needs exactly 1)</option>
          </select>
          {sort === 'lastUpdated' && (
            <select
              className={styles.filterSelect}
              value={direction}
              onChange={(e) => setDirection(e.target.value as typeof direction)}
            >
              <option value="descending">Highest version first</option>
              <option value="ascending">Lowest version first</option>
            </select>
          )}
          <span className={styles.filterLabel}>Page size (limit)</span>
          <input
            className={styles.searchInput}
            style={{ minWidth: 0, width: 80 }}
            type="number"
            min={1}
            max={200}
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
        </div>
      </div>

      {error != null && <ErrorMessage className={styles.error} error={error} />}

      <div className={styles.tableContainer}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th style={{ width: 120 }}>Type</th>
              <th>Title</th>
              <th style={{ width: 220 }}>Status</th>
              <th style={{ width: 110 }}>Assignee</th>
              <th style={{ width: 130 }}>Watchers</th>
              {sort === 'priority' && <th style={{ width: 80 }}>Priority</th>}
              <th style={{ width: 80 }}>Version</th>
              <th style={{ width: 110 }}>ID</th>
            </tr>
          </thead>
          <tbody>
            {nodes.length === 0 ? (
              <tr>
                <td colSpan={8} className={styles.emptyState}>
                  {page ? 'No Nodes match.' : error != null ? '' : 'Loading...'}
                </td>
              </tr>
            ) : (
              nodes.map((node) => (
                <tr
                  key={node.id}
                  onClick={() => onSelectNode(node.id)}
                  className={node.archived ? styles.archivedRow : undefined}
                >
                  <td><TypeBadge type={node.type} /></td>
                  <td className={styles.titleCell}>{shortTitle(node.fields.title)}</td>
                  <td>
                    <div className={styles.badges}>
                      {/* Whether the status is derived, and whether the Node is blocked, come from the graph */}
                      <StatusBadge
                        status={node.fields.status}
                        derived={graph.byId.has(node.id) && !graph.leaves.has(node.id)}
                      />
                      {graph.blocked.has(node.id) && <BlockedBadge />}
                      <ArchivedBadge node={node} />
                    </div>
                  </td>
                  <td>{node.fields.assignee ?? '—'}</td>
                  <td>{node.watchers.join(', ') || '—'}</td>
                  {sort === 'priority' && <td className={styles.idCell}>{priorityOf(node)}</td>}
                  <td className={styles.idCell}>{node.version}</td>
                  <td className={styles.idCell} title={node.id}>{node.id.slice(0, 8)}...</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.pagination}>
        <div className={styles.pageInfo}>
          Page {cursors.length + 1}, {nodes.length} Nodes
          {page?.lastKey !== undefined && `, lastKey ${page.lastKey}`}
          {page && nodes.length < Number(limit) && ' (the last page)'}
        </div>
        <div className={styles.pageControls}>
          <button className={styles.pageBtn} disabled={cursors.length === 0} onClick={() => setCursors([])}>
            First
          </button>
          <button
            className={styles.pageBtn}
            disabled={cursors.length === 0}
            onClick={() => setCursors((prev) => prev.slice(0, -1))}
          >
            Previous
          </button>
          <button
            className={styles.pageBtn}
            disabled={!last || page?.lastKey === undefined || nodes.length < Number(limit)}
            onClick={() => setCursors((prev) => [...prev, { key: page!.lastKey!, id: last.id }])}
            title="Start after the lastKey and the id of the last Node of this page"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
