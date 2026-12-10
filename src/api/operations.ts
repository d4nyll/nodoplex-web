import type { Middleware } from 'openapi-fetch';

// One request that the operations widget shows: every write, and every
// request that failed
export interface Operation {
  id: string;
  label: string;
  method: string;
  url: string;
  requestBody: string;
  time: number;
  duration: number;
  ok: boolean;
  // Absent if the request didn't reach the server
  status?: number;
  errorCode?: string;
  // The response body, or why the request didn't reach the server
  responseBody: string;
}

const LABELS: Record<string, string> = {
  'PUT /products/{slug}': 'Create Product',
  'POST /products/{slug}/nodes': 'Create Node',
  'PATCH /products/{slug}/nodes/{id}': 'Update Node',
  'DELETE /products/{slug}/nodes/{id}': 'Delete Node',
  'POST /products/{slug}/nodes/{id}/archive': 'Archive Node',
  'POST /products/{slug}/nodes/{id}/unarchive': 'Unarchive Node',
  'POST /products/{slug}/nodes/{id}/watch': 'Watch Node',
  'POST /products/{slug}/nodes/{id}/unwatch': 'Unwatch Node',
  'POST /products/{slug}/edges': 'Create Edge',
  'PATCH /products/{slug}/edges/{id}': 'Update Edge',
  'DELETE /products/{slug}/edges/{id}': 'Delete Edge',
};

const MAX_OPERATIONS = 20;

let operations: Operation[] = [];
const listeners = new Set<() => void>();

// For useSyncExternalStore
export function subscribeOperations(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// The recorded operations, latest first
export function getOperations(): Operation[] {
  return operations;
}

// The start time and the request body of each request that hasn't ended
const pending = new Map<string, { time: number; requestBody: Promise<string> }>();

function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function record(id: string, request: Request, schemaPath: string, end: Omit<Operation, 'id' | 'label' | 'method' | 'url' | 'requestBody' | 'time' | 'duration'>) {
  const start = pending.get(id);
  pending.delete(id);
  const time = start?.time ?? Date.now();
  void (start?.requestBody ?? Promise.resolve('')).then((requestBody) => {
    const op: Operation = {
      id,
      label: LABELS[`${request.method} ${schemaPath}`] ?? `${request.method} ${schemaPath}`,
      method: request.method,
      url: request.url,
      requestBody: pretty(requestBody),
      time,
      duration: Date.now() - time,
      ...end,
    };
    operations = [op, ...operations].slice(0, MAX_OPERATIONS);
    listeners.forEach((l) => l());
  });
}

export const recordOperations: Middleware = {
  onRequest({ id, request }) {
    pending.set(id, { time: Date.now(), requestBody: request.method === 'GET' ? Promise.resolve('') : request.clone().text() });
  },
  async onResponse({ id, request, response, schemaPath }) {
    if (request.method === 'GET' && response.ok) {
      pending.delete(id);
      return;
    }
    record(id, request, schemaPath, {
      ok: response.ok,
      status: response.status,
      errorCode: response.headers.get('Nodoplex-Error-Code') ?? undefined,
      responseBody: pretty(await response.clone().text()),
    });
  },
  onError({ id, request, error, schemaPath }) {
    record(id, request, schemaPath, { ok: false, responseBody: String(error) });
  },
};
