import { useState } from 'react';
import { KanbanBoard } from '../components/KanbanView/KanbanBoard';
import { DetailPanel } from '../components/Layout/DetailPanel';
import { useAppContext } from '../components/Layout/AppContext';
import type { Node } from '../api/client';

export function KanbanPage() {
  const { refreshKey, refresh } = useAppContext();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  return (
    <>
      <KanbanBoard
        onSelectTask={(task) => setSelectedNodeId(task.id)}
        refreshKey={refreshKey}
      />
      {selectedNodeId && (
        <DetailPanel
          nodeId={selectedNodeId}
          onClose={() => setSelectedNodeId(null)}
          onDeleted={refresh}
          onUpdated={refresh}
          onNavigate={(node: Node) => setSelectedNodeId(node.id)}
        />
      )}
    </>
  );
}
