import { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { LayoutGrid, Trash2, X } from 'lucide-react';
import {
  shortTitle,
  api,
  listAllNodes,
  unwrap,
  userHeader,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  type Node,
  type NodeType,
} from '../../api/client';
import { useAppContext } from '../Layout/AppContext';
import { Graph2D } from './Graph2D';
import type { GraphCanvasHandle, GraphCanvasProps } from './canvas';
import styles from './GraphView.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

// three.js is large, so the 3D graph loads only when a user opens it
const Graph3D = lazy(() => import('./Graph3D').then((m) => ({ default: m.Graph3D })));

type ScopeMode = 'all' | 'subtree' | 'neighborhood';

const LEGEND = {
  2: 'Solid line: Parent above Child. Red dashed arrow: Dependent to Prerequisite. Drag from the bottom of a Node to the top of another for a Hierarchical Edge, or to empty space to create a Child. Drag from the red dot on the right of a Node to the red dot on the left of another to make the first depend on the second. Click a line to select its Edge.',
  3: 'Gray line: Parent above Child. Red arrow: Dependent to Prerequisite. Click a line to select its Edge. To create an Edge or a Child, click a Node and use its panel.',
};

interface GraphViewProps {
  dimensions: 2 | 3;
  onSelectNode: (nodeId: string) => void;
  selectedNodeId: string | null;
}

// The 2D and the 3D graph share this toolbar, scope, filters and Edge bar.
// Give both views each new behavior, so that they stay the same.
export function GraphView({ dimensions, onSelectNode, selectedNodeId }: GraphViewProps) {
  const { graph, graphLoading, graphError, slug, includeArchived, refresh } = useAppContext();
  const [error, setError] = useState<unknown>(null);
  const canvasRef = useRef<GraphCanvasHandle>(null);

  // Scoping
  const [scopeMode, setScopeMode] = useState<ScopeMode>('all');
  const [focalNodeId, setFocalNodeId] = useState('');
  const [focalSearch, setFocalSearch] = useState('');
  const [showResults, setShowResults] = useState(false);
  // The ids that the scope keeps, and the scope that they are for
  const [scope, setScope] = useState<{ key: string; ids: Set<string> } | null>(null);
  const [typeFilter, setTypeFilter] = useState<Record<NodeType, boolean>>(() =>
    Object.fromEntries(NODE_TYPES.map((t) => [t, true])) as Record<NodeType, boolean>,
  );

  const scopeKey = `${scopeMode}:${focalNodeId}`;

  // Read the scope with the ListNodes filters descendantsOf and ancestorsOf.
  // Read it again after each read of the graph, since a write can change it.
  useEffect(() => {
    if (scopeMode === 'all' || !focalNodeId) return;
    let current = true;
    const archived = includeArchived ? [false, true] : undefined;
    Promise.all([
      listAllNodes(slug, { descendantsOf: [focalNodeId], archived }),
      scopeMode === 'neighborhood' ? listAllNodes(slug, { ancestorsOf: [focalNodeId], archived }) : [],
    ]).then(
      ([descendants, ancestors]) => {
        if (!current) return;
        const ids = new Set([focalNodeId, ...descendants.map((n) => n.id), ...ancestors.map((n) => n.id)]);
        setScope({ key: `${scopeMode}:${focalNodeId}`, ids });
      },
      (err) => current && setError(err),
    );
    return () => {
      current = false;
    };
  }, [scopeMode, focalNodeId, slug, includeArchived, graph]);

  const visible = useMemo(() => {
    const scopeIds = scopeMode === 'all' ? null : scope?.key === scopeKey ? scope.ids : new Set<string>();
    const nodes = graph.nodes.filter((n) => typeFilter[n.type] && (!scopeIds || scopeIds.has(n.id)));
    const ids = new Set(nodes.map((n) => n.id));
    const edges = graph.edges.filter((e) => ids.has(e.tailId) && ids.has(e.headId));
    return { nodes, edges };
  }, [graph, typeFilter, scopeMode, scope, scopeKey]);

  // The Edge that the user clicked. A bar above the graph shows it, and can delete it.
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const selectedEdge = graph.edges.find((e) => e.id === selectedEdgeId);

  // An Edge write sends the version of the Tail Node
  const deleteSelectedEdge = async () => {
    if (!selectedEdge) return;
    setError(null);
    try {
      await unwrap(
        api.DELETE('/products/{slug}/edges/{id}', {
          params: {
            path: { slug, id: selectedEdge.id },
            header: userHeader(),
            query: { version: graph.byId.get(selectedEdge.tailId)?.version ?? 0 },
          },
        }),
      );
      setSelectedEdgeId(null);
    } catch (err) {
      setError(err);
    }
    refresh();
  };

  const searchResults = showResults && focalSearch
    ? graph.nodes
        .filter((n) => n.fields.title.toLowerCase().includes(focalSearch.toLowerCase()))
        .slice(0, 10)
    : [];

  const selectFocalNode = (node: Node) => {
    setFocalNodeId(node.id);
    setFocalSearch(node.fields.title);
    setShowResults(false);
  };

  const canvasProps: GraphCanvasProps = {
    ref: canvasRef,
    nodes: visible.nodes,
    edges: visible.edges,
    selectedNodeId,
    selectedEdgeId,
    onSelectNode,
    onSelectEdge: setSelectedEdgeId,
    onError: setError,
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarGroup}>
          <span className={styles.toolbarLabel}>Scope:</span>
          <select
            className={styles.toolbarSelect}
            value={scopeMode}
            onChange={(e) => {
              setScopeMode(e.target.value as ScopeMode);
              if (e.target.value === 'all') {
                setFocalNodeId('');
                setFocalSearch('');
              }
            }}
          >
            <option value="all">All Nodes</option>
            <option value="subtree">Descendants</option>
            <option value="neighborhood">Ancestors and descendants</option>
          </select>
        </div>

        {scopeMode !== 'all' && (
          <div className={styles.toolbarGroup} style={{ position: 'relative' }}>
            <span className={styles.toolbarLabel}>Focus:</span>
            <input
              className={styles.nodePickerInput}
              placeholder="Search for a node..."
              value={focalSearch}
              onChange={(e) => {
                setFocalSearch(e.target.value);
                setShowResults(true);
                if (!e.target.value) setFocalNodeId('');
              }}
            />
            {searchResults.length > 0 && (
              <div className={styles.searchResults}>
                {searchResults.map((n) => (
                  <div key={n.id} className={styles.searchItem} onClick={() => selectFocalNode(n)}>
                    <span style={{ fontSize: 'var(--font-xs)', fontWeight: 600, color: `var(--color-${n.type})` }}>
                      {NODE_TYPE_LABELS[n.type]}
                    </span>
                    {shortTitle(n.fields.title)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className={styles.typeFilters}>
          {NODE_TYPES.map((t) => (
            <button
              key={t}
              className={`${styles.typeChip} ${typeFilter[t] ? styles.active : ''}`}
              onClick={() => setTypeFilter((prev) => ({ ...prev, [t]: !prev[t] }))}
              style={{
                background: typeFilter[t] ? `var(--color-${t}-bg)` : 'transparent',
                color: `var(--color-${t})`,
                borderColor: typeFilter[t] ? `var(--color-${t})` : 'var(--border-default)',
              }}
            >
              {NODE_TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        <button
          className={styles.rearrangeBtn}
          onClick={() => canvasRef.current?.rearrange()}
          title="Lay out the whole graph again"
        >
          <LayoutGrid size={14} /> Rearrange
        </button>

        <span className={styles.legend}>{LEGEND[dimensions]}</span>
      </div>

      {(error ?? graphError) != null && <ErrorMessage className={styles.error} error={error ?? graphError} />}

      {selectedEdge && (
        <div className={styles.edgeBar}>
          <span className={styles.edgeText}>
            {selectedEdge.kind === 'hierarchical'
              ? `Hierarchical Edge: "${shortTitle(graph.byId.get(selectedEdge.tailId)?.fields.title ?? '')}" is a Child of "${shortTitle(graph.byId.get(selectedEdge.headId)?.fields.title ?? '')}", priority ${selectedEdge.priority}`
              : `Dependency Edge: "${shortTitle(graph.byId.get(selectedEdge.tailId)?.fields.title ?? '')}" depends on "${shortTitle(graph.byId.get(selectedEdge.headId)?.fields.title ?? '')}"`}
          </span>
          <button className={styles.edgeDeleteBtn} onClick={deleteSelectedEdge}>
            <Trash2 size={14} /> Delete Edge
          </button>
          <button className={styles.edgeCloseBtn} onClick={() => setSelectedEdgeId(null)} title="Close">
            <X size={14} />
          </button>
        </div>
      )}

      <div className={styles.graphContainer}>
        {graphLoading && graph.nodes.length === 0 ? (
          <div className={styles.emptyState}>Loading graph...</div>
        ) : visible.nodes.length === 0 ? (
          <div className={styles.emptyState}>
            {scopeMode !== 'all' && !focalNodeId
              ? 'Select a focal node to view the graph'
              : 'No nodes to display.'}
          </div>
        ) : dimensions === 2 ? (
          <Graph2D {...canvasProps} />
        ) : (
          <Suspense fallback={<div className={styles.emptyState}>Loading graph...</div>}>
            <Graph3D {...canvasProps} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
