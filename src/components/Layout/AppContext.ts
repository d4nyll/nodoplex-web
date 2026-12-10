import { createContext, useContext } from 'react';
import type { Node } from '../../api/client';
import { EMPTY_GRAPH, type ProductGraph } from '../../hooks/useProductGraph';

export interface AppContextValue {
  userId: string;
  // The slug of the selected Product
  slug: string;
  includeArchived: boolean;
  graph: ProductGraph;
  graphLoading: boolean;
  graphError: unknown;
  refreshKey: number;
  // Reads the Products and the graph again, e.g. after a write
  refresh: () => void;
  // Opens the dialog that creates Nodes, with the given Node as the Parent
  openCreateDialog: (parent?: Node) => void;
}

export const AppContext = createContext<AppContextValue>({
  userId: '',
  slug: '',
  includeArchived: false,
  graph: EMPTY_GRAPH,
  graphLoading: false,
  graphError: null,
  refreshKey: 0,
  refresh: () => {},
  openCreateDialog: () => {},
});

export function useAppContext() {
  return useContext(AppContext);
}
