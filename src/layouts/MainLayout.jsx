import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../components/navigation/Sidebar';
import MobileNavigation from '../components/navigation/MobileNavigation';
import { NotificationCenter } from '../components/navigation/NotificationCenter';
import { useTheme } from '../hooks/useTheme';
import './MainLayout.css';

function useMediaQuery(query) {
  const [media] = useState(() => window.matchMedia?.(query));
  const [matches, setMatches] = useState(() => media?.matches ?? false);

  useEffect(() => {
    if (!media) return;
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, [media]);

  return matches;
}

export function MainLayout() {
  const wide = useMediaQuery('(min-width: 48rem)');
  const desktop = useMediaQuery('(min-width: 75rem)');
  const { key, hash } = useLocation();
  const previousKey = useRef(key);
  const main = useRef(null);
  // Mantener la sincronización con el sistema incluso con Apariencia cerrado.
  useTheme();

  useLayoutEffect(() => {
    if (previousKey.current !== key && !hash) {
      main.current.focus({ preventScroll: true });
      main.current.scrollIntoView?.({ block: 'start' });
    }
    previousKey.current = key;
  }, [key, hash]);

  return (
    <div className="app-shell">
      <a className="app-skip" href="#contenido">Saltar al contenido</a>
      {wide ? <Sidebar desktop={desktop} /> : <MobileNavigation />}
      <main id="contenido" className="app-main" ref={main} tabIndex={-1}>
        <NotificationCenter />
        <div className="app-main__content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
