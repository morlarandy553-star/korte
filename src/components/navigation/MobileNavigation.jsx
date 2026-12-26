import { matchPath, NavLink, useLocation } from 'react-router-dom';
import { ALL_NAV_ITEMS } from '../../constants/routes';
import { AppIcon } from '../icons/AppIcon';
import { ThemeSwitcher } from '../ui/ThemeSwitcher';
import { PanelButton } from './PanelButton';
import './MobileNavigation.css';

const destinations = ALL_NAV_ITEMS.slice(0, 3);
const moreItems = ALL_NAV_ITEMS.slice(3);

export default function MobileNavigation() {
  const location = useLocation();
  const inMore = moreItems.some(({ path }) => matchPath(path, location.pathname));

  return (
    <nav className="mobile-nav" aria-label="Navegación principal">
      {destinations.map(({ path, icon, label }) => (
        <NavLink key={path} to={path} className="mobile-nav__item" end>
          <AppIcon name={icon} size={22} />
          {label}
        </NavLink>
      ))}
      <PanelButton
        key={location.key}
        title="Más"
        className="mobile-nav__item"
        current={inMore}
        icon="more"
      >
        <div className="mobile-nav__links">
          {moreItems.map(({ path, icon, label }) => (
            <NavLink key={path} to={path} className="nav-link" end>
              <AppIcon name={icon} size={22} />
              {label}
              <AppIcon name="chevronRight" size={18} className="mobile-nav__chevron" />
            </NavLink>
          ))}
        </div>
        <section className="mobile-nav__appearance" aria-label="Apariencia">
          <h3>Apariencia</h3>
          <ThemeSwitcher />
        </section>
      </PanelButton>
    </nav>
  );
}
