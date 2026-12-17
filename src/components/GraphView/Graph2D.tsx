import { useEffect, useCallback, useImperativeHandle, useMemo, useRef } from 'react';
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
import { api, unwrap, userHeader, PARENT_TYPE, CHILD_TYPE, type Edge, type Node } from '../../api/client';
import { useAppContext } from '../Layout/AppContext';
import { CustomNode, type CustomNodeData } from './CustomNode';
import { getLayoutedElements, placeNewNodes, HANDLE } from './layout';
import { TYPE_COLORS, DEPENDENCY_COLOR, type GraphCanvasProps } from './canvas';

const nodeTypes = { custom: CustomNode };

export function Graph2D({
  ref,
  nodes,
  edges,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  onError,
}: GraphCanvasProps) {
  const { graph, slug, refresh, openCreateDialog } = useAppContext();
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<RFNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<RFEdge>([]);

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
    buildGraph(nodes, edges);
  }, [nodes, edges, buildGraph]);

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
  useImperativeHandle(
    ref,
    () => ({
      rearrange: () =>
        setRfNodes((nodes) => getLayoutedElements(nodes, rfEdges.filter((e) => !e.animated)).nodes),
    }),
    [rfEdges, setRfNodes],
  );

  // Highlight the selected node without a new layout, so dragged positions stay
  const displayedNodes = useMemo(
    () =>
      rfNodes.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...n.data, selected: true } } : n,
      ),
    [rfNodes, selectedNodeId],
  );

  const displayedEdges = useMemo(
    () =>
      rfEdges.map((e) =>
        e.id === selectedEdgeId ? { ...e, style: { ...e.style, strokeWidth: 4 } } : e,
      ),
    [rfEdges, selectedEdgeId],
  );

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
      onError(null);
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
        onError(err);
      }
      refresh();
    },
    [graph, slug, refresh, onError],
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

  return (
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
      onEdgeClick={(_event, edge) => onSelectEdge(edge.id)}
      onPaneClick={() => onSelectEdge(null)}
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
  );
}
