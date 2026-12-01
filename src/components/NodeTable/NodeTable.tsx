import { useState, useEffect } from 'react';
import { ChevronUp, ChevronDown, ChevronsUpDown, Search, CalendarDays } from 'lucide-react';
import {
  api,
  NAMESPACE,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  getNodeTitle,
  type Node,
  type NodeType,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { StatusBadge } from '../common/StatusBadge';
import styles from './NodeTable.module.css';

interface NodeTableProps {
  onSelectNode: (node: Node) => void;
  refreshKey: number;
}

type SortField = 'type' | 'title' | 'status' | 'priority' | 'targetDate';
type SortDir = 'asc' | 'desc';

const PAGE_SIZES = [25, 50, 100] as const;

function SortIcon({ field, sortField, sortDir }: { field: SortField; sortField: SortField; sortDir: SortDir }) {
  if (sortField !== field) return <ChevronsUpDown size={14} className={styles.sortIcon} />;
  return sortDir === 'asc'
    ? <ChevronUp size={14} className={`${styles.sortIcon} ${styles.active}`} />
    : <ChevronDown size={14} className={`${styles.sortIcon} ${styles.active}`} />;
}

export function NodeTable({ onSelectNode, refreshKey }: NodeTableProps) {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters
  const [typeFilter, setTypeFilter] = useState<NodeType | ''>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDebounced, setSearchDebounced] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showDateFilter, setShowDateFilter] = useState(false);

  // Pagination
  const [pageSize, setPageSize] = useState<number>(25);
  const [offset, setOffset] = useState(0);

  // Sort (client-side)
  const [sortField, setSortField] = useState<SortField>('type');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => setSearchDebounced(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Reset offset when filters change
  const filterKey = JSON.stringify([typeFilter, searchDebounced, pageSize, dateFrom, dateTo]);
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setOffset(0);
  }

  // Show loading whenever the query changes; the fetch effect clears it
  const queryKey = JSON.stringify([typeFilter, searchDebounced, offset, pageSize, refreshKey]);
  const [prevQueryKey, setPrevQueryKey] = useState(queryKey);
  if (queryKey !== prevQueryKey) {
    setPrevQueryKey(queryKey);
    setLoading(true);
  }

  useEffect(() => {
    const fetchNodes = async () => {
      try {
        const { data } = await api.GET('/namespaces/{namespace}/nodes', {
          params: {
            path: { namespace: NAMESPACE },
            query: {
              type: typeFilter || undefined,
              search: searchDebounced || undefined,
              offset,
              limit: pageSize,
            },
          },
        });
        if (data) {
          setNodes(data.nodes);
          setTotal(data.total);
        }
      } catch {
        // Silently handle - nodes will be empty
      } finally {
        setLoading(false);
      }
    };
    fetchNodes();
  }, [typeFilter, searchDebounced, offset, pageSize, refreshKey]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  // Client-side date range filter
  const dateFiltered = nodes.filter((node) => {
    if (!dateFrom && !dateTo) return true;
    if (node.type !== 'goal') return !dateFrom && !dateTo ? true : false;
    const td = node.targetDate;
    if (!td) return false;
    if (dateFrom && td < dateFrom) return false;
    if (dateTo && td > dateTo) return false;
    return true;
  });

  // Client-side sort
  const sorted = [...dateFiltered].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    switch (sortField) {
      case 'type':
        return a.type.localeCompare(b.type) * dir;
      case 'title':
        return getNodeTitle(a).localeCompare(getNodeTitle(b)) * dir;
      case 'status': {
        const sa = a.type === 'task' ? a.status : '';
        const sb = b.type === 'task' ? b.status : '';
        return sa.localeCompare(sb) * dir;
      }
      case 'priority': {
        const pa = a.type === 'feature' ? (a.priority ?? 999) : 999;
        const pb = b.type === 'feature' ? (b.priority ?? 999) : 999;
        return (pa - pb) * dir;
      }
      case 'targetDate': {
        const da = a.type === 'goal' ? (a.targetDate ?? '') : '';
        const db = b.type === 'goal' ? (b.targetDate ?? '') : '';
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db) * dir;
      }
      default:
        return 0;
    }
  });

  const totalPages = Math.ceil(total / pageSize);
  const currentPage = Math.floor(offset / pageSize) + 1;

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, color: 'var(--text-muted)' }} />
          <input
            className={styles.searchInput}
            style={{ paddingLeft: 30 }}
            placeholder="Search nodes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <select
          className={styles.filterSelect}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as NodeType | '')}
        >
          <option value="">All types</option>
          {NODE_TYPES.map((t) => (
            <option key={t} value={t}>{NODE_TYPE_LABELS[t]}</option>
          ))}
        </select>
        <button
          className={`${styles.dateFilterBtn} ${(dateFrom || dateTo) ? styles.dateFilterActive : ''}`}
          onClick={() => setShowDateFilter(!showDateFilter)}
          title="Filter by target date range"
        >
          <CalendarDays size={14} />
          Target Date
          {(dateFrom || dateTo) && (
            <span
              className={styles.clearDateFilter}
              onClick={(e) => { e.stopPropagation(); setDateFrom(''); setDateTo(''); }}
              title="Clear date filter"
            >
              &times;
            </span>
          )}
        </button>
      </div>

      {showDateFilter && (
        <div className={styles.dateFilterRow}>
          <label className={styles.dateFilterLabel}>From</label>
          <input
            className={styles.dateInput}
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <label className={styles.dateFilterLabel}>To</label>
          <input
            className={styles.dateInput}
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
      )}

      <div className={styles.tableContainer}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th onClick={() => handleSort('type')} style={{ width: 120 }}>
                Type <SortIcon field="type" sortField={sortField} sortDir={sortDir} />
              </th>
              <th onClick={() => handleSort('title')}>
                Title <SortIcon field="title" sortField={sortField} sortDir={sortDir} />
              </th>
              <th>Description</th>
              <th onClick={() => handleSort('status')} style={{ width: 120 }}>
                Status <SortIcon field="status" sortField={sortField} sortDir={sortDir} />
              </th>
              <th onClick={() => handleSort('priority')} style={{ width: 90 }}>
                Priority <SortIcon field="priority" sortField={sortField} sortDir={sortDir} />
              </th>
              <th onClick={() => handleSort('targetDate')} style={{ width: 120 }}>
                Target Date <SortIcon field="targetDate" sortField={sortField} sortDir={sortDir} />
              </th>
              <th style={{ width: 200 }}>ID</th>
            </tr>
          </thead>
          <tbody>
            {loading && nodes.length === 0 ? (
              <tr>
                <td colSpan={7} className={styles.emptyState}>Loading...</td>
              </tr>
            ) : sorted.length === 0 ? (
              <tr>
                <td colSpan={7} className={styles.emptyState}>
                  No nodes found. Create one to get started.
                </td>
              </tr>
            ) : (
              sorted.map((node) => (
                <tr key={node.id} onClick={() => onSelectNode(node)}>
                  <td><TypeBadge type={node.type} /></td>
                  <td className={styles.titleCell}>{getNodeTitle(node)}</td>
                  <td className={styles.descCell}>
                    {node.type !== 'gitref' ? (node.description ?? '—') : (node.message ?? '—')}
                  </td>
                  <td>
                    {node.type === 'task' ? <StatusBadge status={node.status} /> : '—'}
                  </td>
                  <td>
                    {node.type === 'feature' ? (node.priority ?? '—') : '—'}
                  </td>
                  <td className={styles.dateCell}>
                    {node.type === 'goal' && node.targetDate
                      ? new Date(node.targetDate + 'T00:00:00').toLocaleDateString()
                      : '—'}
                  </td>
                  <td className={styles.idCell}>{node.id.slice(0, 8)}...</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.pagination}>
        <div className={styles.pageInfo}>
          {total > 0
            ? `Showing ${offset + 1}–${Math.min(offset + pageSize, total)} of ${total}`
            : 'No results'}
        </div>
        <div className={styles.pageControls}>
          <select
            className={styles.pageSizeSelect}
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>{s} per page</option>
            ))}
          </select>
          <button
            className={styles.pageBtn}
            disabled={offset === 0}
            onClick={() => setOffset((o) => Math.max(0, o - pageSize))}
          >
            Previous
          </button>
          <span style={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>
            Page {currentPage} of {Math.max(1, totalPages)}
          </span>
          <button
            className={styles.pageBtn}
            disabled={offset + pageSize >= total}
            onClick={() => setOffset((o) => o + pageSize)}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
