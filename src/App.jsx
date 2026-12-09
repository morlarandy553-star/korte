import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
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
import { Reservar } from './pages/Reservar';
import { DesignSystem } from './pages/DesignSystem';
import { NotFound } from './pages/NotFound';

export default function App() {
  return (
    <KorteProvider>
      <BrowserRouter>
        <Routes>
          <Route path={ROUTES.RESERVAR} element={<Reservar />} />

          <Route element={<MainLayout />}>
            <Route path={ROUTES.ROOT} element={<Navigate to={ROUTES.INICIO} replace />} />
            <Route path={ROUTES.INICIO} element={<Inicio />} />
            <Route path={ROUTES.CITAS} element={<Citas />} />
            <Route path={ROUTES.CALENDARIO} element={<Calendario />} />
            <Route path={ROUTES.CLIENTES} element={<Clientes />} />
            <Route path={ROUTES.SERVICIOS} element={<Servicios />} />
            <Route path={ROUTES.HORARIOS} element={<Horarios />} />
            <Route path={ROUTES.ESTADISTICAS} element={<Estadisticas />} />
            <Route path={ROUTES.CONFIGURACION} element={<Configuracion />} />

            {import.meta.env.DEV && (
              <Route path={ROUTES.DESIGN_SYSTEM} element={<DesignSystem />} />
            )}

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </KorteProvider>
  );
}
