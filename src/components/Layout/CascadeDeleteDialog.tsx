import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { TriangleAlert } from 'lucide-react';
import { shortTitle, api, listAllNodes, unwrap, userHeader, type Edge, type Node } from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { ErrorMessage } from '../common/ErrorMessage';
import styles from './CascadeDeleteDialog.module.css';

// What a cascade delete does, in the order it does it
interface Plan {
  // Edges to delete first, so that no Edge from outside the deleted Nodes
  // points to them, and no Dependency Edge blocks a Node during the deletes
  edges: Edge[];
  // Nodes to delete, each one after every Node whose Edge points to it
  nodes: Node[];
  titles: Map<string, string>;
}

const query = { includeArchived: true };

const readNode = (slug: string, id: string) =>
  unwrap(api.GET('/products/{slug}/nodes/{id}', { params: { path: { slug, id }, header: userHeader(), query } }));

// Reads the Node, its descendants, and their Edges (archived ones too), and
// works out the plan. A descendant is deleted only if each of its Parents is
// deleted. A descendant that has a Parent that stays keeps that Parent, and
// loses only its Hierarchical Edges to the deleted Parents.
async function makePlan(slug: string, rootId: string): Promise<Plan> {
  const [root, descendants] = await Promise.all([
    readNode(slug, rootId),
    listAllNodes(slug, { descendantsOf: [rootId], archived: [false, true] }),
  ]);
  const all = [root, ...descendants];
  const from = new Map<string, Edge[]>();
  const to = new Map<string, Edge[]>();
  await Promise.all(
    all.map(async (n) => {
      const path = { slug, id: n.id };
      const [f, t] = await Promise.all([
        unwrap(api.GET('/products/{slug}/nodes/{id}/edges-from', { params: { path, header: userHeader(), query } })),
        unwrap(api.GET('/products/{slug}/nodes/{id}/edges-to', { params: { path, header: userHeader(), query } })),
      ]);
      from.set(n.id, f.edges);
      to.set(n.id, t.edges);
    }),
  );
  const parentsOf = (id: string) => from.get(id)!.filter((e) => e.kind === 'hierarchical').map((e) => e.headId);

  const toDelete = new Set([root.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const n of descendants) {
      if (!toDelete.has(n.id) && parentsOf(n.id).every((p) => toDelete.has(p))) {
        toDelete.add(n.id);
        grew = true;
      }
    }
  }

  const edges = new Map<string, Edge>();
  for (const id of toDelete) {
    for (const e of [...from.get(id)!, ...to.get(id)!]) {
      const fromOutside = e.kind === 'hierarchical' && e.headId === id && !toDelete.has(e.tailId);
      if (e.kind === 'dependency' || fromOutside) edges.set(e.id, e);
    }
  }

  // Children before Parents, so each Node has no Children left when it is deleted
  const nodes: Node[] = [];
  const left = all.filter((n) => toDelete.has(n.id));
  while (left.length) {
    const i = left.findIndex((n) => !left.some((c) => c !== n && parentsOf(c.id).includes(n.id)));
    nodes.push(...left.splice(i, 1));
  }

  // The titles of the Nodes at the other end of the Edges
  const titles = new Map(all.map((n) => [n.id, shortTitle(n.fields.title)]));
  const others = [...edges.values()].flatMap((e) => [e.tailId, e.headId]).filter((id) => !titles.has(id));
  await Promise.all(
    [...new Set(others)].map(async (id) => {
      titles.set(id, shortTitle((await readNode(slug, id)).fields.title));
    }),
  );
  return { edges: [...edges.values()], nodes, titles };
}


interface CascadeDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  node: Node;
  onDeleted: () => void;
  // Called when the cascade stops, so the views show what it deleted
  onProgress: () => void;
}

export function CascadeDeleteDialog({ open, onOpenChange, slug, node, onDeleted, onProgress }: CascadeDeleteDialogProps) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<unknown>(null);
  // Set when the cascade stopped part of the way
  const [stopped, setStopped] = useState(false);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!open) return;
    let current = true;
    makePlan(slug, node.id).then(
      (p) => current && setPlan(p),
      (err) => current && setError(err),
    );
    return () => {
      current = false;
      setPlan(null);
      setError(null);
      setStopped(false);
      setDone(0);
    };
  }, [open, slug, node.id]);

  const run = async () => {
    if (!plan) return;
    setRunning(true);
    setError(null);
    setStopped(false);
    try {
      for (const e of plan.edges) {
        // Each write can change the versions of the Nodes around it, so read the version just before
        const { version } = await readNode(slug, e.tailId);
        await unwrap(
          api.DELETE('/products/{slug}/edges/{id}', { params: { path: { slug, id: e.id }, header: userHeader(), query: { version } } }),
        );
        setDone((d) => d + 1);
      }
      for (const n of plan.nodes) {
        const { version } = await readNode(slug, n.id);
        await unwrap(
          api.DELETE('/products/{slug}/nodes/{id}', { params: { path: { slug, id: n.id }, header: userHeader(), query: { version } } }),
        );
        setDone((d) => d + 1);
      }
      onDeleted();
    } catch (err) {
      setError(err);
      setStopped(true);
    } finally {
      setRunning(false);
      onProgress();
    }
  };

  const title = (id: string) => plan?.titles.get(id) ?? id;
  const total = plan ? plan.edges.length + plan.nodes.length : 0;
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !running && onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <div className={styles.header}>
            <TriangleAlert size={32} />
            <Dialog.Title className={styles.title}>Permanently delete "{shortTitle(node.fields.title)}" and everything below it?</Dialog.Title>
          </div>

          <div className={styles.body}>
            <p className={styles.warning}>
              This can't be undone. Nodoplex has no way to restore a deleted Node or Edge.
              {node.type === 'product' && ' This deletes the Product.'}
            </p>

            {!plan && error == null && <p>Reading the Nodes and Edges to delete...</p>}

            {plan && (
              <>
                <h3 className={styles.listTitle}>{count(plan.nodes.length, 'Node')} to delete</h3>
                <ul className={styles.list}>
                  {[...plan.nodes].reverse().map((n) => (
                    <li key={n.id}>
                      <TypeBadge type={n.type} /> {shortTitle(n.fields.title)}
                    </li>
                  ))}
                </ul>

                {plan.edges.length > 0 && (
                  <>
                    <h3 className={styles.listTitle}>{count(plan.edges.length, 'Edge')} to delete first</h3>
                    <ul className={styles.list}>
                      {plan.edges.map((e) => (
                        <li key={e.id}>
                          {e.kind === 'dependency'
                            ? `"${title(e.tailId)}" stops depending on "${title(e.headId)}"`
                            : `"${title(e.tailId)}" stays under its other Parents, and stops being a Child of "${title(e.headId)}"`}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}

            {running && <p>Deleting: {done} of {total} done</p>}
            {error != null && (
              <ErrorMessage
                className={styles.error}
                error={error}
                note={stopped ? 'The cascade stopped here. The deletes before this one stay done.' : undefined}
              />
            )}
          </div>

          <div className={styles.footer}>
            <Dialog.Close asChild>
              <button className={styles.cancelBtn} disabled={running}>Cancel</button>
            </Dialog.Close>
            <button className={styles.deleteBtn} onClick={run} disabled={!plan || running}>
              {running ? 'Deleting...' : plan ? `Permanently delete ${count(plan.nodes.length, 'Node')}` : 'Permanently delete'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
