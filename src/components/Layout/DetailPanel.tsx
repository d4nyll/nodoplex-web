import { useState, useEffect } from 'react';
import { X, Pencil, Trash2, Link, Unlink, ChevronRight } from 'lucide-react';
import {
  api,
  NAMESPACE,
  getNodeTitle,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  EDGE_TYPE_FOR_CHILD,
  type Node,
  type NodeWithRelationships,
  type UpdateNodeRequest,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { StatusBadge } from '../common/StatusBadge';
import { LinkNodeDialog } from '../NodeForm/LinkNodeDialog';
import styles from './DetailPanel.module.css';

interface DetailPanelProps {
  nodeId: string;
  onClose: () => void;
  onDeleted: () => void;
  onUpdated: () => void;
  onNavigate: (node: Node) => void;
}

interface DependencyListProps {
  title: string;
  nodes: Node[];
  emptyText: string;
  onNavigate: (node: Node) => void;
  onRemove: (node: Node) => void;
}

function DependencyList({ title, nodes, emptyText, onNavigate, onRemove }: DependencyListProps) {
  return (
    <div style={{ marginBottom: 'var(--space-3)' }}>
      <div style={{ fontSize: 'var(--font-xs)', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 'var(--space-1)', textTransform: 'uppercase' }}>
        {title}
      </div>
      <div className={styles.relList}>
        {nodes.length === 0 ? (
          <span className={styles.emptyRel}>{emptyText}</span>
        ) : (
          nodes.map((n) => (
            <div key={n.id} className={styles.relItem}>
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }} onClick={() => onNavigate(n)}>
                <TypeBadge type={n.type} />
                <span>{getNodeTitle(n)}</span>
              </div>
              <button
                className={`${styles.iconBtn} ${styles.danger}`}
                title="Remove dependency"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(n);
                }}
              >
                <Unlink size={12} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function DetailPanel({ nodeId, onClose, onDeleted, onUpdated, onNavigate }: DetailPanelProps) {
  const [data, setData] = useState<NodeWithRelationships | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [lineage, setLineage] = useState<Node[]>([]);
  const [dependencies, setDependencies] = useState<Node[]>([]);
  const [dependents, setDependents] = useState<Node[]>([]);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const reload = () => setReloadCount((c) => c + 1);

  // Edit state
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPriority, setEditPriority] = useState('');
  const [editAcceptanceCriteria, setEditAcceptanceCriteria] = useState('');
  const [editStatus, setEditStatus] = useState('');
  // Goal fields
  const [editTargetDate, setEditTargetDate] = useState('');
  // GitRef fields
  const [editRepo, setEditRepo] = useState('');
  const [editRef, setEditRef] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editMessage, setEditMessage] = useState('');

  // Leave edit and delete-confirm mode when switching nodes
  const [prevNodeId, setPrevNodeId] = useState(nodeId);
  if (nodeId !== prevNodeId) {
    setPrevNodeId(nodeId);
    setEditing(false);
    setConfirmDelete(false);
  }

  // Show loading whenever a fetch starts; the fetch effect clears it
  const fetchKey = JSON.stringify([nodeId, reloadCount]);
  const [prevFetchKey, setPrevFetchKey] = useState(fetchKey);
  if (fetchKey !== prevFetchKey) {
    setPrevFetchKey(fetchKey);
    setLoading(true);
    setError('');
  }

  useEffect(() => {
    const fetchNode = async () => {
      try {
        const path = { namespace: NAMESPACE, id: nodeId };
        const [nodeRes, lineageRes, dependenciesRes, dependentsRes] = await Promise.all([
          api.GET('/namespaces/{namespace}/nodes/{id}', { params: { path } }),
          api.GET('/namespaces/{namespace}/nodes/{id}/lineage', { params: { path } }),
          api.GET('/namespaces/{namespace}/nodes/{id}/dependencies', { params: { path } }),
          api.GET('/namespaces/{namespace}/nodes/{id}/dependents', { params: { path } }),
        ]);
        if (lineageRes.data) setLineage(lineageRes.data.nodes);
        if (dependenciesRes.data) setDependencies(dependenciesRes.data.nodes);
        if (dependentsRes.data) setDependents(dependentsRes.data.nodes);
        const result = nodeRes.data;
        if (result) {
          setData(result);
          // Initialize edit state
          const n = result.node;
          if (n.type !== 'gitref') {
            setEditTitle(n.title);
            setEditDescription(n.description ?? '');
          }
          if (n.type === 'goal') setEditTargetDate(n.targetDate ?? '');
          if (n.type === 'feature') setEditPriority(n.priority?.toString() ?? '');
          if (n.type === 'requirement') setEditAcceptanceCriteria(n.acceptanceCriteria ?? '');
          if (n.type === 'task') setEditStatus(n.status);
          if (n.type === 'gitref') {
            setEditRepo(n.repo);
            setEditRef(n.ref);
            setEditUrl(n.url ?? '');
            setEditMessage(n.message ?? '');
          }
        }
      } catch {
        setError('Failed to load node');
      } finally {
        setLoading(false);
      }
    };
    fetchNode();
  }, [nodeId, reloadCount]);

  const handleSave = async () => {
    if (!data) return;
    setSaving(true);
    setError('');

    const body: UpdateNodeRequest = {};
    const n = data.node;

    if (n.type !== 'gitref') {
      if (editTitle !== n.title) body.title = editTitle;
      if (editDescription !== (n.description ?? '')) body.description = editDescription;
    }
    if (n.type === 'goal' && editTargetDate !== (n.targetDate ?? '')) {
      body.targetDate = editTargetDate || undefined;
    }
    if (n.type === 'feature' && editPriority !== (n.priority?.toString() ?? '')) {
      body.priority = editPriority ? Number(editPriority) : undefined;
    }
    if (n.type === 'requirement' && editAcceptanceCriteria !== (n.acceptanceCriteria ?? '')) {
      body.acceptanceCriteria = editAcceptanceCriteria;
    }
    if (n.type === 'task' && editStatus !== n.status) {
      body.status = editStatus as UpdateNodeRequest['status'];
    }
    if (n.type === 'gitref') {
      if (editRepo !== n.repo) body.repo = editRepo;
      if (editRef !== n.ref) body.ref = editRef;
      if (editUrl !== (n.url ?? '')) body.url = editUrl;
      if (editMessage !== (n.message ?? '')) body.message = editMessage;
    }

    try {
      const { error: apiError } = await api.PATCH('/namespaces/{namespace}/nodes/{id}', {
        params: { path: { namespace: NAMESPACE, id: nodeId } },
        body,
      });
      if (apiError) throw new Error(apiError.message);
      setEditing(false);
      reload();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  // Edges emit no SSE event, so refetch after removing one
  const removeDependency = async (sourceId: string, targetId: string) => {
    const { error: apiError } = await api.DELETE('/namespaces/{namespace}/edges', {
      params: { path: { namespace: NAMESPACE } },
      body: { sourceId, targetId, type: 'DEPENDS_ON' },
    });
    if (apiError) {
      setError(apiError.message);
      return;
    }
    reload();
    onUpdated();
  };

  const handleDelete = async () => {
    try {
      const { error: apiError } = await api.DELETE('/namespaces/{namespace}/nodes/{id}', {
        params: { path: { namespace: NAMESPACE, id: nodeId } },
      });
      if (apiError) throw new Error(apiError.message);
      onClose();
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    }
  };

  if (loading) {
    return (
      <div className={styles.panel}>
        <div className={styles.header}>
          <span style={{ color: 'var(--text-muted)' }}>Loading...</span>
          <button className={styles.iconBtn} onClick={onClose}><X size={16} /></button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className={styles.panel}>
        <div className={styles.header}>
          <span style={{ color: 'var(--text-muted)' }}>Node not found</span>
          <button className={styles.iconBtn} onClick={onClose}><X size={16} /></button>
        </div>
      </div>
    );
  }

  const node = data.node;

  return (
    <>
      <div className={styles.overlay} onClick={onClose} />
      <div className={styles.panel}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <TypeBadge type={node.type} />
            {!editing ? (
              <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {getNodeTitle(node)}
              </span>
            ) : (
              node.type !== 'gitref' && (
                <input
                  className={styles.fieldInput}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  style={{ flex: 1 }}
                />
              )
            )}
          </div>
          <div className={styles.headerActions}>
            {!editing && (
              <button className={styles.iconBtn} onClick={() => setEditing(true)} title="Edit">
                <Pencil size={14} />
              </button>
            )}
            <button
              className={`${styles.iconBtn} ${styles.danger}`}
              onClick={() => setConfirmDelete(true)}
              title="Delete"
            >
              <Trash2 size={14} />
            </button>
            <button className={styles.iconBtn} onClick={onClose} title="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className={styles.body}>
          {error && <div className={styles.error}>{error}</div>}

          {confirmDelete && (
            <div className={styles.deleteConfirm}>
              <span className={styles.deleteConfirmText}>
                Delete this node and all its edges?
              </span>
              <button className={styles.deleteCancelBtn} onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button className={styles.deleteConfirmBtn} onClick={handleDelete}>
                Delete
              </button>
            </div>
          )}

          <div className={styles.section}>
            <div className={styles.sectionTitle}>Details</div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>ID</span>
              <span className={styles.idText}>{node.id}</span>
            </div>

            {/* Common fields */}
            {node.type !== 'gitref' && !editing && (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Description</span>
                <span className={styles.fieldValue}>{node.description || '—'}</span>
              </div>
            )}
            {node.type !== 'gitref' && editing && (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Description</span>
                <textarea
                  className={styles.fieldTextarea}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </div>
            )}

            {/* Goal-specific */}
            {node.type === 'goal' && (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Target Date</span>
                {editing ? (
                  <input
                    className={styles.fieldInput}
                    type="date"
                    value={editTargetDate}
                    onChange={(e) => setEditTargetDate(e.target.value)}
                  />
                ) : (
                  <span className={styles.fieldValue}>
                    {node.targetDate
                      ? new Date(node.targetDate + 'T00:00:00').toLocaleDateString()
                      : '—'}
                  </span>
                )}
              </div>
            )}

            {/* Feature-specific */}
            {node.type === 'feature' && (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Priority</span>
                {editing ? (
                  <input
                    className={styles.fieldInput}
                    type="number"
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value)}
                  />
                ) : (
                  <span className={styles.fieldValue}>{node.priority ?? '—'}</span>
                )}
              </div>
            )}

            {/* Requirement-specific */}
            {node.type === 'requirement' && (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Acceptance Criteria</span>
                {editing ? (
                  <textarea
                    className={styles.fieldTextarea}
                    value={editAcceptanceCriteria}
                    onChange={(e) => setEditAcceptanceCriteria(e.target.value)}
                  />
                ) : (
                  <span className={styles.fieldValue}>{node.acceptanceCriteria || '—'}</span>
                )}
              </div>
            )}

            {/* Task-specific */}
            {node.type === 'task' && (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Status</span>
                {editing ? (
                  <select
                    className={styles.fieldSelect}
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>
                    ))}
                  </select>
                ) : (
                  <StatusBadge status={node.status} />
                )}
              </div>
            )}

            {/* GitRef-specific */}
            {node.type === 'gitref' && (
              <>
                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>Repository</span>
                  {editing ? (
                    <input className={styles.fieldInput} value={editRepo} onChange={(e) => setEditRepo(e.target.value)} />
                  ) : (
                    <span className={styles.fieldValue}>{node.repo}</span>
                  )}
                </div>
                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>Ref Type</span>
                  <span className={styles.fieldValue}>{node.refType}</span>
                </div>
                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>Ref</span>
                  {editing ? (
                    <input className={styles.fieldInput} value={editRef} onChange={(e) => setEditRef(e.target.value)} />
                  ) : (
                    <span className={`${styles.fieldValue} mono`}>{node.ref}</span>
                  )}
                </div>
                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>URL</span>
                  {editing ? (
                    <input className={styles.fieldInput} value={editUrl} onChange={(e) => setEditUrl(e.target.value)} />
                  ) : (
                    <span className={styles.fieldValue}>{node.url || '—'}</span>
                  )}
                </div>
                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>Message</span>
                  {editing ? (
                    <textarea className={styles.fieldTextarea} value={editMessage} onChange={(e) => setEditMessage(e.target.value)} />
                  ) : (
                    <span className={styles.fieldValue}>{node.message || '—'}</span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Lineage Breadcrumb */}
          {lineage.length > 1 && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>Lineage</div>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-1)' }}>
                {lineage.map((ancestor, i) => (
                  <span key={ancestor.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                    {i > 0 && <ChevronRight size={12} style={{ color: 'var(--text-muted)' }} />}
                    <span
                      onClick={() => ancestor.id !== nodeId && onNavigate(ancestor)}
                      style={{
                        fontSize: 'var(--font-xs)',
                        color: ancestor.id === nodeId ? 'var(--text-primary)' : `var(--color-${ancestor.type})`,
                        fontWeight: ancestor.id === nodeId ? 600 : 400,
                        cursor: ancestor.id === nodeId ? 'default' : 'pointer',
                      }}
                    >
                      {getNodeTitle(ancestor)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Relationships */}
          <div className={styles.section}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
              <div className={styles.sectionTitle} style={{ marginBottom: 0 }}>Relationships</div>
              <button
                onClick={() => setLinkDialogOpen(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--space-1)',
                  padding: 'var(--space-1) var(--space-2)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-default)',
                  fontSize: 'var(--font-xs)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Link size={12} /> Link Node
              </button>
            </div>

            <div style={{ marginBottom: 'var(--space-3)' }}>
              <div style={{ fontSize: 'var(--font-xs)', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 'var(--space-1)', textTransform: 'uppercase' }}>
                Parents
              </div>
              <div className={styles.relList}>
                {data.parents.length === 0 ? (
                  <span className={styles.emptyRel}>No parents</span>
                ) : (
                  data.parents.map((p) => (
                    <div key={p.id} className={styles.relItem}>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }} onClick={() => onNavigate(p)}>
                        <TypeBadge type={p.type} />
                        <span>{getNodeTitle(p)}</span>
                      </div>
                      <button
                        className={`${styles.iconBtn} ${styles.danger}`}
                        title="Unlink"
                        onClick={async (e) => {
                          e.stopPropagation();
                          // Determine edge type: parent->this
                          const edgeType = EDGE_TYPE_FOR_CHILD[p.type];
                          await api.DELETE('/namespaces/{namespace}/edges', {
                            params: { path: { namespace: NAMESPACE } },
                            body: { sourceId: p.id, targetId: nodeId, type: edgeType },
                          });
                          reload();
                          onUpdated();
                        }}
                      >
                        <Unlink size={12} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 'var(--font-xs)', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 'var(--space-1)', textTransform: 'uppercase' }}>
                Children
              </div>
              <div className={styles.relList}>
                {data.children.length === 0 ? (
                  <span className={styles.emptyRel}>No children</span>
                ) : (
                  data.children.map((c) => (
                    <div key={c.id} className={styles.relItem}>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }} onClick={() => onNavigate(c)}>
                        <TypeBadge type={c.type} />
                        <span>{getNodeTitle(c)}</span>
                      </div>
                      <button
                        className={`${styles.iconBtn} ${styles.danger}`}
                        title="Unlink"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const edgeType = EDGE_TYPE_FOR_CHILD[node.type];
                          await api.DELETE('/namespaces/{namespace}/edges', {
                            params: { path: { namespace: NAMESPACE } },
                            body: { sourceId: nodeId, targetId: c.id, type: edgeType },
                          });
                          reload();
                          onUpdated();
                        }}
                      >
                        <Unlink size={12} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Dependencies */}
          <div className={styles.section}>
            <div className={styles.sectionTitle}>Dependencies</div>
            <DependencyList
              title="Depends on"
              nodes={dependencies}
              emptyText="No dependencies"
              onNavigate={onNavigate}
              onRemove={(n) => removeDependency(nodeId, n.id)}
            />
            <DependencyList
              title="Dependents"
              nodes={dependents}
              emptyText="No dependents"
              onNavigate={onNavigate}
              onRemove={(n) => removeDependency(n.id, nodeId)}
            />
          </div>
        </div>

        {editing && (
          <div className={styles.footer}>
            <button className={styles.cancelBtn} onClick={() => { setEditing(false); reload(); }}>
              Cancel
            </button>
            <button className={styles.saveBtn} onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        )}
      </div>

      {linkDialogOpen && (
        <LinkNodeDialog
          open={linkDialogOpen}
          onOpenChange={setLinkDialogOpen}
          sourceNode={node}
          onLinked={() => { reload(); onUpdated(); }}
        />
      )}
    </>
  );
}
