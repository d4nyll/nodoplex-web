import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import {
  shortTitle,
  api,
  unwrap,
  userHeader,
  optionalInt,
  defaultPriority,
  PARENT_TYPE,
  CHILD_TYPE,
  type Node,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { useAppContext } from '../Layout/AppContext';
import styles from './LinkNodeDialog.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

type Relation = 'prerequisite' | 'dependent' | 'parent' | 'child';

const RELATION_LABELS: Record<Relation, string> = {
  prerequisite: 'This Node depends on the target (Dependency Edge)',
  dependent: 'The target depends on this Node (Dependency Edge)',
  parent: 'The target is a Parent of this Node (Hierarchical Edge)',
  child: 'The target is a Child of this Node (Hierarchical Edge)',
};

const MAX_RESULTS = 20;

interface LinkNodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  node: Node;
  onLinked: () => void;
}

export function LinkNodeDialog({ open, onOpenChange, node, onLinked }: LinkNodeDialogProps) {
  const { graph, slug } = useAppContext();
  const [relation, setRelation] = useState<Relation>('prerequisite');
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<Node | null>(null);
  const [priority, setPriority] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const relations = (Object.keys(RELATION_LABELS) as Relation[]).filter(
    (r) => (r !== 'parent' || PARENT_TYPE[node.type]) && (r !== 'child' || CHILD_TYPE[node.type]),
  );

  // A Hierarchical Edge needs the Type one level up or down. The server
  // checks every other rule (e.g. cycles), and its refusal shows here.
  const requiredType =
    relation === 'parent' ? PARENT_TYPE[node.type] : relation === 'child' ? CHILD_TYPE[node.type] : null;
  const results = graph.nodes
    .filter(
      (n) =>
        n.id !== node.id &&
        (!requiredType || n.type === requiredType) &&
        n.fields.title.toLowerCase().includes(search.toLowerCase()),
    )
    .slice(0, MAX_RESULTS);

  // Pre-fill the priority with the default of the server for the Parent of the new Edge
  const parentId = relation === 'parent' ? target?.id : relation === 'child' ? node.id : undefined;
  useEffect(() => {
    if (!parentId) return;
    let current = true;
    defaultPriority(slug, parentId).then(
      (p) => current && setPriority(String(p)),
      () => {}, // The box keeps its text
    );
    return () => {
      current = false;
    };
  }, [slug, parentId]);

  const handleSubmit = async () => {
    if (!target) return;
    setSubmitting(true);
    setError(null);
    try {
      const hierarchical = relation === 'parent' || relation === 'child';
      const thisIsTail = relation === 'prerequisite' || relation === 'parent';
      const tail = thisIsTail ? node : target;
      const head = thisIsTail ? target : node;
      await unwrap(
        api.POST('/products/{slug}/edges', {
          params: { path: { slug }, header: userHeader() },
          body: {
            kind: hierarchical ? 'hierarchical' : 'dependency',
            tailId: tail.id,
            headId: head.id,
            // Empty: the server gives the priority
            priority: hierarchical ? optionalInt(priority) : undefined,
            // The version of the Tail Node that this client last read
            version: tail.version,
          },
        }),
      );
      onOpenChange(false);
      onLinked();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <div className={styles.header}>
            <Dialog.Title asChild>
              <h2>Link Node</h2>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button className={styles.closeBtn}><X size={16} /></button>
            </Dialog.Close>
          </div>

          <div className={styles.body}>
            <div className={styles.formGroup}>
              <span className={styles.label}>This Node</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <TypeBadge type={node.type} />
                <span style={{ fontSize: 'var(--font-sm)' }}>{shortTitle(node.fields.title)}</span>
              </div>
            </div>

            <div className={styles.formGroup}>
              <span className={styles.label}>Relation</span>
              <select
                className={styles.select}
                value={relation}
                onChange={(e) => {
                  setRelation(e.target.value as Relation);
                  setTarget(null);
                }}
              >
                {relations.map((r) => (
                  <option key={r} value={r}>{RELATION_LABELS[r]}</option>
                ))}
              </select>
            </div>

            {requiredType && (
              <div className={styles.formGroup}>
                <span className={styles.label}>
                  Priority of the Child under the Parent (lower first). Pre-filled with the priority that the
                  server gives if you clear the box.
                </span>
                <input
                  className={styles.input}
                  type="number"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  placeholder="Given by the server"
                />
              </div>
            )}

            <div className={styles.formGroup}>
              <span className={styles.label}>Target Node</span>
              <input
                className={styles.input}
                placeholder="Filter by title..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className={styles.searchResults}>
                {results.length === 0 && (
                  <div className={styles.searchItem}>No Nodes match</div>
                )}
                {results.map((n) => (
                  <div
                    key={n.id}
                    className={`${styles.searchItem} ${target?.id === n.id ? styles.selected : ''}`}
                    onClick={() => setTarget(n)}
                  >
                    <TypeBadge type={n.type} />
                    <span>{shortTitle(n.fields.title)}</span>
                  </div>
                ))}
              </div>
            </div>

            {error != null && <ErrorMessage className={styles.error} error={error} />}
          </div>

          <div className={styles.footer}>
            <Dialog.Close asChild>
              <button className={styles.cancelBtn}>Cancel</button>
            </Dialog.Close>
            <button
              className={styles.submitBtn}
              disabled={!target || submitting}
              onClick={handleSubmit}
            >
              {submitting ? 'Linking...' : 'Link'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
