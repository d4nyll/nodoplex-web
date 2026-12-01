import { useState } from 'react';
import { GraphView } from '../components/GraphView/GraphView';
import { DetailPanel } from '../components/Layout/DetailPanel';
import { useAppContext } from '../components/Layout/AppContext';
import type { Node } from '../api/client';

export function GraphPage() {
  const { refreshKey, refresh } = useAppContext();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  return (
    <>
      <GraphView
        onSelectNode={(node: Node) => setSelectedNodeId(node.id)}
        selectedNodeId={selectedNodeId}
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
