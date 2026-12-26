// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { Clientes } from './Clientes';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';
const existingClient = { id: 'cliente-1', name: 'José Méndez', phone: '8095550123', visitsCount: 5 };

describe('Identidad en el directorio de Clientes', () => {
    let host;
    let root;

    function click(label) {
        const button = [...host.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
        act(() => button.click());
    }

    function setInput(id, value) {
        const input = host.querySelector(`#${id}`);
        act(() => {
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }

    beforeEach(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ clients: [existingClient] }));
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() => root.render(<KorteProvider><Clientes /></KorteProvider>));
        click('+ Nuevo cliente');
    });

    afterEach(() => {
        vi.restoreAllMocks();
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
    });

    it('avisa sobre un duplicado y permite abrir la ficha existente de manera explícita', () => {
        setInput('client-name', 'Jose Mendez');
        setInput('client-phone', '+1 (809) 555-0123');
        expect(host.querySelector('.client-modal h2').textContent).toBe('Nuevo cliente');
        expect(host.querySelector('.client-modal').textContent).toContain('Posible duplicado');
        click('Abrir ficha de José Méndez');
        expect(host.querySelector('.client-modal h2').textContent).toBe('Editar cliente');
        expect(host.querySelector('#client-visits').value).toBe('5');
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).clients).toEqual([existingClient]);
    });

    it('conserva la ficha nueva tras fallar el guardado y permite reintentar con el mismo teléfono', () => {
        setInput('client-name', 'Daniel');
        setInput('client-phone', '(809) 555-0123');
        setInput('client-contact-name', 'José Méndez');
        const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Sin espacio'); });
        click('Registrar cliente');
        expect(host.querySelector('.client-modal [role="alert"]').textContent).toBe('Sin espacio');
        expect(host.querySelector('#client-name').value).toBe('Daniel');
        expect(host.querySelector('#client-phone').value).toBe('(809) 555-0123');
        expect(host.querySelector('#client-contact-name').value).toBe('José Méndez');
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).clients).toEqual([existingClient]);

        save.mockRestore();
        click('Registrar cliente');
        expect(host.querySelector('.client-modal')).toBeNull();
        const { clients } = JSON.parse(localStorage.getItem(STORAGE_KEY));
        expect(clients[0]).toMatchObject({ name: 'Daniel', contactName: 'José Méndez', phone: '+18095550123', visitsCount: 0 });
        expect(clients[0].id).not.toBe(existingClient.id);
        expect(clients[1]).toEqual(existingClient);
    });

    it('busca también por nombre de contacto para teléfonos compartidos', () => {
        setInput('client-name', 'Daniel');
        setInput('client-phone', '(809) 555-0123');
        setInput('client-contact-name', 'María Rodríguez');
        click('Registrar cliente');

        const search = host.querySelector('input[type="search"]');
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'maria');
            search.dispatchEvent(new Event('input', { bubbles: true }));
        });
        expect(host.textContent).toContain('Daniel');
        expect(host.textContent).not.toContain('José Méndez');
    });

    it('conserva la edición y muestra error al fallar persistencia o al vaciar visitas', () => {
        click('Cancelar');
        click('Editar');
        setInput('client-visits', '');
        click('Guardar cambios');
        expect(host.querySelector('#client-visits-error').textContent).toContain('entero mayor o igual a 0');

        setInput('client-visits', '6');
        setInput('client-notes', 'Fade bajo');
        const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Error al guardar cambios');
        });
        click('Guardar cambios');
        expect(host.querySelector('.client-modal')).not.toBeNull();
        expect(host.querySelector('.client-modal [role="alert"]').textContent).toBe('Error al guardar cambios');
        expect(host.querySelector('#client-notes').value).toBe('Fade bajo');
        save.mockRestore();
    });

    it('bloquea eliminar cliente con citas y restablece el botón de confirmación', () => {
        const appointment = {
            id: 'appt-1',
            clientId: existingClient.id,
            clientName: existingClient.name,
            clientPhone: '+18095550123',
            serviceId: 'srv-1',
            serviceName: 'Corte',
            price: 500,
            durationMinutes: 30,
            date: '2026-12-10',
            startTime: '10:00',
            status: 'completed',
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ clients: [existingClient], appointments: [appointment] }));
        act(() => root.unmount());
        root = createRoot(host);
        act(() => root.render(<KorteProvider><Clientes /></KorteProvider>));

        click('Eliminar');
        click('¿Confirmar?');
        expect(host.querySelector('[role="alert"]').textContent).toContain('citas vinculadas');
        expect(host.querySelector('button[aria-label="Eliminar a José Méndez"]').textContent).toBe('Eliminar');
    });
});
