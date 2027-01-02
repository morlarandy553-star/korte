import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './components/auth/RequireAuth';
import { ROUTES } from './constants/routes';
import { KorteProvider } from './context/KorteContext';
import { MainLayout } from './layouts/MainLayout';
import { Inicio } from './pages/Inicio';
import { Citas } from './pages/Citas';
import { Calendario } from './pages/Calendario';
import { Clientes } from './pages/Clientes';
import { Servicios } from './pages/Servicios';
import { Horarios } from './pages/Horarios';
import { Estadisticas } from './pages/Estadisticas';
import { Configuracion } from './pages/Configuracion';
import { Login } from './pages/Login';
import { Reservar } from './pages/Reservar';
import { GestionarReserva } from './pages/GestionarReserva';
import { VerificarCita } from './pages/VerificarCita';
import { NotFound } from './pages/NotFound';

const DesignSystem = import.meta.env.DEV ? lazy(() => import('./pages/DesignSystem')) : null;

function BusinessRoutes() {
  return <KorteProvider><Outlet /></KorteProvider>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {import.meta.env.DEV && (
          <Route path={ROUTES.DESIGN_SYSTEM} element={
            <Suspense fallback={<p role="status">Cargando sistema de diseño…</p>}>
              <DesignSystem />
            </Suspense>
          } />
        )}

        <Route path={ROUTES.LOGIN} element={<Login />} />

        <Route element={<BusinessRoutes />}>
          <Route path={ROUTES.RESERVAR} element={<Reservar />} />
          <Route path={ROUTES.RESERVAR_BY_SLUG} element={<Reservar />} />
          <Route path={ROUTES.GESTIONAR_RESERVA} element={<GestionarReserva />} />

          <Route element={<RequireAuth />}>
            <Route element={<MainLayout />}>
              <Route path={ROUTES.ROOT} element={<Navigate to={ROUTES.INICIO} replace />} />
              <Route path={ROUTES.INICIO} element={<Inicio />} />
              <Route path={ROUTES.CITAS} element={<Citas />} />
              <Route path={ROUTES.CITAS_VERIFICAR} element={<VerificarCita />} />
              <Route path={ROUTES.CALENDARIO} element={<Calendario />} />
              <Route path={ROUTES.CLIENTES} element={<Clientes />} />
              <Route path={ROUTES.SERVICIOS} element={<Servicios />} />
              <Route path={ROUTES.HORARIOS} element={<Horarios />} />
              <Route path={ROUTES.ESTADISTICAS} element={<Estadisticas />} />
              <Route path={ROUTES.CONFIGURACION} element={<Configuracion />} />

              <Route path="*" element={<NotFound />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
