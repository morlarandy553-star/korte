// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { useKorte } from '../context/useKorte';
import { WEEKDAY_KEYS } from '../utils/availability';
import { Inicio } from './Inicio';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const key = 'korte_app_state_v1';
const date = '2027-01-04';
const phone = '+18095550142';
const stored = () => JSON.parse(localStorage.getItem(key));
let root;
let host;
let context;
const find = (selector) => host.querySelector(selector);
const create = () => find('button[aria-label="Nueva cita"]');
const submit = () => find('[type="submit"]');

function Fixture() {
    const value = useKorte();
    useEffect(() => { context = value; }, [value]);
    return <Inicio />;
}

function change(selector, value) {
    const field = find(selector);
    act(() => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
        field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    });
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-04T09:05:00-04:00'));
    localStorage.setItem(key, JSON.stringify({
        schedule: WEEKDAY_KEYS.map((day) => ({
            key: day, label: day, isOpen: true, openTime: '09:00', closeTime: '18:00',
            breaks: [{ id: day, startTime: '11:00', endTime: '12:00' }],
        })),
        rules: { minLeadMinutes: 10 },
        clients: [{ id: 'a', name: 'Ana Pérez', phone }, { id: 'b', name: 'Luis Pérez', phone }],
        services: [
            { id: 'full', name: 'Corte completo', durationMinutes: 60, price: 700, isActive: true },
            { id: 'short', name: 'Barba', durationMinutes: 25, price: 350.25, isActive: true },
            { id: 'off', name: 'Inactivo', durationMinutes: 15, price: 200, isActive: false },
        ],
        appointments: [{
            id: 'old', date, startTime: '10:00', clientId: null, clientName: 'Cliente anterior',
            serviceId: 'full', serviceName: 'Histórico', price: 500, durationMinutes: 30, status: 'confirmed', bufferMinutes: 5,
        }],
    }));
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root.render(<MemoryRouter><KorteProvider><Fixture /></KorteProvider></MemoryRouter>));
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    localStorage.clear();
    vi.useRealTimers();
});

it('abre el formulario por la acción accesible, conserva el foco durante el reloj y lo devuelve al cerrar', () => {
    expect(create().closest('.inicio-actions').querySelector('[aria-label="Copiar enlace de reservas"]')).toBeTruthy();
    act(() => create().click());
    act(() => vi.advanceTimersByTime(0));
    expect(find('[role="dialog"]').getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(find('#appt-client-name'));
    act(() => find('#appt-client-phone').focus());
    act(() => vi.advanceTimersByTime(15001));
    expect(document.activeElement).toBe(find('#appt-client-phone'));
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(find('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(create());
    expect(stored().appointments).toHaveLength(1);
});

it('usa horarios reales y guarda una sola vez con ficha compartida, incluso al reintentar tras fallo local', () => {
    expect(find('.inicio-availability summary').textContent).toContain('9:30 a. m.');
    expect(find('.inicio-availability li').textContent).toBe('9:30 a. m. · Barba');
    act(() => create().click());
    expect(find('#appt-service input[data-service-id="off"]')).toBeNull();
    expect(find('#appt-start-time option[value="09:30"]')).toBeNull();
    act(() => find('#appt-service input[data-service-id="full"]').click());
    act(() => find('#appt-service input[data-service-id="short"]').click());
    for (const time of ['09:00', '10:00', '10:30', '11:00', '11:30']) {
        expect(find(`#appt-start-time option[value="${time}"]`)).toBeNull();
    }
    expect(find('#appt-start-time option[value="09:30"]').textContent).toBe('9:30 a. m.');
    change('#appt-start-time', '09:30');
    change('#appt-client-phone', phone);
    change('#appt-client-name', 'Luis Pérez');
    expect(submit().disabled).toBe(true);
    act(() => host.querySelectorAll('fieldset button')[1].click());
    expect(submit().disabled).toBe(false);
    const before = stored();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('Fallo de escritura'); });
    act(() => submit().click());
    expect(stored()).toEqual(before);
    expect(find('[role="dialog"] [role="alert"]').textContent).toContain('Fallo de escritura');
    expect(find('#appt-client-name').value).toBe('Luis Pérez');
    expect(find('#appt-start-time').value).toBe('09:30');
    expect(find('.inicio-confirmation').textContent).toBe('');
    expect(find('.inicio-hero').textContent).toContain('Cliente anterior');
    act(() => submit().click());
    expect(find('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(create());
    expect(stored().clients).toHaveLength(2);
    expect(stored().appointments).toHaveLength(2);
    expect(stored().appointments[0]).toMatchObject({
        clientId: 'b', date, startTime: '09:30', serviceId: 'short', serviceName: 'Barba', price: 350.25,
        durationMinutes: 25, bufferMinutes: 0, source: 'panel', status: 'confirmed',
    });
    expect(find('.inicio-hero summary').textContent).toContain('Luis Pérez');
    expect(find('.inicio-totals').textContent).toContain('RD$850.25');
    expect(find('.inicio-availability summary').textContent).toContain('12:00 p. m.');
});

it('permite elegir fecha, exige aceptar cambios de tarifa y revalida que la hora no haya pasado al guardar', () => {
    act(() => create().click());
    change('#appt-client-name', 'Cliente nuevo');
    change('#appt-client-phone', '8095550199');
    change('#appt-date', '2027-01-05');
    change('#appt-start-time', '09:30');
    act(() => { expect(context.updateService('full', { price: 800 }).ok).toBe(true); });
    expect(submit().disabled).toBe(true);
    const accept = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Aceptar condiciones actualizadas');
    act(() => accept.click());
    expect(submit().disabled).toBe(false);
    vi.setSystemTime(new Date('2027-01-05T09:31:00-04:00'));
    act(() => submit().click());
    expect(find('#appt-start-time-error')).toBeTruthy();
    expect(find('#appt-client-name').value).toBe('Cliente nuevo');
    expect(stored().appointments).toHaveLength(1);
    expect(stored().clients).toHaveLength(2);
    change('#appt-start-time', '12:00');
    act(() => submit().click());
    expect(stored().appointments[0]).toMatchObject({ date: '2027-01-05', startTime: '12:00', price: 800 });
    expect(stored().clients).toHaveLength(3);
});
