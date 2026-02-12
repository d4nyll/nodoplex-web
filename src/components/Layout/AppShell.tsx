import { useState, createContext, useContext, useCallback } from 'react';
import { Outlet } from 'react-router';
import { Sidebar } from './Sidebar';
import { CreateNodeDialog } from '../NodeForm/CreateNodeDialog';
import styles from './AppShell.module.css';

interface AppContextValue {
  refreshKey: number;
  refresh: () => void;
  openCreateDialog: () => void;
}

const AppContext = createContext<AppContextValue>({
  refreshKey: 0,
  refresh: () => {},
  openCreateDialog: () => {},
});

export function useAppContext() {
  return useContext(AppContext);
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const ctxValue: AppContextValue = {
    refreshKey,
    refresh,
    openCreateDialog: () => setCreateOpen(true),
  };

  return (
    <AppContext.Provider value={ctxValue}>
      <div className={styles.shell}>
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onCreateNode={() => setCreateOpen(true)}
        />
        <div className={`${styles.main} ${collapsed ? styles.collapsed : ''}`}>
          <div className={styles.content}>
            <Outlet />
          </div>
        </div>
      </div>

      <CreateNodeDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={refresh}
      />
    </AppContext.Provider>
  );
}
