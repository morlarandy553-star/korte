import { validateShopSlug } from '../utils/shopProfile';

export const ROUTES = {
  ROOT: '/',
  HOME: '/',
  LOGIN: '/login',
  INICIO: '/inicio',
  CITAS: '/citas',
  CITAS_VERIFICAR: '/citas/verificar/:id',
  CALENDARIO: '/calendario',
  CLIENTES: '/clientes',
  SERVICIOS: '/servicios',
  HORARIOS: '/horarios',
  ESTADISTICAS: '/estadisticas',
  CONFIGURACION: '/configuracion',
  RESERVAR: '/reservar',
  RESERVAR_BY_SLUG: '/reservar/:slug',
  GESTIONAR_RESERVA: '/gestionar-reserva',
  DESIGN_SYSTEM: '/sistema-diseno',
};

export function getBookingPath(slug) {
  const check = validateShopSlug(slug, { required: true });
  return check.valid ? `${ROUTES.RESERVAR}/${check.slug}` : ROUTES.RESERVAR;
}

export function buildBookingUrl(origin, slug) {
  const safeOrigin = typeof origin === 'string' ? origin.replace(/\/+$/, '') : '';
  return `${safeOrigin}${getBookingPath(slug)}`;
}

export const PRIMARY_NAV_ITEMS = [
  {
    key: 'inicio',
    path: ROUTES.INICIO,
    label: 'Inicio',
    icon: 'home',
    title: 'Inicio',
    description: 'Resumen general y orientación inicial de tu espacio de trabajo.',
  },
  {
    key: 'calendario',
    path: ROUTES.CALENDARIO,
    label: 'Agenda',
    icon: 'calendar',
    title: 'Agenda',
    description: 'Distribución temporal de tu agenda por día y semana.',
  },
  {
    key: 'citas',
    path: ROUTES.CITAS,
    label: 'Reservas',
    icon: 'bookings',
    title: 'Reservas',
    description: 'Gestión individual de reservas, confirmaciones y estados.',
  },
  {
    key: 'clientes',
    path: ROUTES.CLIENTES,
    label: 'Clientes',
    icon: 'clients',
    title: 'Clientes',
    description: 'Directorio de clientes y seguimiento de visitas.',
  },
  {
    key: 'servicios',
    path: ROUTES.SERVICIOS,
    label: 'Servicios',
    icon: 'services',
    title: 'Servicios',
    description: 'Catálogo de cortes, duración estimada y precios.',
  },
  {
    key: 'horarios',
    path: ROUTES.HORARIOS,
    label: 'Horarios',
    icon: 'schedule',
    title: 'Horarios',
    description: 'Días laborales, bloques de atención y pausas.',
  },
  {
    key: 'estadisticas',
    path: ROUTES.ESTADISTICAS,
    label: 'Estadísticas',
    icon: 'stats',
    title: 'Estadísticas',
    description: 'Métricas operativas y resumen de actividad del negocio.',
  },
];

export const SECONDARY_NAV_ITEMS = [
  {
    key: 'configuracion',
    path: ROUTES.CONFIGURACION,
    label: 'Configuración',
    icon: 'settings',
    title: 'Configuración',
    description: 'Ajustes generales de tu perfil y preferencias del panel.',
  },
];

export const ALL_NAV_ITEMS = [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS];

const DESIGN_SYSTEM_META = {
  key: 'design-system',
  path: ROUTES.DESIGN_SYSTEM,
  label: 'Sistema de diseño',
  title: 'Sistema de diseño',
  description: 'Vista técnica de verificación de fundamentos visuales.',
};

export function getRouteMeta(pathname) {
  const navMatch = ALL_NAV_ITEMS.find((item) => item.path === pathname);
  if (navMatch) {
    return navMatch;
  }

  if (import.meta.env.DEV && pathname === ROUTES.DESIGN_SYSTEM) {
    return DESIGN_SYSTEM_META;
  }

  return null;
}
