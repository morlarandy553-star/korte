export const ROUTES = {
  ROOT: '/',
  HOME: '/', // Temporal hasta la Tarea 6, donde '/' redirigirá a ROUTES.INICIO.
  INICIO: '/inicio',
  CITAS: '/citas',
  CALENDARIO: '/calendario',
  CLIENTES: '/clientes',
  SERVICIOS: '/servicios',
  HORARIOS: '/horarios',
  ESTADISTICAS: '/estadisticas',
  CONFIGURACION: '/configuracion',
  DESIGN_SYSTEM: '/sistema-diseno',
};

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
    key: 'citas',
    path: ROUTES.CITAS,
    label: 'Citas',
    icon: 'appointments',
    title: 'Citas',
    description: 'Gestión individual de reservas, confirmaciones y estados.',
  },
  {
    key: 'calendario',
    path: ROUTES.CALENDARIO,
    label: 'Calendario',
    icon: 'calendar',
    title: 'Calendario',
    description: 'Distribución temporal de tu agenda por día y semana.',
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

/**
 * Devuelve los metadatos del módulo asociado a una ruta dada.
 * La ruta técnica /sistema-diseno solo se resuelve en desarrollo (import.meta.env.DEV).
 */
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
