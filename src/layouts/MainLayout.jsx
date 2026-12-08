import { useCallback, useId, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/navigation/Sidebar';
import MobileNavigation from '../components/navigation/MobileNavigation';
import { AppIcon } from '../components/icons/AppIcon';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher';
import './MainLayout.css';

export function MainLayout() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuId = useId();
  const menuButtonRef = useRef(null);

  const closeMenu = useCallback(({ restoreFocus = false } = {}) => {
    setIsMenuOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        menuButtonRef.current?.focus();
      });
    }
  }, []);

  const toggleMenu = () => {
    setIsMenuOpen((previous) => !previous);
  };

  return (
    <div className="app-shell">
      <Sidebar />

      <div className="app-shell__content">
        <header className="app-header">
          <div className="app-header__inner">
            <div className="app-header__mobile-brand">
              <div className="app-brand">
                <span className="app-brand-mark" aria-hidden="true" />
                <span>Korte</span>
              </div>

              <button
                ref={menuButtonRef}
                type="button"
                className="app-header__menu-button"
                aria-label={isMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
                aria-expanded={isMenuOpen}
                aria-controls={menuId}
                onClick={toggleMenu}
              >
                <AppIcon
                  name={isMenuOpen ? 'close' : 'menu'}
                  size={20}
                />
              </button>

              <MobileNavigation
                id={menuId}
                isOpen={isMenuOpen}
                onClose={closeMenu}
              />
            </div>

            <div className="app-header__actions">
              <ThemeSwitcher />
            </div>
          </div>
        </header>

        <main className="app-main">
          <div className="app-main__content">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
