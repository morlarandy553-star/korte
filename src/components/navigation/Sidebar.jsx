import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../../constants/routes';
import { AppIcon } from '../icons/AppIcon';
import { AppearanceButton } from './PanelButton';
import './Sidebar.css';

const STORAGE_KEY = 'korte_sidebar_collapsed';

function readCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function SidebarLink({ item }) {
  return (
    <NavLink to={item.path} className="nav-link" aria-label={item.label} end>
      <AppIcon name={item.icon} size={22} />
      <span>{item.label}</span>
    </NavLink>
  );
}

export default function Sidebar({ desktop }) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [tooltipHidden, setTooltipHidden] = useState(false);
  const compact = !desktop || collapsed;
  const toggleLabel = collapsed ? 'Expandir menú' : 'Plegar menú';

  function toggleSidebar() {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(STORAGE_KEY, String(!collapsed));
    } catch {
      // La preferencia sigue vigente en memoria si el navegador impide guardarla.
    }
  }

  return (
    <nav
      className="sidebar"
      aria-label="Navegación principal"
      data-mode={desktop ? (collapsed ? 'compact' : 'expanded') : 'tablet'}
      data-tooltip-hidden={tooltipHidden}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setTooltipHidden(true);
      }}
      onFocus={() => setTooltipHidden(false)}
      onPointerOver={() => setTooltipHidden(false)}
    >
      <div className="sidebar__brand">
        <span translate="no">{compact ? 'K' : 'Korte'}</span>
        {desktop && (
          <button
            type="button"
            className="nav-link sidebar__toggle"
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            onClick={toggleSidebar}
          >
            <AppIcon name="panel" />
            <span>{toggleLabel}</span>
          </button>
        )}
      </div>
      {PRIMARY_NAV_ITEMS.map((item) => <SidebarLink key={item.path} item={item} />)}
      <div className="sidebar__footer">
        <AppearanceButton className="nav-link" />
        {SECONDARY_NAV_ITEMS.map((item) => <SidebarLink key={item.path} item={item} />)}
      </div>
    </nav>
  );
}
