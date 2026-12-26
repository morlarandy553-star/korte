// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Horarios } from './Horarios';

const { useKorteMock } = vi.hoisted(() => ({ useKorteMock: vi.fn() }));
vi.mock('../context/useKorte', () => ({ useKorte: useKorteMock }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const keys = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const week = () => keys.map((key) => ({ key, label: key, isOpen: true, openTime: '09:00', closeTime: '18:00', breaks: [] }));
let root; let host; let api;
function render() { act(() => root.render(<Horarios />)); }
function click(label) { const node = [...host.querySelectorAll('button')].find((item) => item.textContent.trim() === label || item.getAttribute('aria-label') === label); if (!node) throw new Error(`No se encontró ${label}`); act(() => node.click()); }
function change(label, value) { const node = host.querySelector(`[aria-label="${label}"]`); act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })); node.dispatchEvent(new Event('change', { bubbles: true })); }); }

describe('Horarios: edición y persistencia semanal', () => {
    beforeEach(() => {
        host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
        api = { schedule: week(), rules: { bufferMinutes: 0, isEmergencyPaused: false }, blockedDates: [], integrity: { status: 'healthy', recoverable: true, reason: '' }, replaceSchedule: vi.fn(() => ({ ok: true })), updateBookingRules: vi.fn(() => ({ ok: true })), toggleEmergencyPause: vi.fn(() => ({ ok: true })), addBlockedDate: vi.fn(() => ({ ok: true })), removeBlockedDate: vi.fn(() => ({ ok: true })) };
        useKorteMock.mockReturnValue(api); render();
    });
    afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); vi.restoreAllMocks(); });

    it('mantiene la pausa y la anticipación al retirar los ajustes de margen e intervalo', () => {
        expect(host.textContent).not.toMatch(/Margen entre citas|Margen en reservas familiares|Intervalo de agenda/);
        click('1 hora antes');
        expect(api.updateBookingRules).toHaveBeenCalledWith({ minLeadMinutes: 60 });
        click('Pausar ahora');
        expect(api.toggleEmergencyPause).toHaveBeenCalledOnce();
    });

    it('valida ambos plazos y mantiene el borrador junto al error de persistencia', () => {
        const form = host.querySelector('#booking-management-policy');
        const setMinutes = (id, value) => {
            const input = form.querySelector(`#${id}`);
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
                input.dispatchEvent(new Event('input', { bubbles: true }));
            });
        };
        setMinutes('cancel-lead', '');
        click('Guardar anticipación de autogestión');
        expect(api.updateBookingRules).not.toHaveBeenCalled();
        expect(form.querySelector('[role="alert"]').textContent).toContain('anticipación entera');
        setMinutes('cancel-lead', '25');
        setMinutes('reschedule-lead', '45');
        api.updateBookingRules.mockReturnValueOnce({ ok: false, error: 'No se pudo guardar el almacenamiento.' });
        click('Guardar anticipación de autogestión');
        expect(api.updateBookingRules).toHaveBeenCalledWith({ cancelLeadMinutes: 25, rescheduleLeadMinutes: 45 });
        expect(form.querySelector('[role="alert"]').textContent).toBe('No se pudo guardar el almacenamiento.');
        expect(form.querySelector('#reschedule-lead').value).toBe('45');
        expect(host.textContent).not.toContain('Anticipación de autogestión guardada.');
        click('Guardar anticipación de autogestión');
        expect(form.querySelector('[role="alert"]')).toBeNull();
        expect(host.textContent).toContain('Anticipación de autogestión guardada.');
    });

    it('añade, edita y elimina múltiples descansos sin guardar por cada campo', () => {
        click('+ Añadir descanso'); click('+ Añadir descanso');
        change('Inicio descanso 1, monday', '12:00'); change('Fin descanso 1, monday', '12:30');
        change('Inicio descanso 2, monday', '15:00'); change('Fin descanso 2, monday', '15:30');
        change('Etiqueta descanso 2, monday', 'Pausa');
        expect(api.replaceSchedule).not.toHaveBeenCalled();
        expect(host.querySelectorAll('.day-row:first-of-type [aria-label^="Eliminar descanso"]').length).toBe(2);
        click('Eliminar descanso 1 de monday'); click('Guardar horario');
        const monday = api.replaceSchedule.mock.calls[0][0][0];
        expect(monday.breaks).toHaveLength(1); expect(monday.breaks[0]).toMatchObject({ startTime: '15:00', endTime: '15:30', label: 'Pausa' });
    });
    it('rechaza descansos inválidos mediante el validador del motor y conserva el borrador', () => {
        click('+ Añadir descanso'); change('Inicio descanso 1, monday', '08:00'); change('Fin descanso 1, monday', '08:30');
        api.replaceSchedule.mockReturnValue({ ok: false, code: 'INVALID_SCHEDULE', reason: 'El descanso debe estar dentro de la jornada.' });
        click('Guardar horario');
        expect(host.textContent).toContain('El descanso debe estar dentro de la jornada.');
        expect(host.querySelector('[aria-label="Inicio descanso 1, monday"]').value).toBe('08:00');
    });
    it('conserva cambios ante errores de persistencia y no muestra confirmación', () => {
        change('Apertura monday', '10:00'); api.replaceSchedule.mockReturnValue({ ok: false, code: 'STORAGE_WRITE_FAILED', reason: 'No se pudo guardar.' });
        click('Guardar horario');
        expect(host.textContent).toContain('No se pudo guardar.'); expect(host.textContent).not.toContain('Horario guardado correctamente.');
        expect(host.querySelector('[aria-label="Apertura monday"]').value).toBe('10:00');
    });
    it('muestra todas las citas conflictivas y los días destino de una copia', () => {
        click('Copiar a días activos');
        api.replaceSchedule.mockReturnValue({ ok: false, code: 'APPOINTMENT_CONFLICT', conflicts: [
            { clientName: 'Ana', date: '2027-01-05', startTime: '09:30', dayKey: 'tuesday' },
            { clientName: 'Luis', date: '2027-01-06', startTime: '09:45', dayKey: 'wednesday' },
        ] });
        click('Guardar horario');
        expect(host.textContent).toContain('Ana'); expect(host.textContent).toContain('Luis');
        expect(host.textContent).toContain('destino: tuesday'); expect(host.textContent).toContain('destino: wednesday');
        expect(host.textContent).toContain('Resuelve estas citas confirmadas');
    });
    it('copia a los días activos dentro del borrador y deja la decisión de conflicto al motor al guardar', () => {
        change('Apertura monday', '10:00'); click('Copiar a días activos');
        click('Guardar horario');
        expect(api.replaceSchedule.mock.calls[0][0].every((day) => !day.isOpen || day.openTime === '10:00')).toBe(true);
    });
    it('confirma la recuperación explícita de horario corrupto y preserva el nuevo horario ante rechazo', () => {
        api.integrity = { status: 'schedule-corrupt', recoverable: true, reason: 'Horario inválido.' }; useKorteMock.mockReturnValue(api); render();
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        change('Apertura monday', '10:00'); click('Guardar horario');
        expect(confirmSpy).toHaveBeenCalled(); expect(api.replaceSchedule).toHaveBeenCalled();
        expect(host.textContent).toContain('Horario guardado correctamente.');
    });
    it('no ofrece un reinicio cuando el estado completo es irrecuperable', () => {
        api.integrity = { status: 'corrupt', recoverable: false, reason: 'Datos ilegibles.' }; useKorteMock.mockReturnValue(api); render();
        expect(host.textContent).toContain('No es posible usar los horarios con seguridad.');
        expect(host.querySelector('button')).toBeNull(); expect(api.replaceSchedule).not.toHaveBeenCalled();
    });
});
