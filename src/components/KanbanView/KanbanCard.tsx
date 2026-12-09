import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { shortTitle, type Node } from '../../api/client';
import { useAppContext } from '../Layout/AppContext';
import { TypeBadge } from '../common/TypeBadge';
import { BlockedBadge, ArchivedBadge } from '../common/StatusBadge';
import styles from './KanbanCard.module.css';

interface KanbanCardProps {
  node: Node;
  onClick: () => void;
}

export function KanbanCard({ node, onClick }: KanbanCardProps) {
  const { graph } = useAppContext();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: node.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const parentTitle = graph.edges
    .filter((e) => e.kind === 'hierarchical' && e.tailId === node.id)
    .map((e) => shortTitle(graph.byId.get(e.headId)?.fields.title ?? ''))
    .join(', ');
  const derived = !graph.leaves.has(node.id);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${styles.card} ${isDragging ? styles.dragging : ''} ${node.archived ? styles.archived : ''}`}
      onClick={onClick}
      {...attributes}
      {...listeners}
    >
      <div className={styles.title}>{shortTitle(node.fields.title)}</div>
      {node.fields.description && (
        <div className={styles.description}>{node.fields.description}</div>
      )}
      <div className={styles.footer}>
        <TypeBadge type={node.type} />
        {derived && <span className={styles.meta} title="The status is derived from the Children">derived</span>}
        {graph.blocked.has(node.id) && <BlockedBadge />}
        <ArchivedBadge node={node} />
        {node.fields.assignee && <span className={styles.meta}>@{node.fields.assignee}</span>}
        {parentTitle && (
          <span className={styles.parentBadge} title={parentTitle}>
            {parentTitle}
          </span>
        )}
      </div>
    </div>
  );
}
