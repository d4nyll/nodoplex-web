import { STATUS_LABELS, type Node, type Status } from '../../api/client';
import styles from './StatusBadge.module.css';

interface StatusBadgeProps {
  status: Status;
  // True if the server derives the status, because the Node has Children
  derived?: boolean;
}

export function StatusBadge({ status, derived }: StatusBadgeProps) {
  return (
    <span
      className={`${styles.badge} ${styles[status]}`}
      title={derived ? 'Derived from the Children and the Prerequisites' : 'Set by a client'}
    >
      {STATUS_LABELS[status]}
      {derived && <span className={styles.derived}>derived</span>}
    </span>
  );
}

export function BlockedBadge() {
  return (
    <span className={`${styles.badge} ${styles.blocked}`} title="A Prerequisite is neither done nor archived">
      Blocked
    </span>
  );
}

// Shows whether the Node carries the archived mark, or is archived only
// because of the archived marks on its ancestors
export function ArchivedBadge({ node }: { node: Node }) {
  if (!node.archived) return null;
  return (
    <span className={`${styles.badge} ${styles.archived}`}>
      {node.archivedMark ? 'Archived' : 'Archived (ancestor)'}
    </span>
  );
}
