import { Outlet } from 'react-router-dom';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher';

export function MainLayout() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-container app-header-inner">
          <div className="app-brand">
            <span className="app-brand-mark" aria-hidden="true" />
            <span>Korte</span>
          </div>
          <ThemeSwitcher />
        </div>
      </header>

      <main className="app-main">
        <div className="app-container">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
