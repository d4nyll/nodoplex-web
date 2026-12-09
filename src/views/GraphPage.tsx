import { useState } from 'react';
import { GraphView } from '../components/GraphView/GraphView';
import { DetailPanel } from '../components/Layout/DetailPanel';

export function GraphPage() {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  return (
    <>
      <GraphView onSelectNode={setSelectedNodeId} selectedNodeId={selectedNodeId} />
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
