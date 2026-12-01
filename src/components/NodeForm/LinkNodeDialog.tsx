import { useState, useEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import {
  api,
  NAMESPACE,
  NODE_TYPE_LABELS,
  getNodeTitle,
  type Node,
  type EdgeType,
} from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import styles from './LinkNodeDialog.module.css';

interface LinkNodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceNode: Node;
  onLinked: () => void;
}

export function LinkNodeDialog({ open, onOpenChange, sourceNode, onLinked }: LinkNodeDialogProps) {
  const [edgeType, setEdgeType] = useState<EdgeType>('BREAKS_DOWN_TO');
  const [direction, setDirection] = useState<'child' | 'parent'>('child');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Node[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<Node | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Search
  useEffect(() => {
    if (!search) return;
    const timer = setTimeout(async () => {
      const { data } = await api.GET('/namespaces/{namespace}/nodes', {
        params: { path: { namespace: NAMESPACE }, query: { search, limit: 10 } },
      });
      if (data) {
        setResults(data.nodes.filter((n) => n.id !== sourceNode.id));
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, sourceNode.id]);

  const handleSubmit = async () => {
    if (!selectedTarget) return;
    setSubmitting(true);
    setError('');

    try {
      const sourceId = direction === 'child' ? sourceNode.id : selectedTarget.id;
      const targetId = direction === 'child' ? selectedTarget.id : sourceNode.id;

      const { error: apiError } = await api.POST('/namespaces/{namespace}/edges', {
        params: { path: { namespace: NAMESPACE } },
        body: { sourceId, targetId, type: edgeType },
      });
      if (apiError) throw new Error(apiError.message);

      onOpenChange(false);
      onLinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create edge');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenChange = (o: boolean) => {
    if (!o) {
      setSearch('');
      setResults([]);
      setSelectedTarget(null);
      setError('');
    }
    onOpenChange(o);
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog}>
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
              <span className={styles.label}>From</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <TypeBadge type={sourceNode.type} />
                <span style={{ fontSize: 'var(--font-sm)' }}>{getNodeTitle(sourceNode)}</span>
              </div>
            </div>

            <div className={styles.formGroup}>
              <span className={styles.label}>Direction</span>
              <select
                className={styles.select}
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'child' | 'parent')}
              >
                <option value="child">Add as child (this node → target)</option>
                <option value="parent">Add as parent (target → this node)</option>
              </select>
            </div>

            <div className={styles.formGroup}>
              <span className={styles.label}>Edge Type</span>
              <select
                className={styles.select}
                value={edgeType}
                onChange={(e) => setEdgeType(e.target.value as EdgeType)}
              >
                <option value="BREAKS_DOWN_TO">BREAKS_DOWN_TO</option>
                <option value="IMPLEMENTED_BY">IMPLEMENTED_BY</option>
              </select>
            </div>

            <div className={styles.formGroup}>
              <span className={styles.label}>Target Node</span>
              <input
                className={styles.input}
                placeholder="Search for a node..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSelectedTarget(null);
                  if (!e.target.value) setResults([]);
                }}
              />
              {results.length > 0 && (
                <div className={styles.searchResults}>
                  {results.map((n) => (
                    <div
                      key={n.id}
                      className={`${styles.searchItem} ${selectedTarget?.id === n.id ? styles.selected : ''}`}
                      onClick={() => {
                        setSelectedTarget(n);
                        setSearch(getNodeTitle(n));
                        setResults([]);
                      }}
                    >
                      <TypeBadge type={n.type} />
                      <span>{getNodeTitle(n)}</span>
                    </div>
                  ))}
                </div>
              )}
              {selectedTarget && (
                <div style={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)', marginTop: 'var(--space-1)' }}>
                  Selected: {NODE_TYPE_LABELS[selectedTarget.type]} — {selectedTarget.id.slice(0, 8)}...
                </div>
              )}
            </div>

            {error && <div className={styles.error}>{error}</div>}
          </div>

          <div className={styles.footer}>
            <Dialog.Close asChild>
              <button className={styles.cancelBtn}>Cancel</button>
            </Dialog.Close>
            <button
              className={styles.submitBtn}
              disabled={!selectedTarget || submitting}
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
