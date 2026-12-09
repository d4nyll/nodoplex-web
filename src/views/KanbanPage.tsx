import { useState } from 'react';
import { KanbanBoard } from '../components/KanbanView/KanbanBoard';
import { DetailPanel } from '../components/Layout/DetailPanel';

export function KanbanPage() {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  return (
    <>
      <KanbanBoard onSelectNode={setSelectedNodeId} />
      {selectedNodeId && (
        <DetailPanel
          nodeId={selectedNodeId}
          onClose={() => setSelectedNodeId(null)}
          onNavigate={setSelectedNodeId}
        />
      )}
    </>
  );
}
