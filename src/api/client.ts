import createClient from 'openapi-fetch';
import type { paths, components } from './schema';
import { recordOperations } from './operations';

export const API_BASE: string = import.meta.env.NODOPLEX_API_URL ?? 'http://localhost:8080';

export const api = createClient<paths>({ baseUrl: API_BASE });
api.use(recordOperations);

// ── Convenience type aliases ──────────────────────────────────
export type NodeType = components['schemas']['NodeType'];
export type Status = components['schemas']['Status'];
export type Node = components['schemas']['Node'];
export type Edge = components['schemas']['Edge'];
export type Output = components['schemas']['Output'];
export type FieldUpdates = components['schemas']['FieldUpdates'];
export type ChangeEntry = components['schemas']['ChangeEntry'];
export type Change = components['schemas']['Change'];
export type FilterGroup = components['schemas']['FilterGroup'];
export type StateFilterCheck = components['schemas']['StateFilterCheck'];

// Splits a comma-separated text into its values, e.g. a list of user IDs.
// ponytail: a value that holds a comma, or starts or ends with a space,
// can't be given this way.
export function splitList(text: string): string[] {
  return text.split(',').map((v) => v.trim()).filter((v) => v !== '');
}

// The value of an optional integer input, or undefined if the input is empty
export function optionalInt(text: string): number | undefined {
  return text.trim() === '' ? undefined : Number(text);
}

// ── User ID ───────────────────────────────────────────────────
const USER_ID_KEY = 'nodoplex-user-id';

// The user ID that every request sends. The value in local storage wins over
// NODOPLEX_USER_ID, so a user can change it in the UI.
export function getUserId(): string {
  return localStorage.getItem(USER_ID_KEY) ?? import.meta.env.NODOPLEX_USER_ID ?? '';
}

export function saveUserId(userId: string) {
  localStorage.setItem(USER_ID_KEY, userId);
}

// The server percent-decodes the header, so every user ID survives the trip
export function userHeader() {
  return { 'Nodoplex-User-Id': encodeURIComponent(getUserId()) };
}

// ── Errors ────────────────────────────────────────────────────
export class ApiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

// Returns the data of a response, or throws the refusal of the server as an ApiError
export async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await request;
  if (response.ok) return data as T;
  const body = error as Partial<components['schemas']['Error']> | undefined;
  throw new ApiError(
    body?.code ?? response.headers.get('Nodoplex-Error-Code') ?? `http_${response.status}`,
    body?.message ?? response.statusText,
  );
}

// A short heading for a refusal code, e.g. already_connected -> Already connected
export function codeHeading(code: string): string {
  const words = code.replace(/^http_/, 'HTTP ').replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// What to show for an error: the refusal of the server, or why the request
// didn't reach the server
export function describeError(err: unknown): { heading: string; message: string; code?: string } {
  if (err instanceof ApiError) return { heading: codeHeading(err.code), message: err.message, code: err.code };
  if (err instanceof TypeError) return { heading: "Can't reach the Nodoplex API", message: `${API_BASE} (${err.message})` };
  return { heading: 'Error', message: err instanceof Error ? err.message : String(err) };
}

// ── Reads ─────────────────────────────────────────────────────
export type ListNodesQuery = NonNullable<paths['/products/{slug}/nodes']['get']['parameters']['query']>;

const PAGE_LIMIT = 200;

// Reads every page of a ListNodes request
export async function listAllNodes(slug: string, query: ListNodesQuery = {}): Promise<Node[]> {
  const nodes: Node[] = [];
  let after: Pick<ListNodesQuery, 'startAfterKey' | 'startAfterId'> = {};
  for (;;) {
    const page = await unwrap(
      api.GET('/products/{slug}/nodes', {
        params: { path: { slug }, header: userHeader(), query: { ...query, ...after, limit: PAGE_LIMIT } },
      }),
    );
    nodes.push(...page.nodes);
    if (page.nodes.length < PAGE_LIMIT || page.lastKey === undefined) return nodes;
    after = { startAfterKey: page.lastKey, startAfterId: page.nodes[page.nodes.length - 1].id };
  }
}

// The priority that the server gives a new Hierarchical Edge to the Parent
// if the request gives none (base specification G7): 1 more than the largest
// priority of the Edges that point to the Parent, archived Children included,
// or 10 if there are none
export async function defaultPriority(slug: string, parentId: string): Promise<number> {
  const { edges } = await unwrap(
    api.GET('/products/{slug}/nodes/{id}/edges-to', {
      params: { path: { slug, id: parentId }, header: userHeader(), query: { includeArchived: true } },
    }),
  );
  const priorities = edges.filter((e) => e.kind === 'hierarchical').map((e) => e.priority ?? 0);
  return priorities.length ? Math.max(...priorities) + 1 : 10;
}

// The number of characters of a title that the web client shows. Only the
// header of the detail panel shows the full title.
const SHORT_TITLE_LENGTH = 200;

export function shortTitle(title: string): string {
  // Count code points, so that a cut never splits a character
  const chars = Array.from(title);
  return chars.length > SHORT_TITLE_LENGTH ? `${chars.slice(0, SHORT_TITLE_LENGTH).join('')}...` : title;
}

// ── Node type metadata ────────────────────────────────────────
export const NODE_TYPES: NodeType[] = ['product', 'vision', 'goal', 'feature', 'requirement', 'task', 'subtask'];
export const STATUSES: Status[] = ['not_started', 'in_progress', 'done'];

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  product: 'Product',
  vision: 'Vision',
  goal: 'Goal',
  feature: 'Feature',
  requirement: 'Requirement',
  task: 'Task',
  subtask: 'SubTask',
};

export const STATUS_LABELS: Record<Status, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  done: 'Done',
};

// The Type that each Parent of a Node of the Type must have
export const PARENT_TYPE: Record<NodeType, NodeType | null> = {
  product: null,
  vision: 'product',
  goal: 'vision',
  feature: 'goal',
  requirement: 'feature',
  task: 'requirement',
  subtask: 'task',
};

// The Type that each Child of a Node of the Type must have
export const CHILD_TYPE: Record<NodeType, NodeType | null> = {
  product: 'vision',
  vision: 'goal',
  goal: 'feature',
  feature: 'requirement',
  requirement: 'task',
  task: 'subtask',
  subtask: null,
};
