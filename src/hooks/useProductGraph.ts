import { useState, useEffect } from 'react';
import { api, errorText, listAllNodes, unwrap, userHeader, type Edge, type Node } from '../api/client';

export interface ProductGraph {
  // Every Node that the read returned, the Node that changed last first
  nodes: Node[];
  byId: Map<string, Node>;
  // Every Edge whose 2 ends are both in `nodes`
  edges: Edge[];
  // The ids of the blocked Nodes, as the server gives them
  blocked: Set<string>;
  // The ids of the Nodes that have no Children, archived Children included
  leaves: Set<string>;
}

export const EMPTY_GRAPH: ProductGraph = {
  nodes: [],
  byId: new Map(),
  edges: [],
  blocked: new Set(),
  leaves: new Set(),
};

async function loadGraph(slug: string, includeArchived: boolean): Promise<ProductGraph> {
  const archived = includeArchived ? [false, true] : undefined;
  const [nodes, blockedNodes] = await Promise.all([
    listAllNodes(slug, { archived }),
    listAllNodes(slug, { archived, blocked: [true] }),
  ]);
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // ponytail: one edges-to read per Node, because the API has no read that
  // returns every Edge of a Product. includeArchived: true counts archived
  // Children, so a Node with only archived Children isn't taken for a leaf.
  const edgeLists = await Promise.all(
    nodes.map((n) =>
      unwrap(
        api.GET('/products/{slug}/nodes/{id}/edges-to', {
          params: { path: { slug, id: n.id }, header: userHeader(), query: { includeArchived: true } },
        }),
      ),
    ),
  );
  const allEdges = edgeLists.flatMap((list) => list.edges);

  const leaves = new Set(byId.keys());
  for (const e of allEdges) {
    if (e.kind === 'hierarchical') leaves.delete(e.headId);
  }

  return {
    nodes,
    byId,
    edges: allEdges.filter((e) => byId.has(e.tailId)),
    blocked: new Set(blockedNodes.map((n) => n.id)),
    leaves,
  };
}

// Reads every Node and Edge of a Product. Reads again when refreshKey changes.
export function useProductGraph(slug: string, includeArchived: boolean, refreshKey: number) {
  const [graph, setGraph] = useState<ProductGraph>(EMPTY_GRAPH);
  const [loading, setLoading] = useState(slug !== '');
  const [error, setError] = useState('');

  // Show loading whenever a read starts; the read effect clears it. Drop the
  // Nodes of another Product at once, but keep the old graph on a refresh.
  const key = JSON.stringify([slug, includeArchived, refreshKey]);
  const [prevKey, setPrevKey] = useState(key);
  const [prevSlug, setPrevSlug] = useState(slug);
  if (key !== prevKey) {
    setPrevKey(key);
    setLoading(slug !== '');
    if (slug !== prevSlug) {
      setPrevSlug(slug);
      setGraph(EMPTY_GRAPH);
      setError('');
    }
  }

  useEffect(() => {
    if (!slug) return;
    let current = true;
    loadGraph(slug, includeArchived)
      .then(
        (g) => {
          if (!current) return;
          setGraph(g);
          setError('');
        },
        (err) => current && setError(errorText(err)),
      )
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [slug, includeArchived, refreshKey]);

  return { graph, loading, error };
}
