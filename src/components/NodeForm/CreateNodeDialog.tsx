import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X, Plus, ArrowDown, Trash2 } from 'lucide-react';
import {
  api,
  NAMESPACE,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  VALID_CHILD_TYPES,
  EDGE_TYPE_FOR_CHILD,
  type NodeType,
  type TaskStatus,
  type CreateNodeRequest,
} from '../../api/client';
import styles from './CreateNodeDialog.module.css';

interface NodeFormData {
  type: NodeType;
  title: string;
  description: string;
  // Goal
  targetDate: string;
  // Feature
  priority: string;
  // Requirement
  acceptanceCriteria: string;
  // Task
  status: TaskStatus;
  // GitRef
  repo: string;
  refType: 'commit' | 'branch';
  ref: string;
  url: string;
  message: string;
}

function emptyForm(type: NodeType): NodeFormData {
  return {
    type,
    title: '',
    description: '',
    targetDate: '',
    priority: '',
    acceptanceCriteria: '',
    status: 'backlog',
    repo: '',
    refType: 'branch',
    ref: '',
    url: '',
    message: '',
  };
}

function formToRequest(form: NodeFormData): CreateNodeRequest {
  switch (form.type) {
    case 'vision':
      return { type: 'vision', title: form.title, description: form.description || undefined };
    case 'goal':
      return { type: 'goal', title: form.title, description: form.description || undefined, targetDate: form.targetDate || undefined };
    case 'feature':
      return {
        type: 'feature',
        title: form.title,
        description: form.description || undefined,
        priority: form.priority ? Number(form.priority) : undefined,
      };
    case 'requirement':
      return {
        type: 'requirement',
        title: form.title,
        description: form.description || undefined,
        acceptanceCriteria: form.acceptanceCriteria || undefined,
      };
    case 'task':
      return {
        type: 'task',
        title: form.title,
        description: form.description || undefined,
        status: form.status,
      };
    case 'gitref':
      return {
        type: 'gitref',
        repo: form.repo,
        refType: form.refType,
        ref: form.ref,
        url: form.url || undefined,
        message: form.message || undefined,
      };
  }
}

function isFormValid(form: NodeFormData): boolean {
  if (form.type === 'gitref') {
    return form.repo.trim() !== '' && form.ref.trim() !== '';
  }
  return form.title.trim() !== '';
}

interface CreateNodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

export function CreateNodeDialog({ open, onOpenChange, onCreated }: CreateNodeDialogProps) {
  const [chain, setChain] = useState<NodeFormData[]>([emptyForm('vision')]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleReset = () => {
    setChain([emptyForm('vision')]);
    setError('');
    setSubmitting(false);
  };

  const updateForm = (index: number, updates: Partial<NodeFormData>) => {
    setChain((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...updates };

      // If type changed, cascade: remove any children whose type is no longer valid
      if (updates.type !== undefined) {
        // Trim chain from index+1 onwards if child types become invalid
        for (let i = index + 1; i < next.length; i++) {
          const parentType = next[i - 1].type;
          const allowedTypes = VALID_CHILD_TYPES[parentType];
          if (!allowedTypes.includes(next[i].type)) {
            // Trim from here
            return next.slice(0, i);
          }
        }
      }
      return next;
    });
  };

  const addChild = () => {
    const lastType = chain[chain.length - 1].type;
    const childTypes = VALID_CHILD_TYPES[lastType];
    if (childTypes.length > 0) {
      setChain((prev) => [...prev, emptyForm(childTypes[0])]);
    }
  };

  const removeNode = (index: number) => {
    // Remove this node and all after it
    setChain((prev) => prev.slice(0, index));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError('');

    try {
      const createdIds: string[] = [];

      // Create nodes sequentially
      for (const form of chain) {
        const body = formToRequest(form);
        const { data, error: apiError } = await api.POST('/namespaces/{namespace}/nodes', {
          params: { path: { namespace: NAMESPACE } },
          body,
        });
        if (apiError) {
          throw new Error(apiError.message || 'Failed to create node');
        }
        if (data) {
          createdIds.push(data.id);
        }
      }

      // Create edges between consecutive nodes
      for (let i = 0; i < createdIds.length - 1; i++) {
        const parentType = chain[i].type;
        const edgeType = EDGE_TYPE_FOR_CHILD[parentType];
        const { error: edgeError } = await api.POST('/namespaces/{namespace}/edges', {
          params: { path: { namespace: NAMESPACE } },
          body: {
            sourceId: createdIds[i],
            targetId: createdIds[i + 1],
            type: edgeType,
          },
        });
        if (edgeError) {
          throw new Error(edgeError.message || 'Failed to create edge');
        }
      }

      handleReset();
      onOpenChange(false);
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setSubmitting(false);
    }
  };

  const canAddChild = VALID_CHILD_TYPES[chain[chain.length - 1].type].length > 0;
  const allValid = chain.every(isFormValid);

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) handleReset(); onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog}>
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
              {chain.map((form, i) => {
                const allowedTypes = i === 0
                  ? NODE_TYPES
                  : VALID_CHILD_TYPES[chain[i - 1].type];

                return (
                  <div key={i}>
                    {i > 0 && (
                      <div className={styles.connector}>
                        <div className={styles.connectorArrow}>
                          <ArrowDown size={16} />
                          <span style={{ fontSize: 'var(--font-xs)' }}>
                            {EDGE_TYPE_FOR_CHILD[chain[i - 1].type].replace(/_/g, ' ')}
                          </span>
                        </div>
                      </div>
                    )}
                    <div className={styles.nodeForm}>
                      <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Type</label>
                          <select
                            className={styles.select}
                            value={form.type}
                            onChange={(e) => updateForm(i, { type: e.target.value as NodeType })}
                          >
                            {allowedTypes.map((t) => (
                              <option key={t} value={t}>{NODE_TYPE_LABELS[t]}</option>
                            ))}
                          </select>
                        </div>
                        {form.type !== 'gitref' && (
                          <div className={styles.formGroup} style={{ flex: 2 }}>
                            <label className={styles.label}>Title</label>
                            <input
                              className={styles.input}
                              value={form.title}
                              onChange={(e) => updateForm(i, { title: e.target.value })}
                              placeholder={`Enter ${NODE_TYPE_LABELS[form.type].toLowerCase()} title`}
                            />
                          </div>
                        )}
                        {i > 0 && (
                          <button
                            className={styles.removeBtn}
                            onClick={() => removeNode(i)}
                            title="Remove this node and children"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>

                      {form.type !== 'gitref' && (
                        <div className={styles.formGroup} style={{ marginBottom: 'var(--space-3)' }}>
                          <label className={styles.label}>Description</label>
                          <textarea
                            className={styles.textarea}
                            value={form.description}
                            onChange={(e) => updateForm(i, { description: e.target.value })}
                            placeholder="Optional description"
                          />
                        </div>
                      )}

                      {/* Type-specific fields */}
                      {form.type === 'goal' && (
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Target Date</label>
                          <input
                            className={styles.input}
                            type="date"
                            value={form.targetDate}
                            onChange={(e) => updateForm(i, { targetDate: e.target.value })}
                          />
                        </div>
                      )}

                      {form.type === 'feature' && (
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Priority (lower = higher)</label>
                          <input
                            className={styles.input}
                            type="number"
                            value={form.priority}
                            onChange={(e) => updateForm(i, { priority: e.target.value })}
                            placeholder="e.g. 1"
                          />
                        </div>
                      )}

                      {form.type === 'requirement' && (
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Acceptance Criteria</label>
                          <textarea
                            className={styles.textarea}
                            value={form.acceptanceCriteria}
                            onChange={(e) => updateForm(i, { acceptanceCriteria: e.target.value })}
                            placeholder="Define acceptance criteria"
                          />
                        </div>
                      )}

                      {form.type === 'task' && (
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Status</label>
                          <select
                            className={styles.select}
                            value={form.status}
                            onChange={(e) => updateForm(i, { status: e.target.value as TaskStatus })}
                          >
                            {TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      {form.type === 'gitref' && (
                        <>
                          <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Repository</label>
                              <input
                                className={styles.input}
                                value={form.repo}
                                onChange={(e) => updateForm(i, { repo: e.target.value })}
                                placeholder="e.g. d4nyll/nodoplex"
                              />
                            </div>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Ref Type</label>
                              <select
                                className={styles.select}
                                value={form.refType}
                                onChange={(e) => updateForm(i, { refType: e.target.value as 'commit' | 'branch' })}
                              >
                                <option value="branch">Branch</option>
                                <option value="commit">Commit</option>
                              </select>
                            </div>
                          </div>
                          <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Ref</label>
                              <input
                                className={styles.input}
                                value={form.ref}
                                onChange={(e) => updateForm(i, { ref: e.target.value })}
                                placeholder="Branch name or commit SHA"
                              />
                            </div>
                          </div>
                          <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>URL</label>
                              <input
                                className={styles.input}
                                value={form.url}
                                onChange={(e) => updateForm(i, { url: e.target.value })}
                                placeholder="https://github.com/..."
                              />
                            </div>
                          </div>
                          <div className={styles.formGroup}>
                            <label className={styles.label}>Message</label>
                            <textarea
                              className={styles.textarea}
                              value={form.message}
                              onChange={(e) => updateForm(i, { message: e.target.value })}
                              placeholder="Commit message or description"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              <button
                className={styles.addChildBtn}
                onClick={addChild}
                disabled={!canAddChild}
                title={canAddChild ? 'Add a child node' : 'This node type cannot have children'}
              >
                <Plus size={14} />
                Add Child Node
              </button>
            </div>
          </div>

          {error && <div className={styles.error}>{error}</div>}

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
