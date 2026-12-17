import { useEffect, useImperativeHandle, useRef } from 'react';
import ForceGraph3D, { type ForceGraph3DInstance, type LinkObject, type NodeObject } from '3d-force-graph';
import {
  shortTitle,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  STATUS_LABELS,
  type Edge,
  type Node,
} from '../../api/client';
import { useAppContext } from '../Layout/AppContext';
import type { ProductGraph } from '../../hooks/useProductGraph';
import { TYPE_COLORS, DEPENDENCY_COLOR, type GraphCanvasProps } from './canvas';

type GNode = NodeObject & { node: Node; derived: boolean; blocked: boolean };
type GLink = LinkObject<GNode> & { edge: Edge };

// The height between 2 Types, so that each Parent sits above its Children
const LEVEL_HEIGHT = 60;
const HIERARCHY_COLOR = '#9CA3AF';

// Places each Node at the height of its Type. A Node that is already on screen
// keeps its place, as in the 2D graph; only the new Nodes move.
function buildData(
  nodes: Node[],
  edges: Edge[],
  graph: ProductGraph,
  prev: Map<string | number | undefined, GNode>,
): { nodes: GNode[]; links: GLink[] } {
  return {
    nodes: nodes.map((node) => {
      const old = prev.get(node.id);
      return {
        id: node.id,
        node,
        derived: !graph.leaves.has(node.id),
        blocked: graph.blocked.has(node.id),
        x: old?.x,
        z: old?.z,
        fx: old?.fx ?? old?.x,
        fy: old?.fy ?? -NODE_TYPES.indexOf(node.type) * LEVEL_HEIGHT,
        fz: old?.fz ?? old?.z,
      };
    }),
    // A line goes from the Parent to the Child, and an arrow from the Dependent to the Prerequisite
    links: edges.map((edge) =>
      edge.kind === 'hierarchical'
        ? { source: edge.headId, target: edge.tailId, edge }
        : { source: edge.tailId, target: edge.headId, edge },
    ),
  };
}

// The tooltip takes HTML, so a title must not add any
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The tooltip of a Node shows what the card of the 2D graph shows
function nodeLabel({ node, derived, blocked }: GNode): string {
  const lines = [
    `${NODE_TYPE_LABELS[node.type]}, ${STATUS_LABELS[node.fields.status]}${derived ? ' (derived)' : ''}`,
    shortTitle(node.fields.title),
    node.fields.description,
    node.fields.assignee && `Assignee: ${node.fields.assignee}`,
    blocked && 'Blocked',
    node.archived && (node.archivedMark ? 'Archived' : 'Archived (ancestor)'),
  ];
  return lines
    .filter((text): text is string => !!text)
    .map((text) => `<div>${escapeHtml(text)}</div>`)
    .join('');
}

function nodeColor({ node }: GNode): string {
  // An archived Node is half transparent, as in the 2D graph
  return node.archived ? `${TYPE_COLORS[node.type]}80` : TYPE_COLORS[node.type];
}

export function Graph3D({
  ref,
  nodes,
  edges,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
}: GraphCanvasProps) {
  const { graph } = useAppContext();
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<ForceGraph3DInstance<GNode, GLink>>(null);
  // True until the first layout has settled, so the camera fits it once
  const fitPending = useRef(true);

  useEffect(() => {
    const container = containerRef.current!;
    const fg = new ForceGraph3D(container, { controlType: 'orbit' }) as unknown as ForceGraph3DInstance<GNode, GLink>;
    fg.backgroundColor('#ffffff')
      .nodeLabel(nodeLabel)
      .nodeColor(nodeColor)
      .nodeOpacity(1)
      .linkColor((l) => (l.edge.kind === 'dependency' ? DEPENDENCY_COLOR : HIERARCHY_COLOR))
      .linkOpacity(0.8)
      .linkHoverPrecision(4)
      .linkDirectionalArrowLength((l) => (l.edge.kind === 'dependency' ? 6 : 0))
      .linkDirectionalArrowRelPos(1)
      .linkDirectionalArrowColor(() => DEPENDENCY_COLOR)
      // The moving dots stand for the moving dashes of the 2D graph
      .linkDirectionalParticles((l) => (l.edge.kind === 'dependency' ? 2 : 0))
      .linkDirectionalParticleColor(() => DEPENDENCY_COLOR)
      .linkDirectionalParticleWidth(1.5)
      // Lay out before the first frame and then stop, so the graph appears in
      // place as the 2D graph does, instead of settling for some seconds
      .warmupTicks(200)
      .cooldownTicks(0)
      .onEngineStop(() => {
        // Keep each Node where the layout put it, as the 2D graph does
        for (const n of fg.graphData().nodes) {
          n.fx = n.x;
          n.fz = n.z;
        }
        if (fitPending.current) {
          fitPending.current = false;
          // The library moves the spheres to the layout only after this
          // callback, so fit the camera on the next frame
          requestAnimationFrame(() => fg.zoomToFit(400, 20));
        }
      });
    fgRef.current = fg;

    const resize = new ResizeObserver(() => fg.width(container.clientWidth).height(container.clientHeight));
    resize.observe(container);
    return () => {
      resize.disconnect();
      fg._destructor();
      fgRef.current = null;
    };
  }, []);

  useEffect(() => {
    fgRef.current
      ?.onNodeClick((n) => onSelectNode(n.node.id))
      .onLinkClick((l) => onSelectEdge(l.edge.id))
      .onBackgroundClick(() => onSelectEdge(null));
  }, [onSelectNode, onSelectEdge]);

  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const prev = new Map(fg.graphData().nodes.map((n) => [n.id, n]));
    fg.graphData(buildData(nodes, edges, graph, prev));
  }, [nodes, edges, graph]);

  // Highlight the selected Node and Edge, as the 2D graph does
  useEffect(() => {
    fgRef.current
      ?.nodeVal((n) => (n.id === selectedNodeId ? 4 : 1))
      .linkWidth((l) => (l.edge.id === selectedEdgeId ? 2 : 0));
  }, [selectedNodeId, selectedEdgeId]);

  // Lays out the whole graph again, and fits the camera to it
  useImperativeHandle(
    ref,
    () => ({
      rearrange: () => {
        fitPending.current = true;
        fgRef.current?.graphData(buildData(nodes, edges, graph, new Map()));
      },
    }),
    [nodes, edges, graph],
  );

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
}
