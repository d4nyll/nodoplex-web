import { useState } from 'react';
import { NodeTable } from '../components/NodeTable/NodeTable';
import { DetailPanel } from '../components/Layout/DetailPanel';
import { useAppContext } from '../components/Layout/AppContext';
import type { Node } from '../api/client';

export function TableView() {
  const { refreshKey, refresh } = useAppContext();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  return (
    <>
      <NodeTable
        onSelectNode={(node: Node) => setSelectedNodeId(node.id)}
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
