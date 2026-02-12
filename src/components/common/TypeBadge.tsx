import { NODE_TYPE_LABELS, type NodeType } from '../../api/client';
import styles from './TypeBadge.module.css';

interface TypeBadgeProps {
  type: NodeType;
}

export function TypeBadge({ type }: TypeBadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[type]}`}>
      {NODE_TYPE_LABELS[type]}
    </span>
  );
}
