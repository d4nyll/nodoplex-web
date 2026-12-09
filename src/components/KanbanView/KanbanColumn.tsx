import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { STATUS_LABELS, type Node, type Status } from '../../api/client';
import { KanbanCard } from './KanbanCard';
import styles from './KanbanColumn.module.css';

const STATUS_COLORS: Record<Status, string> = {
  not_started: 'var(--color-status-not_started)',
  in_progress: 'var(--color-status-in_progress)',
  done: 'var(--color-status-done)',
};

interface KanbanColumnProps {
  status: Status;
  nodes: Node[];
  onNodeClick: (node: Node) => void;
}

export function KanbanColumn({ status, nodes, onNodeClick }: KanbanColumnProps) {
  const { isOver, setNodeRef } = useDroppable({ id: status });

  return (
    <div className={styles.column}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.dot} style={{ background: STATUS_COLORS[status] }} />
          <span className={styles.title}>{STATUS_LABELS[status]}</span>
        </div>
        <span className={styles.count}>{nodes.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className={`${styles.body} ${isOver ? styles.over : ''}`}
      >
        <SortableContext items={nodes.map((n) => n.id)} strategy={verticalListSortingStrategy}>
          {nodes.length === 0 ? (
            <div className={styles.empty}>No tasks</div>
          ) : (
            nodes.map((node) => (
              <KanbanCard key={node.id} node={node} onClick={() => onNodeClick(node)} />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}
