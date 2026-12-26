// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { Citas } from './Citas';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';

describe('Citas - menú de WhatsApp e integridad del catálogo', () => {
    let host;
    let root;
    let writeText;

    function mount(services) {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ services, appointments: [], clients: [] })
        );
        act(() => {
            root.render(
                <KorteProvider>
                    <Citas />
                </KorteProvider>
            );
        });
    }

    function clickButton(label) {
        const button = [...host.querySelectorAll('button')].find(
            (item) => item.textContent.trim() === label
        );
        if (!button) throw new Error(`No se encontró el botón: ${label}`);
        act(() => button.click());
    }

    beforeEach(() => {
        localStorage.clear();
        writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        });
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
    });

    it('incluye únicamente servicios activos y el enlace de reservas en el menú de WhatsApp', async () => {
        mount([
            { id: 'act-1', name: 'Corte clásico', price: 500, durationMinutes: 30, isActive: true },
            { id: 'ina-1', name: 'Servicio retirado', price: 999, durationMinutes: 60, isActive: false },
            { id: 'bad-1', name: 'Servicio corrupto', price: -10, durationMinutes: 30, isActive: true },
        ]);

        await act(async () => {
            clickButton('Copiar menú + enlace (WhatsApp)');
        });

        expect(writeText).toHaveBeenCalledTimes(1);
        const message = writeText.mock.calls[0][0];
        expect(message).toContain('Corte clásico');
        expect(message).toContain('/reservar');
        expect(message).not.toContain('Servicio retirado');
        expect(message).not.toContain('Servicio corrupto');
    });

    it('no recupera servicios inactivos cuando no hay servicios activos y avisa al usuario', async () => {
        mount([
            { id: 'ina-1', name: 'Servicio inactivo', price: 500, durationMinutes: 30, isActive: false },
        ]);

        await act(async () => {
            clickButton('Copiar menú + enlace (WhatsApp)');
        });

        expect(writeText).not.toHaveBeenCalled();
        expect(host.querySelector('[role="alert"]').textContent).toContain(
            'No hay servicios activos disponibles para compartir en WhatsApp.'
        );
        expect(host.textContent).not.toContain('Servicio inactivo');
    });
});
