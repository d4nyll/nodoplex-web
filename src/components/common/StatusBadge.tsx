import { TASK_STATUS_LABELS, type TaskStatus } from '../../api/client';
import styles from './StatusBadge.module.css';

interface StatusBadgeProps {
  status: TaskStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[status]}`}>
      {TASK_STATUS_LABELS[status]}
    </span>
  );
}
