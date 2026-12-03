import createClient from 'openapi-fetch';
import type { paths, components } from './schema';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';

// Namespace every request operates in. Unset or empty means `default`.
export const NAMESPACE: string = import.meta.env.VITE_NODOPLEX_NAMESPACE || 'default';

export const api = createClient<paths>({ baseUrl: API_BASE });

// ── Convenience type aliases ──────────────────────────────────
export type NodeType = components['schemas']['NodeType'];
export type TaskStatus = components['schemas']['TaskStatus'];
export type EdgeType = components['schemas']['EdgeType'];
export type Node = components['schemas']['Node'];
export type NodeList = components['schemas']['NodeList'];
export type NodeWithRelationships = components['schemas']['NodeWithRelationships'];
export type TreeNode = components['schemas']['TreeNode'];
export type CreateNodeRequest = components['schemas']['CreateNodeRequest'];
export type UpdateNodeRequest = components['schemas']['UpdateNodeRequest'];
export type CreateEdgeRequest = components['schemas']['CreateEdgeRequest'];
export type Edge = components['schemas']['Edge'];
export type ChangeEntry = components['schemas']['ChangeEntry'];
export type ChangeList = components['schemas']['ChangeList'];

// ── Node type metadata ────────────────────────────────────────
export const NODE_TYPES: NodeType[] = ['vision', 'goal', 'feature', 'requirement', 'task', 'output'];
export const TASK_STATUSES: TaskStatus[] = ['backlog', 'in_progress', 'done', 'blocked'];

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  vision: 'Vision',
  goal: 'Goal',
  feature: 'Feature',
  requirement: 'Requirement',
  task: 'Task',
  output: 'Output',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  in_progress: 'In Progress',
  done: 'Done',
  blocked: 'Blocked',
};

// Valid child types for each parent type (hierarchy constraints)
export const VALID_CHILD_TYPES: Record<NodeType, NodeType[]> = {
  vision: ['goal'],
  goal: ['feature'],
  feature: ['requirement'],
  requirement: ['task'],
  task: ['output'],
  output: [],
};

// Edge type for each parent->child relationship
export const EDGE_TYPE_FOR_CHILD: Record<NodeType, EdgeType> = {
  vision: 'BREAKS_DOWN_TO',
  goal: 'BREAKS_DOWN_TO',
  feature: 'BREAKS_DOWN_TO',
  requirement: 'BREAKS_DOWN_TO',
  task: 'IMPLEMENTED_BY',
  output: 'BREAKS_DOWN_TO', // unused, output has no children
};

// Helper to get the title-like display for any node
export function getNodeTitle(node: Node): string {
  if (node.type === 'output') {
    return node.description ? `${node.outputType}: ${node.description}` : node.outputType;
  }
  return node.title;
}

// Helper to get the node ID regardless of type
export function getNodeId(node: Node): string {
  return node.id;
}
