import { useState, useCallback, useEffect, type ReactNode } from 'react';
import { Outlet } from 'react-router';
import { Sidebar } from './Sidebar';
import { UserIdDialog } from './UserIdDialog';
import { CreateNodeDialog } from '../NodeForm/CreateNodeDialog';
import { CreateProductDialog } from '../NodeForm/CreateProductDialog';
import { AppContext, type AppContextValue } from './AppContext';
import { api, getUserId, saveUserId, unwrap, userHeader, type Node } from '../../api/client';
import { useProductGraph } from '../../hooks/useProductGraph';
import styles from './AppShell.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

const PRODUCT_KEY = 'nodoplex-product';

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createParent, setCreateParent] = useState<Node | undefined>();
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [userId, setUserId] = useState(getUserId);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [products, setProducts] = useState<Node[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [productsError, setProductsError] = useState<unknown>(null);
  const [chosenSlug, setChosenSlug] = useState(() => localStorage.getItem(PRODUCT_KEY) ?? '');

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    unwrap(
      api.GET('/products', {
        params: { header: userHeader(), query: { archived: includeArchived ? [false, true] : undefined } },
      }),
    )
      .then(
        (list) => {
          if (!current) return;
          setProducts(list.products);
          setProductsError(null);
        },
        (err) => current && setProductsError(err),
      )
      .finally(() => current && setProductsLoaded(true));
    return () => {
      current = false;
    };
  }, [userId, includeArchived, refreshKey]);

  // Fall back to the first Product if the chosen one is gone or hidden
  const slug = products.some((p) => p.fields.slug === chosenSlug)
    ? chosenSlug
    : (products[0]?.fields.slug ?? '');

  const { graph, loading: graphLoading, error: graphError } = useProductGraph(slug, includeArchived, refreshKey);

  const selectProduct = (s: string) => {
    localStorage.setItem(PRODUCT_KEY, s);
    setChosenSlug(s);
  };

  const changeUserId = (id: string) => {
    saveUserId(id);
    setUserId(id);
  };

  const openCreateDialog = useCallback((parent?: Node) => {
    setCreateParent(parent);
    setCreateOpen(true);
  }, []);

  const ctxValue: AppContextValue = {
    userId,
    slug,
    includeArchived,
    graph,
    graphLoading,
    graphError,
    refreshKey,
    refresh,
    openCreateDialog,
  };

  if (!userId) return <UserIdDialog onSubmit={changeUserId} />;

  let notice: ReactNode = null;
  if (productsError != null) {
    notice = <ErrorMessage error={productsError} />;
  } else if (!slug) {
    notice = productsLoaded ? (
      <>
        No Products to show.{' '}
        <button className={styles.linkBtn} onClick={() => setProductDialogOpen(true)}>
          Create a Product
        </button>
        {!includeArchived && ', or turn on "Include archived".'}
      </>
    ) : (
      'Loading Products...'
    );
  }

  return (
    <AppContext.Provider value={ctxValue}>
      <div className={styles.shell}>
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onCreateNode={slug ? () => openCreateDialog() : undefined}
          userId={userId}
          onUserIdChange={changeUserId}
          products={products}
          slug={slug}
          onSelectProduct={selectProduct}
          onCreateProduct={() => setProductDialogOpen(true)}
          includeArchived={includeArchived}
          onIncludeArchivedChange={setIncludeArchived}
        />
        <div className={`${styles.main} ${collapsed ? styles.collapsed : ''}`}>
          <div className={styles.content}>
            {notice ? <div className={styles.notice}>{notice}</div> : <Outlet />}
          </div>
        </div>
      </div>

      {createOpen && (
        <CreateNodeDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          parent={createParent}
          onCreated={refresh}
        />
      )}

      {productDialogOpen && (
        <CreateProductDialog
          open={productDialogOpen}
          onOpenChange={setProductDialogOpen}
          onCreated={(newSlug) => {
            selectProduct(newSlug);
            refresh();
          }}
        />
      )}
    </AppContext.Provider>
  );
}
