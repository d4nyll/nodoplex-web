import dagre from 'dagre';
import type { Node as RFNode, Edge as RFEdge } from '@xyflow/react';

// The id of each connection handle of a Node. Hierarchical Edges use the top
// and the bottom of a Node, and Dependency Edges use the left and the right.
export const HANDLE = {
  parents: 'parents', // top: the lines from the Parents end here
  children: 'children', // bottom: the lines to the Children start here
  dependents: 'dependents', // left: the arrows from the Dependents end here
  prerequisites: 'prerequisites', // right: the arrows to the Prerequisites start here
};

// The size of a Node before React Flow measures it
const NODE_WIDTH = 260;
const NODE_HEIGHT = 110;

export function getLayoutedElements(
  nodes: RFNode[],
  edges: RFEdge[],
  direction: 'TB' | 'LR' = 'TB',
): { nodes: RFNode[]; edges: RFEdge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: direction, nodesep: 40, ranksep: 60 });

  nodes.forEach((node) => {
    g.setNode(node.id, { width: node.measured?.width ?? NODE_WIDTH, height: node.measured?.height ?? NODE_HEIGHT });
  });

  edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  dagre.layout(g);

  const layoutedNodes = nodes.map((node) => {
    const pos = g.node(node.id);
    return {
      ...node,
      position: {
        x: pos.x - (node.measured?.width ?? NODE_WIDTH) / 2,
        y: pos.y - (node.measured?.height ?? NODE_HEIGHT) / 2,
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

// Keeps the position of each Node that is already on screen (prev), so the
// graph doesn't jump after a write. Puts each new Node where a fresh layout
// would put it relative to its Parent.
export function placeNewNodes(nodes: RFNode[], prev: Map<string, RFNode>, edges: RFEdge[]): RFNode[] {
  const sized = nodes.map((n) => ({ ...n, measured: prev.get(n.id)?.measured ?? n.measured }));
  const fresh = new Map(getLayoutedElements(sized, edges).nodes.map((n) => [n.id, n.position]));
  // The Child is the target of each Hierarchical line, and the Parent its source
  const parentOf = new Map(edges.map((e) => [e.target, e.source]));
  return sized.map((n) => {
    const old = prev.get(n.id);
    if (old) return { ...n, position: old.position };
    const pos = fresh.get(n.id)!;
    const parent = parentOf.get(n.id);
    const parentOld = parent ? prev.get(parent) : undefined;
    if (!parent || !parentOld) return { ...n, position: pos };
    const parentFresh = fresh.get(parent)!;
    return {
      ...n,
      position: { x: parentOld.position.x + pos.x - parentFresh.x, y: parentOld.position.y + pos.y - parentFresh.y },
    };
  });
}
