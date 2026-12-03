import { useState, useEffect, useCallback, useEffectEvent, useMemo } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  BackgroundVariant,
  useNodesState,
  useEdgesState,
  type Node as RFNode,
  type Edge as RFEdge,
  type NodeMouseHandler,
  type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  api,
  NAMESPACE,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  EDGE_TYPE_FOR_CHILD,
  getNodeTitle,
  type Node,
  type NodeType,
  type TreeNode,
} from '../../api/client';
import { CustomNode, type CustomNodeData } from './CustomNode';
import { getLayoutedElements } from './layout';
import styles from './GraphView.module.css';

const NODE_LIMIT = 200;

type ScopeMode = 'all' | 'subtree' | 'neighborhood';

const nodeTypes = { custom: CustomNode };

interface GraphViewProps {
  onSelectNode: (node: Node) => void;
  selectedNodeId: string | null;
  refreshKey: number;
}

// Flatten a TreeNode into a flat array of nodes and edges
function flattenTree(
  tree: TreeNode,
  nodes: Node[],
  edges: { source: string; target: string }[],
) {
  nodes.push(tree.node);
  for (const child of tree.children) {
    edges.push({ source: tree.node.id, target: child.node.id });
    flattenTree(child, nodes, edges);
  }
}

interface GraphData {
  nodes: Node[];
  edges: { source: string; target: string }[];
  truncated: boolean;
}

// Trim a graph to NODE_LIMIT nodes, dropping edges to removed nodes
function limitGraph(nodes: Node[], edges: { source: string; target: string }[]): GraphData {
  if (nodes.length <= NODE_LIMIT) return { nodes, edges, truncated: false };
  const nodeIds = new Set(nodes.slice(0, NODE_LIMIT).map((n) => n.id));
  return {
    nodes: nodes.slice(0, NODE_LIMIT),
    edges: edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)),
    truncated: true,
  };
}

async function loadAllNodes(): Promise<GraphData | null> {
  const { data } = await api.GET('/namespaces/{namespace}/nodes', {
    params: { path: { namespace: NAMESPACE }, query: { limit: NODE_LIMIT } },
  });
  if (!data) return null;

  const allNodes = data.nodes;

  // We need edges. Fetch children for each node to build edge list.
  const edgeList: { source: string; target: string }[] = [];
  // Batch: fetch children for each node
  await Promise.all(
    allNodes.map(async (node) => {
      const { data: childData } = await api.GET('/namespaces/{namespace}/nodes/{id}/children', {
        params: { path: { namespace: NAMESPACE, id: node.id } },
      });
      if (childData) {
        for (const child of childData.nodes) {
          edgeList.push({ source: node.id, target: child.id });
        }
      }
    }),
  );

  return { nodes: allNodes, edges: edgeList, truncated: data.total > NODE_LIMIT };
}

async function loadSubtree(nodeId: string): Promise<GraphData | null> {
  const { data } = await api.GET('/namespaces/{namespace}/nodes/{id}/subtree', {
    params: { path: { namespace: NAMESPACE, id: nodeId } },
  });
  if (!data) return null;

  const nodes: Node[] = [];
  const edges: { source: string; target: string }[] = [];
  flattenTree(data, nodes, edges);
  return limitGraph(nodes, edges);
}

async function loadNeighborhood(nodeId: string): Promise<GraphData> {
  // Fetch lineage (ancestors) and subtree (descendants)
  const [lineageRes, subtreeRes] = await Promise.all([
    api.GET('/namespaces/{namespace}/nodes/{id}/lineage', { params: { path: { namespace: NAMESPACE, id: nodeId } } }),
    api.GET('/namespaces/{namespace}/nodes/{id}/subtree', { params: { path: { namespace: NAMESPACE, id: nodeId } } }),
  ]);

  const nodes: Node[] = [];
  const edges: { source: string; target: string }[] = [];
  const seen = new Set<string>();

  // Add lineage nodes
  if (lineageRes.data) {
    const lineageNodes = lineageRes.data.nodes;
    for (const n of lineageNodes) {
      if (!seen.has(n.id)) {
        nodes.push(n);
        seen.add(n.id);
      }
    }
    // Edges between consecutive lineage nodes
    for (let i = 0; i < lineageNodes.length - 1; i++) {
      edges.push({ source: lineageNodes[i].id, target: lineageNodes[i + 1].id });
    }
  }

  // Add subtree nodes
  if (subtreeRes.data) {
    const subtreeNodes: Node[] = [];
    const subtreeEdges: { source: string; target: string }[] = [];
    flattenTree(subtreeRes.data, subtreeNodes, subtreeEdges);
    for (const n of subtreeNodes) {
      if (!seen.has(n.id)) {
        nodes.push(n);
        seen.add(n.id);
      }
    }
    for (const e of subtreeEdges) {
      if (seen.has(e.source) && seen.has(e.target)) {
        edges.push(e);
      }
    }
  }

  return limitGraph(nodes, edges);
}

export function GraphView({ onSelectNode, selectedNodeId, refreshKey }: GraphViewProps) {
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<RFNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<RFEdge>([]);
  const [loading, setLoading] = useState(true);

  // Scoping
  const [scopeMode, setScopeMode] = useState<ScopeMode>('all');
  const [focalNodeId, setFocalNodeId] = useState('');
  const [focalSearch, setFocalSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Node[]>([]);
  const [typeFilter, setTypeFilter] = useState<Record<NodeType, boolean>>(() =>
    Object.fromEntries(NODE_TYPES.map((t) => [t, true])) as Record<NodeType, boolean>,
  );
  const [truncated, setTruncated] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  // The last loaded graph, so a filter change redraws without a request
  const [graphData, setGraphData] = useState<GraphData | null>(null);

  // Search for focal node
  useEffect(() => {
    if (!focalSearch) return;
    const timer = setTimeout(async () => {
      const { data } = await api.GET('/namespaces/{namespace}/nodes', {
        params: { path: { namespace: NAMESPACE }, query: { search: focalSearch, limit: 10 } },
      });
      if (data) setSearchResults(data.nodes);
    }, 300);
    return () => clearTimeout(timer);
  }, [focalSearch]);

  const buildGraph = useCallback(
    (nodes: Node[], edges: { source: string; target: string }[]) => {
      // Apply type filter
      const visibleTypes = new Set(NODE_TYPES.filter((t) => typeFilter[t]));
      const filtered = nodes.filter((n) => visibleTypes.has(n.type));
      const filteredIds = new Set(filtered.map((n) => n.id));

      const rfN: RFNode[] = filtered.map((node) => ({
        id: node.id,
        type: 'custom',
        position: { x: 0, y: 0 },
        data: { node } as CustomNodeData,
      }));

      const rfE: RFEdge[] = edges
        .filter((e) => filteredIds.has(e.source) && filteredIds.has(e.target))
        .map((e, i) => ({
          id: `e-${i}`,
          source: e.source,
          target: e.target,
          animated: false,
          style: { stroke: 'var(--border-default)', strokeWidth: 1.5 },
        }));

      const { nodes: layouted, edges: layoutedEdges } = getLayoutedElements(rfN, rfE);
      setRfNodes(layouted);
      setRfEdges(layoutedEdges);
    },
    [typeFilter, setRfNodes, setRfEdges],
  );

  const showGraph = useEffectEvent((graph: GraphData) => {
    if (graph.truncated) setTruncated(true);
    setGraphData(graph);
  });

  // Lay out the loaded graph again when it or the type filter changes
  useEffect(() => {
    if (graphData) buildGraph(graphData.nodes, graphData.edges);
  }, [graphData, buildGraph]);

  // Highlight the selected node without a new layout, so dragged positions stay
  const displayedNodes = useMemo(
    () =>
      rfNodes.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...n.data, selected: true } } : n,
      ),
    [rfNodes, selectedNodeId],
  );

  // Show loading whenever a fetch starts; the fetch effect clears it
  const fetchKey = JSON.stringify([scopeMode, focalNodeId, refreshKey, reloadCount]);
  const [prevFetchKey, setPrevFetchKey] = useState(fetchKey);
  if (fetchKey !== prevFetchKey) {
    setPrevFetchKey(fetchKey);
    if (scopeMode === 'all' || focalNodeId) {
      setLoading(true);
      setTruncated(false);
    }
  }

  // Fetch data on scope/focal change
  useEffect(() => {
    let load: Promise<GraphData | null> | undefined;
    if (scopeMode === 'all') {
      load = loadAllNodes();
    } else if (scopeMode === 'subtree' && focalNodeId) {
      load = loadSubtree(focalNodeId);
    } else if (scopeMode === 'neighborhood' && focalNodeId) {
      load = loadNeighborhood(focalNodeId);
    }
    load
      ?.then((graph) => {
        if (graph) showGraph(graph);
      })
      .finally(() => setLoading(false));
  }, [scopeMode, focalNodeId, refreshKey, reloadCount]);

  const handleNodeClick: NodeMouseHandler = useCallback(
    (_event, rfNode) => {
      const nodeData = rfNode.data as CustomNodeData;
      onSelectNode(nodeData.node);
    },
    [onSelectNode],
  );

  const handleConnect = useCallback(
    async (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      // Find the source node to determine edge type
      const sourceRfNode = rfNodes.find((n) => n.id === connection.source);
      if (!sourceRfNode) return;
      const sourceNode = (sourceRfNode.data as CustomNodeData).node;
      const edgeType = EDGE_TYPE_FOR_CHILD[sourceNode.type];

      try {
        await api.POST('/namespaces/{namespace}/edges', {
          params: { path: { namespace: NAMESPACE } },
          body: {
            sourceId: connection.source,
            targetId: connection.target,
            type: edgeType,
          },
        });
        // Refresh the graph
        setReloadCount((c) => c + 1);
      } catch {
        // Edge creation failed - type constraint violation, etc.
      }
    },
    [rfNodes],
  );

  const toggleTypeFilter = (type: NodeType) => {
    setTypeFilter((prev) => ({ ...prev, [type]: !prev[type] }));
  };

  // Memoize minimap node color
  const minimapNodeColor = useCallback((node: RFNode) => {
    const n = (node.data as CustomNodeData).node;
    const colors: Record<NodeType, string> = {
      vision: '#7C3AED',
      goal: '#2563EB',
      feature: '#0D9488',
      requirement: '#D97706',
      task: '#16A34A',
      output: '#6B7280',
    };
    return colors[n.type] ?? '#6B7280';
  }, []);

  const selectFocalNode = (node: Node) => {
    setFocalNodeId(node.id);
    setFocalSearch(getNodeTitle(node));
    setSearchResults([]);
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
                setSearchResults([]);
              }
            }}
          >
            <option value="all">All Nodes</option>
            <option value="subtree">Subtree</option>
            <option value="neighborhood">Neighborhood</option>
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
                if (!e.target.value) {
                  setFocalNodeId('');
                  setSearchResults([]);
                }
              }}
            />
            {searchResults.length > 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 60,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-md)',
                  boxShadow: 'var(--shadow-md)',
                  zIndex: 20,
                  maxHeight: 200,
                  overflowY: 'auto',
                  minWidth: 200,
                }}
              >
                {searchResults.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => selectFocalNode(n)}
                    style={{
                      padding: 'var(--space-2) var(--space-3)',
                      fontSize: 'var(--font-sm)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-2)',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-secondary)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = '')}
                  >
                    <span style={{
                      fontSize: 'var(--font-xs)',
                      fontWeight: 600,
                      color: `var(--color-${n.type})`,
                    }}>
                      {NODE_TYPE_LABELS[n.type]}
                    </span>
                    {getNodeTitle(n)}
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
              onClick={() => toggleTypeFilter(t)}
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

        {truncated && (
          <span className={styles.truncationMsg}>
            Showing {rfNodes.length} of {NODE_LIMIT}+ nodes (capped)
          </span>
        )}
      </div>

      <div className={styles.graphContainer}>
        {loading && rfNodes.length === 0 ? (
          <div className={styles.emptyState}>Loading graph...</div>
        ) : rfNodes.length === 0 ? (
          <div className={styles.emptyState}>
            {scopeMode !== 'all' && !focalNodeId
              ? 'Select a focal node to view the graph'
              : 'No nodes to display. Create some nodes to get started.'}
          </div>
        ) : (
          <ReactFlow
            nodes={displayedNodes}
            edges={rfEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={handleNodeClick}
            onConnect={handleConnect}
            nodeTypes={nodeTypes}
            fitView
            proOptions={{ hideAttribution: true }}
            minZoom={0.1}
            maxZoom={2}
          >
            <Controls />
            <MiniMap nodeColor={minimapNodeColor} pannable zoomable />
            <Background variant={BackgroundVariant.Dots} gap={16} size={1} />
          </ReactFlow>
        )}
      </div>
    </div>
  );
}
