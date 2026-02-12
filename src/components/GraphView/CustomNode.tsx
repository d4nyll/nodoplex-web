import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { getNodeTitle, type Node } from '../../api/client';
import { TypeBadge } from '../common/TypeBadge';
import { StatusBadge } from '../common/StatusBadge';
import styles from './CustomNode.module.css';

export type CustomNodeData = {
  node: Node;
  selected?: boolean;
};

function CustomNodeComponent({ data }: NodeProps & { data: CustomNodeData }) {
  const { node, selected } = data;
  const title = getNodeTitle(node);

  return (
    <>
      <Handle type="target" position={Position.Top} className={styles.handle} />
      <div className={`${styles.node} ${styles[node.type]} ${selected ? styles.selected : ''}`}>
        <div className={styles.header}>
          <TypeBadge type={node.type} />
          {node.type === 'task' && <StatusBadge status={node.status} />}
        </div>
        <div className={styles.title} title={title}>{title}</div>
        {node.type !== 'gitref' && node.description && (
          <div className={styles.subtitle} title={node.description}>
            {node.description}
          </div>
        )}
        {node.type === 'feature' && node.priority != null && (
          <div className={styles.subtitle}>Priority: {node.priority}</div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} className={styles.handle} />
    </>
  );
}

export const CustomNode = memo(CustomNodeComponent);
