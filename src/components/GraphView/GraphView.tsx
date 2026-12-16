import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  BackgroundVariant,
  MarkerType,
  useNodesState,
  useEdgesState,
  type NodeChangeset,
  type Node as RFNode,
  type Edge as RFEdge,
  type NodeMouseHandler,
  type Connection,
  type OnConnectEnd,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { LayoutGrid, Trash2, X } from 'lucide-react';
import {
  shortTitle,
  api,
  listAllNodes,
  unwrap,
  userHeader,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  PARENT_TYPE,
  CHILD_TYPE,
  type Edge,
  type Node,
  type NodeType,
} from '../../api/client';
import { useAppContext } from '../Layout/AppContext';
import { CustomNode, type CustomNodeData } from './CustomNode';
import { getLayoutedElements, placeNewNodes, HANDLE } from './layout';
import styles from './GraphView.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

type ScopeMode = 'all' | 'subtree' | 'neighborhood';

const nodeTypes = { custom: CustomNode };

const TYPE_COLORS: Record<NodeType, string> = {
  product: '#DB2777',
  vision: '#7C3AED',
  goal: '#2563EB',
  feature: '#0D9488',
  requirement: '#D97706',
  task: '#16A34A',
  subtask: '#65A30D',
};

const DEPENDENCY_COLOR = '#DC2626';

interface GraphViewProps {
  onSelectNode: (nodeId: string) => void;
  selectedNodeId: string | null;
}

export function GraphView({ onSelectNode, selectedNodeId }: GraphViewProps) {
  const { graph, graphLoading, graphError, slug, includeArchived, refresh, openCreateDialog } = useAppContext();
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<RFNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<RFEdge>([]);
  const [error, setError] = useState<unknown>(null);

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

  // True after a layout of the whole graph, until React Flow has measured the Nodes
  const layoutPending = useRef(false);

  const buildGraph = useCallback(
    (nodes: Node[], edges: Edge[]) => {
      const rfN: RFNode[] = nodes.map((node) => ({
        id: node.id,
        type: 'custom',
        position: { x: 0, y: 0 },
        data: {
          node,
          derived: !graph.leaves.has(node.id),
          blocked: graph.blocked.has(node.id),
        } satisfies CustomNodeData,
      }));

      // A Parent sits above its Children. Only Hierarchical Edges shape the layout.
      const hierarchical: RFEdge[] = edges
        .filter((e) => e.kind === 'hierarchical')
        .map((e) => ({
          id: e.id,
          source: e.headId,
          target: e.tailId,
          sourceHandle: HANDLE.children,
          targetHandle: HANDLE.parents,
          style: { stroke: 'var(--border-default)', strokeWidth: 1.5 },
        }));
      // A Dependency Edge points from the Dependent to the Prerequisite
      const dependency: RFEdge[] = edges
        .filter((e) => e.kind === 'dependency')
        .map((e) => ({
          id: e.id,
          source: e.tailId,
          target: e.headId,
          sourceHandle: HANDLE.prerequisites,
          targetHandle: HANDLE.dependents,
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed, color: DEPENDENCY_COLOR },
          style: { stroke: DEPENDENCY_COLOR, strokeWidth: 1.5, strokeDasharray: '6 4' },
        }));

      setRfNodes((prevNodes) => {
        const prev = new Map(prevNodes.map((n) => [n.id, n]));
        // Lay out the whole graph only when none of its Nodes is on screen yet
        // (e.g. the first load, or another Product). Otherwise keep every Node
        // where it is, and place only the new ones.
        if (rfN.some((n) => prev.has(n.id))) return placeNewNodes(rfN, prev, hierarchical);
        layoutPending.current = true; // the same value each time React runs this function
        return getLayoutedElements(rfN, hierarchical).nodes;
      });
      setRfEdges([...hierarchical, ...dependency]);
    },
    [graph, setRfNodes, setRfEdges],
  );

  // Read the graph again when the Nodes or the filters change
  useEffect(() => {
    buildGraph(visible.nodes, visible.edges);
  }, [visible, buildGraph]);

  // A long title makes a Node taller than the layout assumes. After a layout
  // of the whole graph, when React Flow has measured the Nodes, lay it out
  // again with the measured sizes.
  const handleNodesChange = useCallback(
    (changes: NodeChangeset<RFNode>) => {
      const measured = changes.getByType('dimensions').some((c) => c.dimensions);
      if (!measured || !layoutPending.current) return onNodesChange(changes);
      layoutPending.current = false;
      const hierarchical = rfEdges.filter((e) => !e.animated);
      setRfNodes((nodes) => getLayoutedElements(changes.applyTo(nodes), hierarchical).nodes);
    },
    [onNodesChange, rfEdges, setRfNodes],
  );

  // Lays out the whole graph again, with the measured size of each Node
  const rearrange = () =>
    setRfNodes((nodes) => getLayoutedElements(nodes, rfEdges.filter((e) => !e.animated)).nodes);

  // Highlight the selected node without a new layout, so dragged positions stay
  const displayedNodes = useMemo(
    () =>
      rfNodes.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...n.data, selected: true } } : n,
      ),
    [rfNodes, selectedNodeId],
  );

  // The Edge that the user clicked. A bar above the graph shows it, and can delete it.
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const selectedEdge = graph.edges.find((e) => e.id === selectedEdgeId);
  const displayedEdges = useMemo(
    () =>
      rfEdges.map((e) =>
        e.id === selectedEdgeId ? { ...e, style: { ...e.style, strokeWidth: 4 } } : e,
      ),
    [rfEdges, selectedEdgeId],
  );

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

  const handleNodeClick: NodeMouseHandler = useCallback(
    (_event, rfNode) => onSelectNode(rfNode.id),
    [onSelectNode],
  );

  // A line from the bottom of a Node to the top of another creates a
  // Hierarchical Edge. An arrow from the right of a Node to the left of another
  // creates a Dependency Edge from the first Node (the Dependent) to the second
  // (the Prerequisite).
  const handleConnect = useCallback(
    async (connection: Connection) => {
      const source = graph.byId.get(connection.source);
      const target = graph.byId.get(connection.target);
      if (!source || !target) return;
      const hierarchical = connection.sourceHandle === HANDLE.children;
      // The Parent is normally the Node at the bottom handle. If the Types say
      // that the line goes from the Child to the Parent instead, follow the Types.
      const sourceIsChild = hierarchical && PARENT_TYPE[source.type] === target.type;
      const tail = hierarchical && !sourceIsChild ? target : source;
      const head = hierarchical && !sourceIsChild ? source : target;
      setError(null);
      try {
        await unwrap(
          api.POST('/products/{slug}/edges', {
            params: { path: { slug }, header: userHeader() },
            body: {
              kind: hierarchical ? 'hierarchical' : 'dependency',
              tailId: tail.id,
              headId: head.id,
              version: tail.version,
            },
          }),
        );
      } catch (err) {
        setError(err);
      }
      refresh();
    },
    [graph, slug, refresh],
  );

  // A line dropped on empty space opens the form that creates a Child of the
  // Node that the line starts from. A SubTask has no Child Type, so nothing opens.
  const handleConnectEnd: OnConnectEnd = useCallback(
    (event, connectionState) => {
      // Only a line from the bottom of a Node creates a Child
      if (connectionState.toNode || !connectionState.fromNode || connectionState.fromHandle?.id !== HANDLE.children) return;
      const { clientX, clientY } = 'changedTouches' in event ? event.changedTouches[0] : event;
      if (document.elementFromPoint(clientX, clientY)?.closest('.react-flow__node')) return;
      const parent = graph.byId.get(connectionState.fromNode.id);
      if (parent && CHILD_TYPE[parent.type]) openCreateDialog(parent);
    },
    [graph, openCreateDialog],
  );

  const minimapNodeColor = useCallback(
    (node: RFNode) => TYPE_COLORS[(node.data as CustomNodeData).node.type],
    [],
  );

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

        <button className={styles.rearrangeBtn} onClick={rearrange} title="Lay out the whole graph again">
          <LayoutGrid size={14} /> Rearrange
        </button>

        <span className={styles.legend}>
          Solid line: Parent above Child. Red dashed arrow: Dependent to Prerequisite. Drag from the bottom of
          a Node to the top of another for a Hierarchical Edge, or to empty space to create a Child. Drag from
          the red dot on the right of a Node to the red dot on the left of another to make the first depend on
          the second. Click a line to select its Edge.
        </span>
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
        ) : rfNodes.length === 0 ? (
          <div className={styles.emptyState}>
            {scopeMode !== 'all' && !focalNodeId
              ? 'Select a focal node to view the graph'
              : 'No nodes to display.'}
          </div>
        ) : (
          <ReactFlow
            nodes={displayedNodes}
            edges={displayedEdges}
            onNodesChange={handleNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={handleNodeClick}
            onConnect={handleConnect}
            // A line joins the top and bottom handles, or the left and right handles, never one of each
            isValidConnection={(c) => (c.sourceHandle === HANDLE.children) === (c.targetHandle === HANDLE.parents)}
            onConnectEnd={handleConnectEnd}
            onEdgeClick={(_event, edge) => setSelectedEdgeId(edge.id)}
            onPaneClick={() => setSelectedEdgeId(null)}
            // Deletes go to the server through the detail panel and the Edge bar, never by key
            deleteKeyCode={null}
            nodeTypes={nodeTypes}
            fitView
            // Light React Flow colors in both app themes; React Flow would otherwise follow the app theme
            forceColorMode="light"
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
