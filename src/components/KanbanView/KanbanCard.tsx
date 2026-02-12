import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { components } from '../../api/schema';
import styles from './KanbanCard.module.css';

type Task = components['schemas']['Task'];

interface KanbanCardProps {
  task: Task;
  parentTitle?: string;
  onClick: () => void;
}

export function KanbanCard({ task, parentTitle, onClick }: KanbanCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${styles.card} ${isDragging ? styles.dragging : ''}`}
      onClick={onClick}
      {...attributes}
      {...listeners}
    >
      <div className={styles.title}>{task.title}</div>
      {task.description && (
        <div className={styles.description}>{task.description}</div>
      )}
      {parentTitle && (
        <div className={styles.footer}>
          <span className={styles.parentBadge} title={parentTitle}>
            {parentTitle}
          </span>
        </div>
      )}
    </div>
  );
}
