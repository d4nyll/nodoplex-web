import { useState, useCallback } from 'react';
import { Outlet } from 'react-router';
import { Sidebar } from './Sidebar';
import { CreateNodeDialog } from '../NodeForm/CreateNodeDialog';
import { AppContext, type AppContextValue } from './AppContext';
import styles from './AppShell.module.css';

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
