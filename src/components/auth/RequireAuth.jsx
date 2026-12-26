import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../../constants/routes';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase/client';

export function RequireAuth() {
  const location = useLocation();
  const [session, setSession] = useState(() => (isSupabaseConfigured ? undefined : null));

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return undefined;
    }

    let isMounted = true;
    let subscription = null;

    try {
      const supabase = getSupabaseClient();
      supabase.auth
        .getSession()
        .then(({ data, error }) => {
          if (!isMounted) return;
          setSession(error ? null : (data?.session ?? null));
        })
        .catch(() => {
          if (isMounted) setSession(null);
        });

      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (isMounted) {
          setSession(nextSession ?? null);
        }
      });
      subscription = data?.subscription ?? null;
    } catch {
      Promise.resolve().then(() => {
        if (isMounted) setSession(null);
      });
    }

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  if (session === undefined) {
    return (
      <main className="login-shell">
        <p role="status" aria-live="polite">
          Verificando sesión…
        </p>
      </main>
    );
  }

  if (!session) {
    return <Navigate to={ROUTES.LOGIN} replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
