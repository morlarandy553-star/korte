import { Outlet } from 'react-router-dom';

export function MainLayout() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-container">
          <span className="app-brand">Korte</span>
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
