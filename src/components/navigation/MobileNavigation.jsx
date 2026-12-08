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
    const panelRef = useRef(null);

    useEffect(() => {
        if (previousPathname.current !== pathname) {
            previousPathname.current = pathname;
            onClose();
        }
    }, [pathname, onClose]);

    useEffect(() => {
        if (!isOpen) return undefined;

        const panel = panelRef.current;
        const focusableElements = panel
            ? Array.from(
                panel.querySelectorAll(
                    'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
                )
            )
            : [];

        focusableElements[0]?.focus();

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onClose({ restoreFocus: true });
                return;
            }

            if (event.key === 'Tab' && focusableElements.length > 0) {
                const firstElement = focusableElements[0];
                const lastElement = focusableElements[focusableElements.length - 1];

                if (event.shiftKey && document.activeElement === firstElement) {
                    event.preventDefault();
                    lastElement.focus();
                } else if (!event.shiftKey && document.activeElement === lastElement) {
                    event.preventDefault();
                    firstElement.focus();
                }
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
                onClick={() => onClose({ restoreFocus: true })}
                aria-label="Cerrar menú de navegación"
                tabIndex={-1}
            />

            <nav
                ref={panelRef}
                id={id}
                className="mobile-nav__panel"
                aria-label="Navegación móvil"
            >
                <div className="mobile-nav__section">
                    <span className="mobile-nav__section-label">MENÚ</span>

                    <ul className="mobile-nav__list">
                        {PRIMARY_NAV_ITEMS.map((item) => (
                            <li key={item.key} className="mobile-nav__item">
                                <NavLink
                                    to={item.path}
                                    end
                                    onClick={() => onClose()}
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
                                    onClick={() => onClose()}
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
