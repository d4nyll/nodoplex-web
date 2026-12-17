import { NavLink } from 'react-router';
import {
  Network,
  Axis3d,
  Table2,
  Columns3,
  Activity,
  FileSearch,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { shortTitle, type Node } from '../../api/client';
import { OperationsWidget } from './OperationsWidget';
import styles from './Sidebar.module.css';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  // Absent while no Product is selected
  onCreateNode?: () => void;
  userId: string;
  onUserIdChange: (userId: string) => void;
  products: Node[];
  slug: string;
  onSelectProduct: (slug: string) => void;
  onCreateProduct: () => void;
  includeArchived: boolean;
  onIncludeArchivedChange: (includeArchived: boolean) => void;
}

const navItems = [
  { to: '/', label: '2D Graph', icon: Network },
  { to: '/3d', label: '3D Graph', icon: Axis3d },
  { to: '/table', label: 'Table', icon: Table2 },
  { to: '/kanban', label: 'Kanban', icon: Columns3 },
  { to: '/activity', label: 'Activity', icon: Activity },
  { to: '/reads', label: 'Reads by ID', icon: FileSearch },
];

export function Sidebar({
  collapsed,
  onToggleCollapse,
  onCreateNode,
  userId,
  onUserIdChange,
  products,
  slug,
  onSelectProduct,
  onCreateProduct,
  includeArchived,
  onIncludeArchivedChange,
}: SidebarProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`}>
      <div className={styles.header}>
        <span className={styles.logo}>Nodoplex</span>
        <button
          className={styles.collapseBtn}
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>

      <div className={styles.settings}>
        <label className={styles.settingLabel}>
          User ID
          {/* Commit on blur, so each keystroke doesn't read the Products again */}
          <input
            key={userId}
            className={styles.settingInput}
            defaultValue={userId}
            placeholder="e.g. alice"
            onBlur={(e) => e.target.value !== userId && onUserIdChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>

        <label className={styles.settingLabel}>
          Product
          <div className={styles.productRow}>
            <select
              className={styles.settingInput}
              value={slug}
              onChange={(e) => onSelectProduct(e.target.value)}
              disabled={products.length === 0}
            >
              {products.length === 0 && <option value="">No Products</option>}
              {products.map((p) => (
                <option key={p.id} value={p.fields.slug}>
                  {shortTitle(p.fields.title)} ({p.fields.slug}){p.archived ? ' [archived]' : ''}
                </option>
              ))}
            </select>
            <button
              className={styles.iconBtn}
              title="Create a Product"
              onClick={onCreateProduct}
              disabled={!userId}
            >
              <Plus size={16} />
            </button>
          </div>
        </label>

        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => onIncludeArchivedChange(e.target.checked)}
          />
          Include archived
        </label>
      </div>

      <div className={styles.actions}>
        <button
          className={styles.createBtn}
          title="Create Nodes"
          onClick={onCreateNode}
          disabled={!onCreateNode}
        >
          <Plus size={16} />
          <span>Create Node</span>
        </button>
      </div>

      <nav className={styles.nav}>
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `${styles.navLink} ${isActive ? styles.active : ''}`
            }
            title={label}
          >
            <Icon className={styles.navIcon} size={20} />
            <span className={styles.navLabel}>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className={styles.operations}>
        <OperationsWidget />
      </div>

      <div className={styles.footer}>
        <button
          className={styles.themeBtn}
          onClick={toggleTheme}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </div>
    </aside>
  );
}
