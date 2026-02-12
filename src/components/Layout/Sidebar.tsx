import { NavLink } from 'react-router';
import {
  Network,
  Table2,
  Columns3,
  Activity,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import styles from './Sidebar.module.css';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCreateNode: () => void;
}

const navItems = [
  { to: '/', label: 'Graph', icon: Network },
  { to: '/table', label: 'Table', icon: Table2 },
  { to: '/kanban', label: 'Kanban', icon: Columns3 },
  { to: '/activity', label: 'Activity', icon: Activity },
];

export function Sidebar({ collapsed, onToggleCollapse, onCreateNode }: SidebarProps) {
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

      <div className={styles.actions}>
        <button className={styles.createBtn} title="Create node" onClick={onCreateNode}>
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
