import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { shortTitle, type Node } from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { StatusBadge, BlockedBadge, ArchivedBadge } from '../common/StatusBadge';
import { HANDLE } from './layout';
import styles from './CustomNode.module.css';

export type CustomNodeData = {
  node: Node;
  // True if the Node has Children, so the server derives its status
  derived: boolean;
  blocked: boolean;
  selected?: boolean;
};

function CustomNodeComponent({ data }: NodeProps & { data: CustomNodeData }) {
  const { node, derived, blocked, selected } = data;
  const { title, description, assignee } = node.fields;

  return (
    <>
      <Handle type="target" position={Position.Top} id={HANDLE.parents} className={styles.handle} />
      <Handle type="target" position={Position.Left} id={HANDLE.dependents} className={`${styles.handle} ${styles.depHandle}`} />
      <div
        className={`${styles.node} ${styles[node.type]} ${selected ? styles.selected : ''} ${node.archived ? styles.archived : ''}`}
      >
        <div className={styles.header}>
          <TypeBadge type={node.type} />
          <StatusBadge status={node.fields.status} derived={derived} />
        </div>
        <div className={styles.title} title={title}>{shortTitle(title)}</div>
        {description && (
          <div className={styles.subtitle} title={description}>{description}</div>
        )}
        {assignee && <div className={styles.subtitle}>Assignee: {assignee}</div>}
        {(blocked || node.archived) && (
          <div className={styles.badges}>
            {blocked && <BlockedBadge />}
            <ArchivedBadge node={node} />
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Right} id={HANDLE.prerequisites} className={`${styles.handle} ${styles.depHandle}`} />
      <Handle type="source" position={Position.Bottom} id={HANDLE.children} className={styles.handle} />
    </>
  );
}

export const CustomNode = memo(CustomNodeComponent);
