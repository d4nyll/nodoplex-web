import { useState } from 'react';
import { shortTitle, api, unwrap, userHeader, NODE_TYPE_LABELS } from '../api/client';
import { useAppContext } from '../components/Layout/AppContext';
import styles from '../components/ActivityFeed/ActivityFeed.module.css';
import { ErrorMessage } from '../components/common/ErrorMessage';

type NodeRead = '/products/{slug}/nodes/{id}' | '/products/{slug}/nodes/{id}/edges-from' | '/products/{slug}/nodes/{id}/edges-to';
type EdgeRead = '/products/{slug}/edges/{id}' | '/products/{slug}/edges/{id}/head' | '/products/{slug}/edges/{id}/tail';

const NODE_READS: [string, NodeRead][] = [
  ['GetNode', '/products/{slug}/nodes/{id}'],
  ['GetEdgesFrom', '/products/{slug}/nodes/{id}/edges-from'],
  ['GetEdgesTo', '/products/{slug}/nodes/{id}/edges-to'],
];
const EDGE_READS: [string, EdgeRead][] = [
  ['GetEdge', '/products/{slug}/edges/{id}'],
  ['GetHeadNode', '/products/{slug}/edges/{id}/head'],
  ['GetTailNode', '/products/{slug}/edges/{id}/tail'],
];

// Runs each read by ID of the API, and shows its output or its refusal
export function ReadsPage() {
  const { graph, slug } = useAppContext();
  const [id, setId] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState<unknown>(null);

  const read = async (name: string, path: NodeRead | EdgeRead) => {
    try {
      const output = await unwrap(
        api.GET(path, { params: { path: { slug, id: id.trim() }, header: userHeader(), query: { includeArchived } } }),
      );
      setResult(`${name}:\n${JSON.stringify(output, null, 2)}`);
      setError(null);
    } catch (err) {
      setResult(`${name}:`);
      setError(err);
    }
  };

  const titleOf = (nodeId: string) => shortTitle(graph.byId.get(nodeId)?.fields.title ?? nodeId);

  return (
    <div className={styles.wrapper}>
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionTitle}>Reads by ID</span>
        </div>
        <div className={styles.pollForm}>
          <span className={styles.pollLabel}>Node or Edge ID:</span>
          <input
            className={styles.pollInput}
            style={{ width: 320 }}
            list="read-ids"
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="Type or choose an ID"
          />
          {/* The Nodes and the Edges of the graph that the sidebar shows */}
          <datalist id="read-ids">
            {graph.nodes.map((n) => (
              <option key={n.id} value={n.id}>{NODE_TYPE_LABELS[n.type]}: {shortTitle(n.fields.title)}</option>
            ))}
            {graph.edges.map((e) => (
              <option key={e.id} value={e.id}>
                {e.kind} Edge: {titleOf(e.tailId)} → {titleOf(e.headId)}
              </option>
            ))}
          </datalist>
          <label className={styles.pollLabel}>
            <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />{' '}
            includeArchived
          </label>
        </div>
        <div className={styles.pollForm}>
          <span className={styles.pollLabel}>By Node ID:</span>
          {NODE_READS.map(([name, path]) => (
            <button key={name} className={styles.toggleBtn} disabled={!id} onClick={() => read(name, path)}>
              {name}
            </button>
          ))}
          <span className={styles.pollLabel}>By Edge ID:</span>
          {EDGE_READS.map(([name, path]) => (
            <button key={name} className={styles.toggleBtn} disabled={!id} onClick={() => read(name, path)}>
              {name}
            </button>
          ))}
        </div>
        {error != null && <ErrorMessage error={error} />}
        <pre className="mono" style={{ margin: 0, padding: 'var(--space-3) var(--space-4)', fontSize: 'var(--font-xs)', whiteSpace: 'pre-wrap' }}>
          {result || 'Choose an ID and a read.'}
        </pre>
      </div>
    </div>
  );
}
