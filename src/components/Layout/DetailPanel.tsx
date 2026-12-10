import { useState, type ReactNode } from 'react';
import {
  X,
  Pencil,
  Trash2,
  Link,
  Unlink,
  Eye,
  EyeOff,
  Archive,
  ArchiveRestore,
  ArrowUp,
  ArrowDown,
  Plus,
} from 'lucide-react';
import {
  shortTitle,
  api,
  ApiError,
  unwrap,
  userHeader,
  STATUSES,
  STATUS_LABELS,
  CHILD_TYPE,
  NODE_TYPE_LABELS,
  type Edge,
  type FieldUpdates,
  type Node,
  type Status,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { CopyButton } from '../common/CopyButton';
import { StatusBadge, BlockedBadge, ArchivedBadge } from '../common/StatusBadge';
import { LinkNodeDialog } from '../NodeForm/LinkNodeDialog';
import { CascadeDeleteDialog } from './CascadeDeleteDialog';
import { useAppContext } from './AppContext';
import styles from './DetailPanel.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

interface DetailPanelProps {
  nodeId: string;
  onClose: () => void;
  onNavigate: (nodeId: string) => void;
}

// A Node at the other end of an Edge of the selected Node
interface Related {
  edge: Edge;
  node: Node;
}

// Returns the payload object, undefined for an empty text, or null when the
// text isn't a JSON object
function parsePayload(text: string): Record<string, unknown> | undefined | null {
  if (text.trim() === '') return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

interface RelationListProps {
  title: string;
  items: Related[];
  emptyText: string;
  removeTitle: string;
  onNavigate: (nodeId: string) => void;
  onRemove: (item: Related) => void;
  // More controls for each row, e.g. to reorder Children
  extra?: (item: Related, index: number) => ReactNode;
}

function RelationList({ title, items, emptyText, removeTitle, onNavigate, onRemove, extra }: RelationListProps) {
  const { graph } = useAppContext();
  return (
    <div style={{ marginBottom: 'var(--space-3)' }}>
      <div className={styles.relTitle}>{title}</div>
      <div className={styles.relList}>
        {items.length === 0 ? (
          <span className={styles.emptyRel}>{emptyText}</span>
        ) : (
          items.map((item, i) => (
            <div key={item.edge.id} className={styles.relItem}>
              {/* The title has a line of its own, so it always shows in full */}
              <div className={styles.relText} onClick={() => onNavigate(item.node.id)}>
                {shortTitle(item.node.fields.title)}
              </div>
              <div className={styles.relMeta}>
                <div className={styles.relMain} onClick={() => onNavigate(item.node.id)}>
                  <TypeBadge type={item.node.type} />
                  <StatusBadge status={item.node.fields.status} derived={!graph.leaves.has(item.node.id)} />
                  {graph.blocked.has(item.node.id) && <BlockedBadge />}
                  <ArchivedBadge node={item.node} />
                </div>
                {extra?.(item, i)}
                <button className={`${styles.iconBtn} ${styles.danger}`} title={removeTitle} onClick={() => onRemove(item)}>
                  <Unlink size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function DetailPanel({ nodeId, onClose, onNavigate }: DetailPanelProps) {
  const { graph, graphLoading, slug, userId, refresh, openCreateDialog } = useAppContext();
  const node = graph.byId.get(nodeId);

  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  // True after the server refuses a delete with has_incoming_edges
  const [cascadeOffered, setCascadeOffered] = useState(false);
  const [cascadeOpen, setCascadeOpen] = useState(false);

  // Edit state
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAssignee, setEditAssignee] = useState('');

  // New Output
  const [outputType, setOutputType] = useState('');
  const [outputTitle, setOutputTitle] = useState('');
  const [outputPayload, setOutputPayload] = useState('');

  // Leave edit and delete-confirm mode when switching Nodes
  const [prevNodeId, setPrevNodeId] = useState(nodeId);
  if (nodeId !== prevNodeId) {
    setPrevNodeId(nodeId);
    setEditing(false);
    setConfirmDelete(false);
    setCascadeOffered(false);
    setError(null);
  }

  if (!node) {
    return (
      <div className={styles.panel}>
        <div className={styles.header}>
          <span style={{ color: 'var(--text-muted)' }}>
            {graphLoading
              ? 'Loading...'
              : 'This Node is deleted, or it is archived and "Include archived" is off.'}
          </span>
          <button className={styles.iconBtn} onClick={onClose} title="Close"><X size={16} /></button>
        </div>
      </div>
    );
  }

  const path = { slug, id: node.id };
  const isLeaf = graph.leaves.has(node.id);
  const watching = node.watchers.includes(userId);

  // Runs the requests of a write, shows the refusal of the server, and reads
  // the graph again. Returns true if each request succeeded.
  const write = async (requests: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await requests();
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setBusy(false);
      refresh();
    }
  };

  // Each write sends the version of the Node that this client last read
  const updateFields = (fields: FieldUpdates) =>
    write(() =>
      unwrap(
        api.PATCH('/products/{slug}/nodes/{id}', {
          params: { path, header: userHeader() },
          body: { version: node.version, fields },
        }),
      ),
    );

  // An Edge write sends the version of the Tail Node
  const tailVersion = (edge: Edge) => graph.byId.get(edge.tailId)?.version ?? 0;

  const deleteEdge = (edge: Edge) =>
    write(() =>
      unwrap(
        api.DELETE('/products/{slug}/edges/{id}', {
          params: { path: { slug, id: edge.id }, header: userHeader(), query: { version: tailVersion(edge) } },
        }),
      ),
    );

  const setPriority = (edge: Edge, priority: number) =>
    unwrap(
      api.PATCH('/products/{slug}/edges/{id}', {
        params: { path: { slug, id: edge.id }, header: userHeader() },
        body: { priority, version: tailVersion(edge) },
      }),
    );

  // An input that sets the priority of a Hierarchical Edge to any integer, on Enter or blur
  const priorityEditor = (edge: Edge) => (
    <input
      key={`${edge.id}:${edge.priority}`}
      className={styles.priority}
      type="number"
      defaultValue={edge.priority}
      disabled={busy}
      title="Priority (lower first). Press Enter to save."
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={(e) => {
        const value = e.target.value.trim();
        if (value !== '' && Number(value) !== edge.priority) write(() => setPriority(edge, Number(value)));
      }}
    />
  );

  const related = (keep: (e: Edge) => boolean, otherEnd: (e: Edge) => string): Related[] =>
    graph.edges.filter(keep).flatMap((edge) => {
      const other = graph.byId.get(otherEnd(edge));
      return other ? [{ edge, node: other }] : [];
    });

  const parents = related((e) => e.kind === 'hierarchical' && e.tailId === node.id, (e) => e.headId);
  // The order of ListNodes with the sort priority: priority, then id
  const children = related((e) => e.kind === 'hierarchical' && e.headId === node.id, (e) => e.tailId).sort(
    (a, b) => (a.edge.priority ?? 0) - (b.edge.priority ?? 0) || (a.node.id < b.node.id ? -1 : 1),
  );
  const prerequisites = related((e) => e.kind === 'dependency' && e.tailId === node.id, (e) => e.headId);
  const dependents = related((e) => e.kind === 'dependency' && e.headId === node.id, (e) => e.tailId);

  // Moves a Child one place up (step -1) or down (step 1) among its siblings
  const moveChild = (index: number, step: -1 | 1) => {
    const a = children[index].edge;
    const b = children[index + step].edge;
    const pa = a.priority ?? 0;
    const pb = b.priority ?? 0;
    write(async () => {
      if (pa !== pb) {
        await setPriority(a, pb);
        await setPriority(b, pa);
      } else {
        // ponytail: with equal priorities, the id decides the order, so move
        // just past the neighbor. A run of 3 or more equal priorities can
        // make the Child jump further.
        await setPriority(a, pb + step);
      }
    });
  };

  const startEditing = () => {
    setEditTitle(node.fields.title);
    setEditDescription(node.fields.description ?? '');
    setEditAssignee(node.fields.assignee ?? '');
    setEditing(true);
  };

  const handleSave = async () => {
    // Send only the Fields that changed. null removes the value of a Field.
    const fields: FieldUpdates = {};
    if (editTitle !== node.fields.title) fields.title = editTitle;
    if (editDescription !== (node.fields.description ?? '')) fields.description = editDescription || null;
    if (editAssignee !== (node.fields.assignee ?? '')) fields.assignee = editAssignee || null;
    if (Object.keys(fields).length === 0 || (await updateFields(fields))) setEditing(false);
  };

  const payload = parsePayload(outputPayload);
  const addOutput = async () => {
    const output = { outputType, title: outputTitle || undefined, payload: payload ?? undefined };
    if (await updateFields({ outputs: [...node.fields.outputs, output] })) {
      setOutputType('');
      setOutputTitle('');
      setOutputPayload('');
    }
  };

  const toggleArchived = () =>
    write(() =>
      unwrap(
        api.POST(node.archivedMark ? '/products/{slug}/nodes/{id}/unarchive' : '/products/{slug}/nodes/{id}/archive', {
          params: { path, header: userHeader() },
          body: { version: node.version },
        }),
      ),
    );

  // Watching sends no version, and records no Change Entry
  const toggleWatching = () =>
    write(() =>
      unwrap(
        api.POST(watching ? '/products/{slug}/nodes/{id}/unwatch' : '/products/{slug}/nodes/{id}/watch', {
          params: { path, header: userHeader() },
        }),
      ),
    );

  const handleDelete = async () => {
    let refusedForEdges = false;
    const deleted = await write(() =>
      unwrap(
        api.DELETE('/products/{slug}/nodes/{id}', {
          params: { path, header: userHeader(), query: { version: node.version } },
        }),
      ).catch((err) => {
        refusedForEdges = err instanceof ApiError && err.code === 'has_incoming_edges';
        throw err;
      }),
    );
    if (deleted) onClose();
    else setConfirmDelete(false);
    setCascadeOffered(refusedForEdges);
  };

  return (
    <>
      <div className={styles.overlay} onClick={onClose} />
      <div className={styles.panel}>
        <div className={styles.header}>
          <div className={styles.headerTop}>
            <TypeBadge type={node.type} />
            <div className={styles.headerActions}>
              {!editing && (
                <button className={styles.iconBtn} onClick={startEditing} title="Edit">
                  <Pencil size={14} />
                </button>
              )}
              <button
                className={`${styles.iconBtn} ${watching ? styles.on : ''}`}
                onClick={toggleWatching}
                disabled={busy}
                title={watching ? 'Unwatch' : 'Watch'}
              >
                {watching ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button
                className={styles.iconBtn}
                onClick={toggleArchived}
                disabled={busy}
                title={node.archivedMark ? 'Unarchive (remove the archived mark)' : 'Archive (place the archived mark)'}
              >
                {node.archivedMark ? <ArchiveRestore size={14} /> : <Archive size={14} />}
              </button>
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
          {/* The title has a row of its own, so it always shows in full */}
          {!editing ? (
            <div className={styles.headerTitle}>{node.fields.title}</div>
          ) : (
            <input className={styles.fieldInput} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
          )}
        </div>

        <div className={styles.body}>
          {error != null && <ErrorMessage className={styles.error} error={error} />}
          {cascadeOffered && (
            <button className={styles.cascadeBtn} onClick={() => setCascadeOpen(true)}>
              Cascade delete: delete this Node and everything below it
            </button>
          )}

          {confirmDelete && (
            <div className={styles.deleteConfirm}>
              <span className={styles.deleteConfirmText}>
                {node.type === 'product'
                  ? 'Delete this Product?'
                  : 'Delete this Node and the Edges that point from it?'}
              </span>
              <button className={styles.deleteCancelBtn} onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button className={styles.deleteConfirmBtn} onClick={handleDelete} disabled={busy}>
                Delete
              </button>
            </div>
          )}

          <div className={styles.badges}>
            <StatusBadge status={node.fields.status} derived={!isLeaf} />
            {graph.blocked.has(node.id) && <BlockedBadge />}
            <ArchivedBadge node={node} />
          </div>

          <div className={styles.section}>
            <div className={styles.sectionTitle}>Details</div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>ID</span>
              <span className={styles.idText}>
                {node.id}
                <CopyButton text={node.id} label="ID" />
              </span>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Version</span>
              <span className={styles.idText}>
                {node.version}
                <CopyButton text={String(node.version)} label="version" />
              </span>
            </div>

            {node.type === 'product' && (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Slug</span>
                <span className={styles.idText}>
                  {node.fields.slug}
                  {node.fields.slug && <CopyButton text={node.fields.slug} label="slug" />}
                </span>
              </div>
            )}

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Description</span>
              {editing ? (
                <textarea
                  className={styles.fieldTextarea}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              ) : (
                <span className={styles.fieldValue}>{node.fields.description || '—'}</span>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Status</span>
              {/* A client sets the status of a leaf. The server refuses to set a
                  derived status, and its refusal shows above. */}
              <select
                className={styles.fieldSelect}
                value={node.fields.status}
                disabled={busy}
                onChange={(e) => updateFields({ status: e.target.value as Status })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </select>
              <span className={styles.hint}>
                {isLeaf
                  ? 'This Node is a leaf, so a client sets its status.'
                  : 'This Node has Children, so Nodoplex derives its status from the Children and the Prerequisites.'}
                {graph.blocked.has(node.id) && ' It is blocked: a Prerequisite is neither done nor archived.'}
              </span>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Assignee</span>
              {editing ? (
                <input
                  className={styles.fieldInput}
                  value={editAssignee}
                  onChange={(e) => setEditAssignee(e.target.value)}
                  placeholder="No assignee"
                />
              ) : (
                <div className={styles.inlineRow}>
                  <span className={styles.fieldValue}>{node.fields.assignee ?? '—'}</span>
                  {node.fields.assignee !== userId && (
                    <button className={styles.smallBtn} disabled={busy} onClick={() => updateFields({ assignee: userId })}>
                      Assign to me
                    </button>
                  )}
                  {node.fields.assignee && (
                    <button className={styles.smallBtn} disabled={busy} onClick={() => updateFields({ assignee: null })}>
                      Unassign
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Archived mark, archived</span>
              <span className={styles.fieldValue}>
                {node.archivedMark ? 'Carries the archived mark' : 'No archived mark'},{' '}
                {node.archived
                  ? node.archivedMark
                    ? 'so it is archived'
                    : 'but it is archived, because each path to the Product passes through a Node with the mark'
                  : 'not archived'}
              </span>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Watchers</span>
              <span className={styles.fieldValue}>{node.watchers.join(', ') || 'No watchers'}</span>
            </div>
          </div>

          {/* Outputs */}
          <div className={styles.section}>
            <div className={styles.sectionTitle}>Outputs</div>
            <div className={styles.relList}>
              {node.fields.outputs.length === 0 && <span className={styles.emptyRel}>No Outputs</span>}
              {node.fields.outputs.map((o, i) => (
                <div key={i} className={styles.outputItem}>
                  <div className={styles.inlineRow}>
                    <span className="mono" style={{ fontSize: 'var(--font-xs)' }}>{o.outputType}</span>
                    <span className={styles.relText}>{o.title}</span>
                    <button
                      className={`${styles.iconBtn} ${styles.danger}`}
                      title="Remove Output"
                      disabled={busy}
                      onClick={() => updateFields({ outputs: node.fields.outputs.filter((_, j) => j !== i) })}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  {o.payload && (
                    <pre className={`${styles.payload} mono`}>{JSON.stringify(o.payload, null, 2)}</pre>
                  )}
                </div>
              ))}
              <div className={styles.outputForm}>
                <div className={styles.inlineRow}>
                  <input
                    className={styles.fieldInput}
                    value={outputType}
                    onChange={(e) => setOutputType(e.target.value)}
                    placeholder="Output type, e.g. git_branch"
                  />
                  <input
                    className={styles.fieldInput}
                    value={outputTitle}
                    onChange={(e) => setOutputTitle(e.target.value)}
                    placeholder="Title (optional)"
                  />
                </div>
                <textarea
                  className={`${styles.fieldTextarea} mono`}
                  value={outputPayload}
                  onChange={(e) => setOutputPayload(e.target.value)}
                  placeholder={'Payload (optional JSON object), e.g. {"repository": "https://github.com/d4nyll/nodoplex.git", "branch": "feat/x"}'}
                />
                {payload === null && <span className={styles.error}>The payload must be a JSON object</span>}
                <button
                  className={styles.smallBtn}
                  onClick={addOutput}
                  disabled={busy || !outputType || payload === null}
                >
                  <Plus size={12} /> Add Output
                </button>
              </div>
            </div>
          </div>

          {/* Hierarchy */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle} style={{ marginBottom: 0 }}>Relationships</div>
              <div className={styles.inlineRow}>
                {CHILD_TYPE[node.type] && (
                  <button className={styles.smallBtn} onClick={() => openCreateDialog(node)}>
                    <Plus size={12} /> New {NODE_TYPE_LABELS[CHILD_TYPE[node.type]!]}
                  </button>
                )}
                <button className={styles.smallBtn} onClick={() => setLinkDialogOpen(true)}>
                  <Link size={12} /> Link Node
                </button>
              </div>
            </div>

            <RelationList
              title="Parents (with the priority of this Node under each)"
              items={parents}
              emptyText="No Parents"
              removeTitle="Delete the Hierarchical Edge"
              onNavigate={onNavigate}
              onRemove={(item) => deleteEdge(item.edge)}
              extra={(item) => priorityEditor(item.edge)}
            />
            <RelationList
              title="Children, by priority (lower first)"
              items={children}
              emptyText="No Children, so this Node is a leaf"
              removeTitle="Delete the Hierarchical Edge"
              onNavigate={onNavigate}
              onRemove={(item) => deleteEdge(item.edge)}
              extra={(item, i) => (
                <>
                  {priorityEditor(item.edge)}
                  <button
                    className={styles.iconBtn}
                    title="Move up"
                    disabled={busy || i === 0}
                    onClick={() => moveChild(i, -1)}
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    className={styles.iconBtn}
                    title="Move down"
                    disabled={busy || i === children.length - 1}
                    onClick={() => moveChild(i, 1)}
                  >
                    <ArrowDown size={12} />
                  </button>
                </>
              )}
            />
          </div>

          {/* Dependencies */}
          <div className={styles.section}>
            <div className={styles.sectionTitle}>Dependencies</div>
            <RelationList
              title="Prerequisites (this Node depends on)"
              items={prerequisites}
              emptyText="No Prerequisites"
              removeTitle="Delete the Dependency Edge"
              onNavigate={onNavigate}
              onRemove={(item) => deleteEdge(item.edge)}
            />
            <RelationList
              title="Dependents (depend on this Node)"
              items={dependents}
              emptyText="No Dependents"
              removeTitle="Delete the Dependency Edge"
              onNavigate={onNavigate}
              onRemove={(item) => deleteEdge(item.edge)}
            />
          </div>
        </div>

        {editing && (
          <div className={styles.footer}>
            <button className={styles.cancelBtn} onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button className={styles.saveBtn} onClick={handleSave} disabled={busy || !editTitle.trim()}>
              {busy ? 'Saving...' : 'Save'}
            </button>
          </div>
        )}
      </div>

      {linkDialogOpen && (
        <LinkNodeDialog
          open={linkDialogOpen}
          onOpenChange={setLinkDialogOpen}
          node={node}
          onLinked={refresh}
        />
      )}
      <CascadeDeleteDialog
        open={cascadeOpen}
        onOpenChange={setCascadeOpen}
        slug={slug}
        node={node}
        onDeleted={onClose}
        onProgress={refresh}
      />
    </>
  );
}
