
import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
    PRIMARY_NAV_ITEMS,
    SECONDARY_NAV_ITEMS,
} from '../../constants/routes';
import { AppIcon } from '../icons/AppIcon';
import './MobileNavigation.css';

export default function MobileNavigation({ id, isOpen, onClose }) {
    const { pathname } = useLocation();
    const previousPathname = useRef(pathname);

    useEffect(() => {
        if (previousPathname.current !== pathname) {
            previousPathname.current = pathname;
            onClose();
        }
    }, [pathname, onClose]);

    useEffect(() => {
        if (!isOpen) return undefined;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div className="mobile-nav">
            <button
                type="button"
                className="mobile-nav__backdrop"
                onClick={onClose}
                aria-label="Cerrar menú de navegación"
                tabIndex={-1}
            />

            <nav
                id={id}
                className="mobile-nav__panel"
                aria-label="Navegación móvil"
                aria-labelledby={undefined}
            >
                <div className="mobile-nav__section">
                    <span className="mobile-nav__section-label">MENÚ</span>

                    <ul className="mobile-nav__list">
                        {PRIMARY_NAV_ITEMS.map((item) => (
                            <li key={item.key} className="mobile-nav__item">
                                <NavLink
                                    to={item.path}
                                    end
                                    onClick={onClose}
                                    className={({ isActive }) =>
                                        `mobile-nav__link${isActive ? ' mobile-nav__link--active' : ''}`
                                    }
                                >
                                    <AppIcon name={item.icon} size={18} className="mobile-nav__icon" />
                                    <span>{item.label}</span>
                                </NavLink>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="mobile-nav__footer">
                    <ul className="mobile-nav__list">
                        {SECONDARY_NAV_ITEMS.map((item) => (
                            <li key={item.key} className="mobile-nav__item">
                                <NavLink
                                    to={item.path}
                                    end
                                    onClick={onClose}
                                    className={({ isActive }) =>
                                        `mobile-nav__link${isActive ? ' mobile-nav__link--active' : ''}`
                                    }
                                >
                                    <AppIcon name={item.icon} size={18} className="mobile-nav__icon" />
                                    <span>{item.label}</span>
                                </NavLink>
                            </li>
                        ))}
                    </ul>
                </div>
            </nav>
        </div>
    );
}
