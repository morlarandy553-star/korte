import { NavLink } from 'react-router-dom';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS, ROUTES } from '../../constants/routes';
import { AppIcon } from '../icons/AppIcon';
import './Sidebar.css';

export default function Sidebar() {
    return (
        <aside className="sidebar" aria-label="NavegaciÃ³n principal">
            <div className="sidebar__brand">
                <NavLink to={ROUTES.INICIO} className="sidebar__brand-link">
                    <span className="sidebar__logo-mark" aria-hidden="true" />
                    <span className="sidebar__logo-text">Korte</span>
                </NavLink>
            </div>

            <nav className="sidebar__nav">
                <ul className="sidebar__list">
                    {PRIMARY_NAV_ITEMS.map((item) => (
                        <li key={item.path} className="sidebar__item">
                            <NavLink
                                to={item.path}
                                className={({ isActive }) =>
                                    `sidebar__link${isActive ? ' sidebar__link--active' : ''}`
                                }
                            >
                                <AppIcon name={item.icon} size={18} className="sidebar__icon" />
                                <span className="sidebar__label">{item.label}</span>
                            </NavLink>
                        </li>
                    ))}
                </ul>

                <div className="sidebar__footer">
                    <ul className="sidebar__list">
                        {SECONDARY_NAV_ITEMS.map((item) => (
                            <li key={item.path} className="sidebar__item">
                                <NavLink
                                    to={item.path}
                                    className={({ isActive }) =>
                                        `sidebar__link${isActive ? ' sidebar__link--active' : ''}`
                                    }
                                >
                                    <AppIcon name={item.icon} size={18} className="sidebar__icon" />
                                    <span className="sidebar__label">{item.label}</span>
                                </NavLink>
                            </li>
                        ))}
                    </ul>
                </div>
            </nav>
        </aside>
    );
}
