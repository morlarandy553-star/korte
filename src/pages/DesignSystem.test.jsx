// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import App from '../App';
import { ROUTES } from '../constants/routes';

const { mountBusiness } = vi.hoisted(() => ({ mountBusiness: vi.fn() }));
vi.mock('../context/KorteContext', () => ({ KorteProvider: mountBusiness }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it('aísla la ruta de desarrollo y permite probar temas y acciones sin persistencia', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const initialUrl = window.location.href;
  const originalTheme = document.documentElement.dataset.theme;
  const writeStorage = vi.spyOn(Storage.prototype, 'setItem');
  try {
    window.history.replaceState(null, '', ROUTES.DESIGN_SYSTEM);
    await act(async () => root.render(<App />));
    await act(async () => { await vi.dynamicImportSettled(); });
    const preview = host.querySelector('.ds-page');
    expect(mountBusiness).not.toHaveBeenCalled();
    expect(preview.dataset.theme).toBe(originalTheme);
    const select = preview.querySelector('.ds-theme select');
    for (const [selection, expected] of [['dark', 'dark'], ['light', 'light'], ['panel', originalTheme]]) {
      act(() => {
        select.value = selection;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(preview.dataset.theme).toBe(expected);
      expect(document.documentElement.dataset.theme).toBe(originalTheme);
    }
    act(() => preview.querySelector('button.ui-button--primary').click());
    expect(preview.querySelector('#ds-buttons + .ds-row + [role="status"]').textContent).toBe('Ejemplo guardado.');
    act(() => preview.querySelector('.ui-empty-state button').click());
    expect(document.activeElement.id).toBe('ds-agenda-sample');
    act(() => preview.querySelector(`a[href="${ROUTES.INICIO}"]`).click());
    expect(window.location.pathname).toBe(ROUTES.INICIO);
    expect(host.querySelector('.ds-page')).toBeNull();
    expect(mountBusiness).toHaveBeenCalled();
    expect(writeStorage).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    host.remove();
    window.history.replaceState(null, '', initialUrl);
    writeStorage.mockRestore();
  }
});
