import { createContext, useContext } from 'react';

export interface AppContextValue {
  refreshKey: number;
  refresh: () => void;
  openCreateDialog: () => void;
}

export const AppContext = createContext<AppContextValue>({
  refreshKey: 0,
  refresh: () => {},
  openCreateDialog: () => {},
});

export function useAppContext() {
  return useContext(AppContext);
}
