import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X, Plus, ArrowUp, Trash2 } from 'lucide-react';
import {
  shortTitle,
  api,
  unwrap,
  userHeader,
  optionalInt,
  defaultPriority,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  STATUSES,
  STATUS_LABELS,
  PARENT_TYPE,
  CHILD_TYPE,
  type Node,
  type NodeType,
  type Status,
} from '../../api/client';
import { useAppContext } from '../Layout/AppContext';
import styles from './CreateNodeDialog.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

interface NodeFormData {
  title: string;
  description: string;
  status: Status;
  assignee: string;
}

const emptyForm = (): NodeFormData => ({ title: '', description: '', status: 'not_started', assignee: '' });

// Every Type except product, which only CreateProduct creates
const CREATABLE_TYPES = NODE_TYPES.filter((t) => t !== 'product');

// The Types of the chain: each Node after the first is a Child of the Node before it
function chainTypes(firstType: NodeType, length: number): NodeType[] {
  const types = [firstType];
  while (types.length < length) {
    const next = CHILD_TYPE[types[types.length - 1]];
    if (!next) break;
    types.push(next);
  }
  return types;
}

interface CreateNodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // The Parent to create the first Node under
  parent?: Node;
  onCreated: () => void;
}

export function CreateNodeDialog({ open, onOpenChange, parent, onCreated }: CreateNodeDialogProps) {
  const { graph, slug } = useAppContext();
  const [firstType, setFirstType] = useState<NodeType>((parent && CHILD_TYPE[parent.type]) || 'vision');
  const [parentIds, setParentIds] = useState<string[]>(parent ? [parent.id] : []);
  const [parentFilter, setParentFilter] = useState('');
  // The priority text of each Parent, pre-filled with the default of the server. Empty: the server gives the priority.
  const [priorities, setPriorities] = useState<Record<string, string>>({});
  const [chain, setChain] = useState<NodeFormData[]>([emptyForm()]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const types = chainTypes(firstType, chain.length);
  const parentType = PARENT_TYPE[firstType];
  const candidates = graph.nodes.filter((n) => n.type === parentType);
  // A Vision has exactly one Parent, the Product Node
  const effectiveParentIds = firstType === 'vision' ? candidates.map((n) => n.id) : parentIds;
  const shownCandidates = candidates.filter((n) =>
    n.fields.title.toLowerCase().includes(parentFilter.toLowerCase()),
  );

  // Pre-fill the priority of each chosen Parent that has none yet
  const parentIdsKey = effectiveParentIds.join(',');
  useEffect(() => {
    for (const id of parentIdsKey ? parentIdsKey.split(',') : []) {
      defaultPriority(slug, id).then(
        (p) => setPriorities((prev) => (id in prev ? prev : { ...prev, [id]: String(p) })),
        () => {}, // The box stays empty, and the server gives the priority
      );
    }
  }, [slug, parentIdsKey]);

  const changeFirstType = (type: NodeType) => {
    setFirstType(type);
    setParentIds([]);
    // Drop the Nodes that can't be in a chain that starts with this Type
    setChain((prev) => prev.slice(0, chainTypes(type, prev.length).length));
  };

  const toggleParent = (id: string) => {
    setParentIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  };

  const updateForm = (index: number, updates: Partial<NodeFormData>) => {
    setChain((prev) => prev.map((f, i) => (i === index ? { ...f, ...updates } : f)));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      let parents = effectiveParentIds;
      for (const [i, form] of chain.entries()) {
        const created = await unwrap(
          api.POST('/products/{slug}/nodes', {
            params: { path: { slug }, header: userHeader() },
            body: {
              type: types[i],
              parents: parents.map((id) => ({ id, priority: i === 0 ? optionalInt(priorities[id] ?? '') : undefined })),
              fields: {
                title: form.title,
                description: form.description || undefined,
                status: form.status,
                assignee: form.assignee || undefined,
              },
            },
          }),
        );
        parents = [created.id];
      }
      onOpenChange(false);
      onCreated();
    } catch (err) {
      setError(err);
      // Show the Nodes of the chain that the server created before the refusal
      onCreated();
    } finally {
      setSubmitting(false);
    }
  };

  const priorityInput = (id: string) => (
    <input
      className={styles.priorityInput}
      type="number"
      value={priorities[id] ?? ''}
      onChange={(e) => setPriorities((prev) => ({ ...prev, [id]: e.target.value }))}
      placeholder="priority"
      title="The priority under this Parent. Pre-filled with the priority the server gives if you clear the box."
    />
  );

  const canAddChild = CHILD_TYPE[types[types.length - 1]] !== null;
  const allValid = effectiveParentIds.length > 0 && chain.every((f) => f.title.trim() !== '');

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <div className={styles.header}>
            <Dialog.Title asChild>
              <h2>Create Node{chain.length > 1 ? 's' : ''}</h2>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button className={styles.closeBtn}><X size={16} /></button>
            </Dialog.Close>
          </div>

          <div className={styles.body}>
            <div className={styles.chain}>
              <div className={styles.nodeForm}>
                <div className={styles.formGroup}>
                  <label className={styles.label}>
                    {firstType === 'vision'
                      ? 'Parent (a Vision has exactly one Parent, the Product)'
                      : `Parents (one or more ${parentType ? NODE_TYPE_LABELS[parentType] : ''} Nodes)`}
                  </label>
                  {candidates.length === 0 ? (
                    <span className={styles.label}>
                      No {parentType && NODE_TYPE_LABELS[parentType]} Nodes to choose from. Create one first.
                    </span>
                  ) : firstType === 'vision' ? (
                    <div className={styles.parentList}>
                      {candidates.map((n) => (
                        <div key={n.id} className={styles.parentOption}>
                          <span>{shortTitle(n.fields.title)}</span>
                          {priorityInput(n.id)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      {candidates.length > 6 && (
                        <input
                          className={styles.input}
                          value={parentFilter}
                          onChange={(e) => setParentFilter(e.target.value)}
                          placeholder="Filter by title"
                        />
                      )}
                      <div className={styles.parentList}>
                        {shownCandidates.map((n) => (
                          <div key={n.id} className={styles.parentOption}>
                            <label className={styles.parentOption}>
                              <input
                                type="checkbox"
                                checked={parentIds.includes(n.id)}
                                onChange={() => toggleParent(n.id)}
                              />
                              {shortTitle(n.fields.title)}
                            </label>
                            {parentIds.includes(n.id) && priorityInput(n.id)}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {chain.map((form, i) => (
                <div key={i}>
                  <div className={styles.connector}>
                    <div className={styles.connectorArrow}>
                      <ArrowUp size={16} />
                      <span style={{ fontSize: 'var(--font-xs)' }}>
                        {i === 0 ? 'new Child of the Parents above' : 'Child of the Node above'}
                      </span>
                    </div>
                  </div>
                  <div className={styles.nodeForm}>
                    <div className={styles.formRow}>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Type</label>
                        {i === 0 ? (
                          <select
                            className={styles.select}
                            value={firstType}
                            onChange={(e) => changeFirstType(e.target.value as NodeType)}
                          >
                            {CREATABLE_TYPES.map((t) => (
                              <option key={t} value={t}>{NODE_TYPE_LABELS[t]}</option>
                            ))}
                          </select>
                        ) : (
                          <span>{NODE_TYPE_LABELS[types[i]]}</span>
                        )}
                      </div>
                      <div className={styles.formGroup} style={{ flex: 3 }}>
                        <label className={styles.label}>Title</label>
                        <input
                          className={styles.input}
                          value={form.title}
                          onChange={(e) => updateForm(i, { title: e.target.value })}
                          placeholder={`Enter ${NODE_TYPE_LABELS[types[i]].toLowerCase()} title`}
                        />
                      </div>
                      {i > 0 && (
                        <button
                          className={styles.removeBtn}
                          onClick={() => setChain((prev) => prev.slice(0, i))}
                          title="Remove this Node and the Nodes below it"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    <div className={styles.formGroup} style={{ marginBottom: 'var(--space-3)' }}>
                      <label className={styles.label}>Description</label>
                      <textarea
                        className={styles.textarea}
                        value={form.description}
                        onChange={(e) => updateForm(i, { description: e.target.value })}
                        placeholder="Optional description"
                      />
                    </div>

                    <div className={styles.formRow}>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Status (a new Node is a leaf)</label>
                        <select
                          className={styles.select}
                          value={form.status}
                          onChange={(e) => updateForm(i, { status: e.target.value as Status })}
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                          ))}
                        </select>
                      </div>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Assignee (user ID)</label>
                        <input
                          className={styles.input}
                          value={form.assignee}
                          onChange={(e) => updateForm(i, { assignee: e.target.value })}
                          placeholder="No assignee"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <button
                className={styles.addChildBtn}
                onClick={() => setChain((prev) => [...prev, emptyForm()])}
                disabled={!canAddChild}
                title={canAddChild ? 'Add a Child of the last Node' : 'A SubTask has no Children'}
              >
                <Plus size={14} />
                Add Child Node
              </button>
            </div>
          </div>

          {error != null && <ErrorMessage className={styles.error} error={error} />}

          <div className={styles.footer}>
            <Dialog.Close asChild>
              <button className={styles.cancelBtn}>Cancel</button>
            </Dialog.Close>
            <button
              className={styles.submitBtn}
              onClick={handleSubmit}
              disabled={!allValid || submitting}
            >
              {submitting ? 'Creating...' : `Create ${chain.length} Node${chain.length > 1 ? 's' : ''}`}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
