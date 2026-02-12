import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { TASK_STATUS_LABELS, type TaskStatus } from '../../api/client';
import { KanbanCard } from './KanbanCard';
import type { components } from '../../api/schema';
import styles from './KanbanColumn.module.css';

type Task = components['schemas']['Task'];

const STATUS_COLORS: Record<TaskStatus, string> = {
  backlog: 'var(--color-status-backlog)',
  in_progress: 'var(--color-status-in_progress)',
  done: 'var(--color-status-done)',
  blocked: 'var(--color-status-blocked)',
};

interface KanbanColumnProps {
  status: TaskStatus;
  tasks: Task[];
  parentTitles: Record<string, string>;
  onTaskClick: (task: Task) => void;
}

export function KanbanColumn({ status, tasks, parentTitles, onTaskClick }: KanbanColumnProps) {
  const { isOver, setNodeRef } = useDroppable({ id: status });

  return (
    <div className={styles.column}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.dot} style={{ background: STATUS_COLORS[status] }} />
          <span className={styles.title}>{TASK_STATUS_LABELS[status]}</span>
        </div>
        <span className={styles.count}>{tasks.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className={`${styles.body} ${isOver ? styles.over : ''}`}
      >
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.length === 0 ? (
            <div className={styles.empty}>No tasks</div>
          ) : (
            tasks.map((task) => (
              <KanbanCard
                key={task.id}
                task={task}
                parentTitle={parentTitles[task.id]}
                onClick={() => onTaskClick(task)}
              />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}
