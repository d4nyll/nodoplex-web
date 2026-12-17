import { useState } from 'react';
import { GraphView } from '../components/GraphView/GraphView';
import { DetailPanel } from '../components/Layout/DetailPanel';

export function GraphPage({ dimensions }: { dimensions: 2 | 3 }) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  return (
    <>
      <GraphView dimensions={dimensions} onSelectNode={setSelectedNodeId} selectedNodeId={selectedNodeId} />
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
