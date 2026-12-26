import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client';
import './Login.css';

function mapAuthError(error) {
  const message = String(error?.message || '').toLowerCase();
  if (message.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (message.includes('email not confirmed')) {
    return 'Debes confirmar tu correo electrónico antes de iniciar sesión.';
  }
  if (message.includes('rate limit') || error?.status === 429) {
    return 'Demasiados intentos. Espera un momento antes de volver a intentarlo.';
  }
  return 'No pudimos iniciar sesión. Verifica tus datos e inténtalo de nuevo.';
}

export function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const destination = typeof location.state?.from === 'string' && location.state.from !== ROUTES.LOGIN
    ? location.state.from
    : ROUTES.INICIO;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    let isMounted = true;

    try {
      const supabase = getSupabaseClient();
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (isMounted && data?.session) {
            navigate(destination, { replace: true });
          }
        })
        .catch(() => {});
    } catch {
      // El error de configuración se muestra al enviar el formulario.
    }

    return () => {
      isMounted = false;
    };
  }, [destination, navigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Ingresa tu correo electrónico y contraseña.');
      return;
    }

    if (!isSupabaseConfigured) {
      setError('Supabase no está configurado en este entorno. Revisa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
      return;
    }

    submittingRef.current = true;
    setIsLoading(true);
    setError('');

    try {
      const supabase = getSupabaseClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (authError) {
        setError(mapAuthError(authError));
        return;
      }

      navigate(destination, { replace: true });
    } catch (err) {
      setError(
        err instanceof Error && err.message.startsWith('SEGURIDAD:')
          ? err.message
          : 'No pudimos conectar con el servicio de autenticación. Inténtalo de nuevo.',
      );
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-heading">
        <header className="login-card__header">
          <span className="login-card__brand" translate="no">Korte</span>
          <h1 id="login-heading" className="login-card__title">Iniciar sesión</h1>
          <p className="login-card__subtitle">
            Accede al panel de gestión de tu barbería.
          </p>
        </header>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className="login-field">
            <label htmlFor="login-email" className="login-field__label">
              Correo electrónico
            </label>
            <input
              id="login-email"
              type="email"
              className="login-field__input"
              autoComplete="email"
              required
              disabled={isLoading}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError('');
              }}
            />
          </div>

          <div className="login-field">
            <label htmlFor="login-password" className="login-field__label">
              Contraseña
            </label>
            <input
              id="login-password"
              type="password"
              className="login-field__input"
              autoComplete="current-password"
              required
              disabled={isLoading}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError('');
              }}
            />
          </div>

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="login-submit"
            disabled={isLoading}
            aria-busy={isLoading}
          >
            {isLoading ? 'Iniciando sesión…' : 'Entrar al panel'}
          </button>
        </form>
      </section>
    </main>
  );
}
