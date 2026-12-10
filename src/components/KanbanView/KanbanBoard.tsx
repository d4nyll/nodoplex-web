import { useState, useEffect } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCorners,
  pointerWithin,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Search, Sparkles } from 'lucide-react';
import {
  shortTitle,
  api,
  unwrap,
  userHeader,
  STATUSES,
  type Node,
  type NodeType,
  type Status,
} from '../../api/client';
import { useAppContext } from '../Layout/AppContext';
import type { ProductGraph } from '../../hooks/useProductGraph';
import { TypeBadge } from '../common/TypeBadge';
import { KanbanColumn } from './KanbanColumn';
import { KanbanCard } from './KanbanCard';
import styles from './KanbanBoard.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

// The Types of the work items on the board
const BOARD_TYPES: NodeType[] = ['task', 'subtask'];

// Drop on whatever is under the pointer. closestCorners on its own compares
// the corners of the dragged card with the corners of each column and card,
// so an empty column, which is much taller than a card, loses to a card in
// the next column or to the dragged card's own slot. The keyboard sensor has
// no pointer, so it keeps using closestCorners.
const collisionDetection: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args);
  return underPointer.length > 0 ? underPointer : closestCorners(args);
};

interface KanbanBoardProps {
  onSelectNode: (nodeId: string) => void;
}

export function KanbanBoard({ onSelectNode }: KanbanBoardProps) {
  const { graph, graphLoading, graphError, slug, refresh } = useAppContext();
  const [search, setSearch] = useState('');
  const [activeNode, setActiveNode] = useState<Node | null>(null);
  const [error, setError] = useState<unknown>(null);
  // The status of a dropped card until the graph is read again
  const [pending, setPending] = useState<{ id: string; status: Status; graph: ProductGraph } | null>(null);
  // undefined while the read runs, null if the Product has no available leaf
  const [nextWork, setNextWork] = useState<Node | null | undefined>(undefined);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  // Read the next available leaf again whenever the graph changes
  useEffect(() => {
    let current = true;
    unwrap(api.GET('/products/{slug}/next-work', { params: { path: { slug }, header: userHeader() } })).then(
      (result) => current && setNextWork(result.node ?? null),
      (err) => current && setError(err),
    );
    return () => {
      current = false;
    };
  }, [slug, graph]);

  const statusOf = (node: Node): Status =>
    pending?.id === node.id && pending.graph === graph ? pending.status : node.fields.status;

  const query = search.toLowerCase();
  const items = graph.nodes.filter(
    (n) => BOARD_TYPES.includes(n.type) && n.fields.title.toLowerCase().includes(query),
  );
  const grouped = Object.fromEntries(
    STATUSES.map((s) => [s, items.filter((n) => statusOf(n) === s)]),
  ) as Record<Status, Node[]>;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveNode(graph.byId.get(String(event.active.id)) ?? null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveNode(null);
    const { active, over } = event;
    if (!over) return;

    // over.id is a column status or the id of a card in a column
    const overId = String(over.id);
    const overNode = graph.byId.get(overId);
    const targetStatus = (STATUSES as string[]).includes(overId)
      ? (overId as Status)
      : overNode && statusOf(overNode);
    const node = graph.byId.get(String(active.id));
    if (!node || !targetStatus || statusOf(node) === targetStatus) return;

    // The server refuses the write if the Node isn't a leaf, or if a done
    // leaf would be blocked. The card then moves back.
    setPending({ id: node.id, status: targetStatus, graph });
    setError(null);
    try {
      await unwrap(
        api.PATCH('/products/{slug}/nodes/{id}', {
          params: { path: { slug, id: node.id }, header: userHeader() },
          body: { version: node.version, fields: { status: targetStatus } },
        }),
      );
    } catch (err) {
      setError(err);
      setPending(null);
    }
    refresh();
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, color: 'var(--text-muted)' }} />
          <input
            className={styles.searchInput}
            style={{ paddingLeft: 30 }}
            placeholder="Search Tasks and SubTasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className={styles.nextWork}>
          <Sparkles size={14} />
          <span>Next available work:</span>
          {nextWork === undefined ? (
            <span className={styles.muted}>Loading...</span>
          ) : nextWork === null ? (
            <span className={styles.muted}>None</span>
          ) : (
            <button className={styles.nextWorkBtn} onClick={() => onSelectNode(nextWork.id)}>
              <TypeBadge type={nextWork.type} />
              {shortTitle(nextWork.fields.title)}
            </button>
          )}
        </div>
      </div>

      {(error ?? graphError) != null && <ErrorMessage className={styles.error} error={error ?? graphError} />}

      {graphLoading && graph.nodes.length === 0 ? (
        <div className={styles.loading}>Loading tasks...</div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className={styles.board}>
            {STATUSES.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                nodes={grouped[status]}
                onNodeClick={(node) => onSelectNode(node.id)}
              />
            ))}
          </div>
          <DragOverlay>
            {activeNode && <KanbanCard node={activeNode} onClick={() => {}} />}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
