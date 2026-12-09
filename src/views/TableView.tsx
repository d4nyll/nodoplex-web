import { useState } from 'react';
import { NodeTable } from '../components/NodeTable/NodeTable';
import { DetailPanel } from '../components/Layout/DetailPanel';

export function TableView() {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  return (
    <>
      <NodeTable onSelectNode={setSelectedNodeId} />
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
