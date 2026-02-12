import { useState, useEffect, useCallback, useMemo } from 'react';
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

export function GraphView({ onSelectNode, selectedNodeId, refreshKey }: GraphViewProps) {
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<RFNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<RFEdge>([]);
  const [loading, setLoading] = useState(false);

  // Scoping
  const [scopeMode, setScopeMode] = useState<ScopeMode>('all');
  const [focalNodeId, setFocalNodeId] = useState('');
  const [focalSearch, setFocalSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Node[]>([]);
  const [typeFilter, setTypeFilter] = useState<Record<NodeType, boolean>>(() =>
    Object.fromEntries(NODE_TYPES.map((t) => [t, true])) as Record<NodeType, boolean>,
  );
  const [truncated, setTruncated] = useState(false);

  // Search for focal node
  useEffect(() => {
    if (!focalSearch) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const { data } = await api.GET('/nodes', {
        params: { query: { search: focalSearch, limit: 10 } },
      });
      if (data) setSearchResults(data.nodes);
    }, 300);
    return () => clearTimeout(timer);
  }, [focalSearch]);

  const fetchAllNodes = useCallback(async () => {
    setLoading(true);
    setTruncated(false);
    try {
      const { data } = await api.GET('/nodes', {
        params: { query: { limit: NODE_LIMIT } },
      });
      if (!data) return;

      const allNodes = data.nodes;
      if (data.total > NODE_LIMIT) setTruncated(true);

      // We need edges. Fetch children for each node to build edge list.
      const edgeList: { source: string; target: string }[] = [];
      // Batch: fetch children for each node
      await Promise.all(
        allNodes.map(async (node) => {
          const { data: childData } = await api.GET('/nodes/{id}/children', {
            params: { path: { id: node.id } },
          });
          if (childData) {
            for (const child of childData.nodes) {
              edgeList.push({ source: node.id, target: child.id });
            }
          }
        }),
      );

      buildGraph(allNodes, edgeList);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSubtree = useCallback(async (nodeId: string) => {
    setLoading(true);
    setTruncated(false);
    try {
      const { data } = await api.GET('/nodes/{id}/subtree', {
        params: { path: { id: nodeId } },
      });
      if (!data) return;

      const nodes: Node[] = [];
      const edges: { source: string; target: string }[] = [];
      flattenTree(data, nodes, edges);
      if (nodes.length > NODE_LIMIT) {
        setTruncated(true);
        // trim to limit
        const nodeIds = new Set(nodes.slice(0, NODE_LIMIT).map((n) => n.id));
        buildGraph(
          nodes.slice(0, NODE_LIMIT),
          edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)),
        );
      } else {
        buildGraph(nodes, edges);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchNeighborhood = useCallback(async (nodeId: string) => {
    setLoading(true);
    setTruncated(false);
    try {
      // Fetch lineage (ancestors) and subtree (descendants)
      const [lineageRes, subtreeRes] = await Promise.all([
        api.GET('/nodes/{id}/lineage', { params: { path: { id: nodeId } } }),
        api.GET('/nodes/{id}/subtree', { params: { path: { id: nodeId } } }),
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

      if (nodes.length > NODE_LIMIT) {
        setTruncated(true);
        const nodeIds = new Set(nodes.slice(0, NODE_LIMIT).map((n) => n.id));
        buildGraph(
          nodes.slice(0, NODE_LIMIT),
          edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)),
        );
      } else {
        buildGraph(nodes, edges);
      }
    } finally {
      setLoading(false);
    }
  }, []);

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
        data: { node, selected: node.id === selectedNodeId } as CustomNodeData,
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
    [typeFilter, selectedNodeId, setRfNodes, setRfEdges],
  );

  // Fetch data on scope/focal change
  useEffect(() => {
    if (scopeMode === 'all') {
      fetchAllNodes();
    } else if (scopeMode === 'subtree' && focalNodeId) {
      fetchSubtree(focalNodeId);
    } else if (scopeMode === 'neighborhood' && focalNodeId) {
      fetchNeighborhood(focalNodeId);
    }
  }, [scopeMode, focalNodeId, refreshKey, fetchAllNodes, fetchSubtree, fetchNeighborhood]);

  // Rebuild graph when type filter changes (re-layout from current data)
  // This is handled by buildGraph being in the dependency chain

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
        await api.POST('/edges', {
          body: {
            sourceId: connection.source,
            targetId: connection.target,
            type: edgeType,
          },
        });
        // Refresh the graph
        if (scopeMode === 'all') fetchAllNodes();
        else if (scopeMode === 'subtree' && focalNodeId) fetchSubtree(focalNodeId);
        else if (scopeMode === 'neighborhood' && focalNodeId) fetchNeighborhood(focalNodeId);
      } catch {
        // Edge creation failed - type constraint violation, etc.
      }
    },
    [rfNodes, scopeMode, focalNodeId, fetchAllNodes, fetchSubtree, fetchNeighborhood],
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
      gitref: '#6B7280',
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
                if (!e.target.value) setFocalNodeId('');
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
            nodes={rfNodes}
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
