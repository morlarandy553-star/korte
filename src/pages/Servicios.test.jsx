// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { Servicios } from './Servicios';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';

const baseServices = [
    {
        id: 'srv-cut',
        name: 'Corte adultos',
        description: 'Fade o clásico',
        price: 500,
        durationMinutes: 30,
        isActive: true,
    },
    {
        id: 'srv-beard',
        name: 'Barba',
        description: 'Perfilado',
        price: 300,
        durationMinutes: 20,
        isActive: true,
    },
];

describe('Servicios - integridad del catálogo y persistencia', () => {
    let host;
    let root;

    function mount(state = {}) {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ services: baseServices, appointments: [], ...state })
        );
        act(() => {
            root.render(
                <KorteProvider>
                    <Servicios />
                </KorteProvider>
            );
        });
    }

    function clickButton(label) {
        const button = [...host.querySelectorAll('button')].find(
            (item) => item.textContent.trim() === label || item.getAttribute('aria-label') === label
        );
        if (!button) throw new Error(`No se encontró el botón: ${label}`);
        act(() => button.click());
    }

    function setInput(id, value) {
        const input = host.querySelector(`#${id}`);
        if (!input) throw new Error(`No se encontró el campo: ${id}`);
        const prototype = Object.getPrototypeOf(input);
        act(() => {
            Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }

    beforeEach(() => {
        localStorage.clear();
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

    it('impide guardar un servicio inválido y mantiene el formulario abierto', () => {
        mount();
        const before = localStorage.getItem(STORAGE_KEY);
        clickButton('+ Nuevo servicio');
        setInput('service-name', 'Corte adultos');
        setInput('service-price', '0');
        setInput('service-duration', '3');
        clickButton('Crear servicio');

        expect(host.querySelector('.service-modal')).not.toBeNull();
        expect(host.querySelector('#service-name-error').textContent).toContain('Ya existe un servicio');
        expect(host.querySelector('#service-price-error').textContent).toContain('RD$1 y RD$100,000');
        expect(host.querySelector('#service-duration-error').textContent).toContain('5 y 240 minutos');
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    });

    it('conserva el formulario y muestra el error cuando falla el guardado al crear o editar', () => {
        mount();
        const before = localStorage.getItem(STORAGE_KEY);
        clickButton('+ Nuevo servicio');
        setInput('service-name', 'Cejas');
        setInput('service-description', 'Perfilado');
        setInput('service-price', '150.50');
        setInput('service-duration', '15');

        const writeFail = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Cuota llena');
        });
        clickButton('Crear servicio');

        expect(host.querySelector('.service-modal')).not.toBeNull();
        expect(host.querySelector('.service-modal [role="alert"]').textContent).toBe('Cuota llena');
        expect(host.querySelector('#service-name').value).toBe('Cejas');
        expect(host.querySelector('#service-price').value).toBe('150.50');
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);

        writeFail.mockRestore();
        clickButton('Crear servicio');
        expect(host.querySelector('.service-modal')).toBeNull();
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)).services;
        expect(saved[0]).toMatchObject({ name: 'Cejas', price: 150.5, durationMinutes: 15, isActive: true });

        clickButton('Editar Cejas');
        setInput('service-price', '200');
        const editFail = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Error al actualizar');
        });
        clickButton('Guardar cambios');
        expect(host.querySelector('.service-modal')).not.toBeNull();
        expect(host.querySelector('.service-modal [role="alert"]').textContent).toBe('Error al actualizar');
        expect(host.querySelector('#service-price').value).toBe('200');
        editFail.mockRestore();
    });

    it('muestra error al fallar la desactivación sin alterar el catálogo', () => {
        mount();
        const before = localStorage.getItem(STORAGE_KEY);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Sin permisos');
        });
        clickButton('Desactivar Barba');
        expect(host.querySelector('[role="alert"]').textContent).toBe('Sin permisos');
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    });

    it('impide activar un servicio inactivo con datos corruptos', () => {
        mount({
            services: [
                ...baseServices,
                { id: 'srv-corrupt', name: 'Viejo', price: -50, durationMinutes: 30, isActive: false },
            ],
        });
        clickButton('Activar Viejo');
        expect(host.querySelector('[role="alert"]').textContent).toContain('No se puede activar un servicio con datos inválidos');
        const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY)).services.find((s) => s.id === 'srv-corrupt');
        expect(persisted.isActive).toBe(false);
    });

    it('prefiere desactivar servicios con historial y bloquea borrado destructivo', () => {
        const historicalAppointment = {
            id: 'appt-1',
            serviceId: 'srv-cut',
            serviceName: 'Corte adultos',
            price: 400,
            durationMinutes: 25,
            date: '2026-12-10',
            startTime: '10:00',
            status: 'completed',
            clientId: null,
        };
        mount({ appointments: [historicalAppointment] });

        const cutCard = host.querySelector('article[aria-label="Servicio Corte adultos"]');
        const beardCard = host.querySelector('article[aria-label="Servicio Barba"]');
        const historyBtn = [...cutCard.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Con historial');
        expect(historyBtn).toBeDefined();
        expect(historyBtn.disabled).toBe(true);
        expect(beardCard.querySelector('button[aria-label="Eliminar Barba"]')).not.toBeNull();

        clickButton('Editar Corte adultos');
        setInput('service-name', 'Corte VIP');
        setInput('service-price', '700');
        setInput('service-duration', '45');
        clickButton('Guardar cambios');
        clickButton('Desactivar Corte VIP');

        const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY));
        expect(persisted.appointments).toEqual([historicalAppointment]);
        expect(persisted.services.find((s) => s.id === 'srv-cut')).toMatchObject({
            id: 'srv-cut',
            name: 'Corte VIP',
            price: 700,
            durationMinutes: 45,
            isActive: false,
        });
    });

    it('bloquea borrado destructivo cuando el historial no se puede verificar', () => {
        mount({ appointments: [null] });
        const cutCard = host.querySelector('article[aria-label="Servicio Corte adultos"]');
        const btn = [...cutCard.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Historial sin verificar');
        expect(btn).toBeDefined();
        expect(btn.disabled).toBe(true);
    });
});
