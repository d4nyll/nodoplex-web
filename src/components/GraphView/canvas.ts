import type { Ref } from 'react';
import type { Edge, Node, NodeType } from '../../api/client';

// What the 2D and the 3D graph have in common. GraphView owns the toolbar, the
// scope, the filters and the Edge bar for both, so the 2 views behave the same.

export const TYPE_COLORS: Record<NodeType, string> = {
  product: '#DB2777',
  vision: '#7C3AED',
  goal: '#2563EB',
  feature: '#0D9488',
  requirement: '#D97706',
  task: '#16A34A',
  subtask: '#65A30D',
};

export const DEPENDENCY_COLOR = '#DC2626';

export interface GraphCanvasHandle {
  // Lays out the whole graph again
  rearrange: () => void;
}

export interface GraphCanvasProps {
  ref: Ref<GraphCanvasHandle>;
  // The Nodes and Edges that the scope and the filters keep
  nodes: Node[];
  edges: Edge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onError: (error: unknown) => void;
}
