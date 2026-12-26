// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => ({
  hasSession: true,
}));

vi.mock('../lib/supabase/client', () => ({
  isSupabaseConfigured: true,
  assertPublicSupabaseKey: vi.fn(),
  getSupabaseClient: () => ({
    auth: {
      getSession: () => Promise.resolve({
        data: { session: authMock.hasSession ? { user: { id: 'barber-1' } } : null },
        error: null,
      }),
      onAuthStateChange: (callback) => {
        callback('INITIAL_SESSION', authMock.hasSession ? { user: { id: 'barber-1' } } : null);
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      signInWithPassword: vi.fn(),
    },
    rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
  }),
}));

import App from '../App';
import { THEME_STORAGE_KEY } from '../hooks/useTheme';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const preference = 'korte_sidebar_collapsed';
let root;
let host;
let viewport;
let queries;
let originalUrl;

async function mount(path, width = 390) {
  window.history.replaceState(null, '', path);
  viewport = width;
  await act(async () => {
    root.render(<App />);
  });
}

function click(element) {
  act(() => element.click());
}

function resize(width) {
  act(() => {
    viewport = width;
    for (const media of queries.values()) {
      media.dispatchEvent(new Event('change'));
    }
  });
}

function press(key, shiftKey = false) {
  act(() => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
      key, shiftKey, bubbles: true, cancelable: true,
    }));
  });
}

function find(selector) {
  return host.querySelector(selector);
}

beforeEach(() => {
  authMock.hasSession = true;
  originalUrl = window.location.href;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  localStorage.clear();
  queries = new Map();
  vi.stubGlobal('matchMedia', (query) => {
    if (!queries.has(query)) {
      const media = new EventTarget();
      Object.defineProperty(media, 'matches', {
        get: () => viewport >= Number(query.match(/min-width: (\d+)rem/)?.[1]) * 16,
      });
      queries.set(query, media);
    }
    return queries.get(query);
  });
  // jsdom no implementa el ciclo modal nativo.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value: vi.fn(function () { this.open = true; }) },
    close: { configurable: true, value: vi.fn(function () { this.open = false; }) },
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.history.replaceState(null, '', originalUrl);
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('navega con cuatro destinos móviles, conserva /calendario y lleva el foco al contenido', async () => {
  await mount('/inicio');
  expect(host.querySelectorAll('nav')).toHaveLength(1);
  expect([...find('nav').children].map((item) => item.textContent)).toEqual(['Inicio', 'Agenda', 'Reservas', 'Más']);
  expect(find('nav [aria-current="page"]').textContent).toBe('Inicio');
  expect(find('a[href="#contenido"]')).toBeTruthy();
  expect(find('.theme-switcher')).toBeNull();
  click(find('nav a[href="/calendario"]'));
  expect(window.location.pathname).toBe('/calendario');
  expect(find('h1').textContent).toBe('Agenda');
  expect(document.activeElement).toBe(find('main'));
  expect(find('nav [aria-current="page"]').textContent).toBe('Agenda');
  click(find('nav a[href="/citas"]'));
  expect(window.location.pathname).toBe('/citas');
  expect(find('nav [aria-current="page"]').textContent).toBe('Reservas');
  expect(find('h1').textContent).toBe('Reservas');
  expect(find('button[aria-label="Nueva cita"]')).toBeTruthy();
});

it('Inicio abre Nueva cita directamente y conserva el acceso principal a Reservas sin duplicarlo', async () => {
  await mount('/inicio', 414);
  expect(find('main a[href="/citas"]')).toBeNull();
  expect(find('nav a[href="/citas"]').textContent).toBe('Reservas');
  const create = find('main button[aria-label="Nueva cita"]');
  click(create);
  expect(window.location.pathname).toBe('/inicio');
  expect(find('[role="dialog"]').textContent).toContain('Nueva cita');
  click(find('[aria-label="Cerrar formulario de cita"]'));
  expect(document.activeElement).toBe(create);
  click(find('nav a[href="/citas"]'));
  expect(window.location.pathname).toBe('/citas');
  click(find('button[aria-label="Nueva cita"]'));
  expect(find('[role="dialog"]').textContent).toContain('Nueva cita');
});

it('identifica Reservas y distingue su icono de Agenda al cruzar ambos límites de navegación', async () => {
  await mount('/citas', 320);
  const calendar = find('nav a[href="/calendario"] svg').innerHTML;
  const clipboard = find('nav a[href="/citas"] svg').innerHTML;
  expect(clipboard).not.toBe(calendar);

  for (const width of [320, 360, 390, 414, 430, 767, 768, 769, 820, 1024, 1032, 1199, 1200, 1201, 1280, 1440, 767]) {
    resize(width);
    expect(host.querySelectorAll('nav')).toHaveLength(1);
    const current = find('nav [aria-current="page"]');
    expect(current.getAttribute('href')).toBe('/citas');
    expect(current.textContent).toBe('Reservas');
    expect(current.querySelector('svg').innerHTML).toBe(clipboard);
    expect(find('nav a[href="/calendario"] svg').innerHTML).toBe(calendar);
    if (width < 768) {
      expect(find('.mobile-nav')).toBeTruthy();
    } else {
      expect(find('nav').dataset.mode).toBe(width < 1200 ? 'tablet' : 'expanded');
      expect(current.getAttribute('aria-label')).toBe('Reservas');
    }
  }
});

it('Más conserva cinco enlaces con chevrons decorativos fuera del recorrido de teclado', async () => {
  await mount('/inicio');
  click(find('[aria-label="Más"]'));
  const links = host.querySelectorAll('dialog a');
  expect(links).toHaveLength(5);
  for (const link of links) {
    const chevron = link.querySelector('.mobile-nav__chevron');
    expect(chevron.getAttribute('aria-hidden')).toBe('true');
    expect(chevron.getAttribute('focusable')).toBe('false');
    expect(link.querySelector('button, [tabindex]')).toBeNull();
  }
  act(() => links[1].querySelector('.mobile-nav__chevron').dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true }),
  ));
  expect(window.location.pathname).toBe('/servicios');
  expect(find('dialog')).toBeNull();
});

it('Más abre un diálogo con nombre, recorre el foco en ambos sentidos y restaura el foco al cerrar', async () => {
  await mount('/clientes', 320);
  const trigger = find('button[aria-label="Más"]');
  expect(trigger.getAttribute('aria-current')).toBe('true');
  click(trigger);
  const dialog = find('dialog[open]');
  expect(dialog.showModal).toHaveBeenCalledOnce();
  expect(trigger.getAttribute('aria-controls')).toBe(dialog.id);
  expect(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe('Más');
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect([...dialog.querySelectorAll('a')].map((link) => link.textContent))
    .toEqual(['Clientes', 'Servicios', 'Horarios', 'Estadísticas', 'Configuración']);
  expect(find('dialog [aria-current="page"]').textContent).toBe('Clientes');
  const close = find('[aria-label="Cerrar Más"]');
  expect(document.activeElement).toBe(close);
  press('Tab', true);
  expect(document.activeElement).toBe(find('[aria-label="Sistema"]'));
  press('Tab');
  expect(document.activeElement).toBe(close);
  press('Escape');
  expect(find('dialog')).toBeNull();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);
  click(trigger);
  click(find('dialog[open]'));
  expect(document.activeElement).toBe(trigger);
  click(trigger);
  click(find('[aria-label="Cerrar Más"]'));
  expect(find('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  click(trigger);
  act(() => find('dialog').dispatchEvent(new Event('cancel', { cancelable: true })));
  expect(find('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  click(trigger);
  click(find('dialog [aria-current="page"]'));
  expect(find('dialog')).toBeNull();
  expect(document.activeElement).toBe(find('main'));
});

it('cierra Más al navegar y conserva el tema entre Más y Configuración', async () => {
  await mount('/inicio');
  click(find('[aria-label="Más"]'));
  click(find('[aria-label="Oscuro"]'));
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  click(find('dialog a[href="/configuracion"]'));
  expect(find('dialog')).toBeNull();
  expect(document.activeElement).toBe(find('main'));
  expect(find('nav [aria-current="true"]').textContent).toBe('Más');
  click(find('.page-header [aria-label="Apariencia"]'));
  expect(find('dialog [aria-pressed="true"]').textContent).toBe('Oscuro');
  click(find('dialog [aria-label="Claro"]'));
  expect(document.documentElement.dataset.theme).toBe('light');
  click(find('dialog [aria-label="Sistema"]'));
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
  press('Escape');
  expect(document.activeElement).toBe(find('.page-header [aria-label="Apariencia"]'));
});

it('al cambiar de ancho cierra el panel móvil, conserva el formulario y evita duplicar la navegación', async () => {
  await mount('/configuracion', 360);
  const field = find('#shop-name');
  click(find('[aria-label="Más"]'));
  for (const width of [768, 820, 1024, 1280, 430]) {
    resize(width);
    expect(find('dialog')).toBeNull();
    expect(host.querySelectorAll('nav')).toHaveLength(1);
    expect(find('#shop-name')).toBe(field);
    if (width === 430) expect(find('nav.mobile-nav')).toBeTruthy();
    else expect(find('nav').dataset.mode).toBe(width === 1280 ? 'expanded' : 'tablet');
  }
});

it('recuerda el modo compacto e identifica los iconos al volver al escritorio', async () => {
  await mount('/servicios', 1440);
  const original = localStorage.getItem('korte_app_state_v1');
  expect(find('.sidebar__brand').textContent).toContain('Korte');
  click(find('[aria-label="Plegar menú"]'));
  expect(find('nav').dataset.mode).toBe('compact');
  expect(find('[aria-label="Expandir menú"]').getAttribute('aria-expanded')).toBe('false');
  expect(localStorage.getItem(preference)).toBe('true');
  expect(localStorage.getItem('korte_app_state_v1')).toBe(original);
  act(() => root.unmount());
  root = createRoot(host);
  await mount('/servicios', 1280);
  expect(find('nav').dataset.mode).toBe('compact');
  expect(find('.sidebar__brand > span').textContent).toBe('K');
  expect(find('nav a[href="/citas"] span').textContent).toBe('Reservas');
  expect(find('nav [aria-current="page"]').getAttribute('aria-label')).toBe('Servicios');
  for (const link of host.querySelectorAll('nav a')) {
    expect(link.getAttribute('aria-label')).toBe(link.textContent);
    expect(link.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
  }
  act(() => find('nav a').focus());
  press('Escape');
  expect(find('nav').dataset.tooltipHidden).toBe('true');
  act(() => find('nav a[href="/calendario"]').focus());
  expect(find('nav').dataset.tooltipHidden).toBe('false');
  click(find('nav [aria-label="Apariencia"]'));
  expect(find('dialog .theme-switcher')).toBeTruthy();
  press('Escape');
  click(find('[aria-label="Expandir menú"]'));
  expect(localStorage.getItem(preference)).toBe('false');
});

it('tolera fallos de lectura y escritura de la preferencia lateral', async () => {
  for (const method of ['getItem', 'setItem']) {
    const original = Storage.prototype[method];
    vi.spyOn(Storage.prototype, method).mockImplementation(function (key, ...args) {
      if (key === preference) throw new DOMException('Acceso denegado', 'SecurityError');
      return original.call(this, key, ...args);
    });
  }
  await mount('/clientes', 1280);
  click(find('[aria-label="Plegar menú"]'));
  click(find('nav a[href="/horarios"]'));
  expect(find('nav').dataset.mode).toBe('compact');
  expect(find('h1').textContent).toBe('Horarios');
});

it.each(['/reservar', '/reservar/casa-norte', '/gestionar-reserva#simulado'])(
  'mantiene %s fuera del panel administrativo',
  async (path) => {
    await mount(path);
    expect(find('main.reservar-container')).toBeTruthy();
    expect(find('.app-shell, .sidebar, .mobile-nav, .theme-switcher')).toBeNull();
  },
);

it('redirige rutas privadas a /login cuando no hay sesión activa', async () => {
  authMock.hasSession = false;
  await mount('/inicio');
  expect(window.location.pathname).toBe('/login');
  expect(find('#login-heading').textContent).toBe('Iniciar sesión');
});
