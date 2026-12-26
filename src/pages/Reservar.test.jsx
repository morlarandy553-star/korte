// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Reservar } from './Reservar';

const { useKorteMock } = vi.hoisted(() => ({ useKorteMock: vi.fn() }));
vi.mock('../context/useKorte', () => ({ useKorte: useKorteMock }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('Reservar: corrupción y persistencia de cita', () => {
    let root; let host; let api;
    beforeEach(() => {
        host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
        api = { shop: { name: 'Korte', whatsappPhone: '' }, activeServices: [{ id: 'cut', name: 'Corte', description: '', price: 500, durationMinutes: 30 }], rules: { isEmergencyPaused: false }, integrity: { status: 'schedule-corrupt' }, getSlotsForDate: vi.fn(() => ({ slots: [], code: 'INVALID_SCHEDULE', reason: 'detalle interno' })), createPublicAppointment: vi.fn(() => ({ ok: false, error: 'storage details' })) };
        useKorteMock.mockReturnValue(api); act(() => root.render(<Reservar />));
    });
    afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); vi.restoreAllMocks(); });

    it('impide ofrecer horarios y oculta detalles internos cuando el horario es inválido', () => {
        expect(host.textContent).toContain('Las reservas no están disponibles temporalmente.');
        expect(host.textContent).not.toContain('detalle interno');
        expect(host.querySelector('[role="radiogroup"][aria-label="Horarios disponibles"]')).toBeNull();
    });

    it('informa cuando no hay servicios activos y deshabilita la confirmación', () => {
        useKorteMock.mockReturnValue({
            ...api,
            activeServices: [],
            integrity: { status: 'healthy' },
        });
        act(() => root.render(<Reservar />));
        expect(host.textContent).toContain('No hay servicios disponibles en este momento.');
        expect(host.querySelector('.reservar-slots-empty').textContent).toBe('No hay servicios disponibles en este momento.');
        expect(host.querySelector('button[type="submit"]').disabled).toBe(true);
    });

    it('muestra estados de carga y error sin exponer detalles técnicos', () => {
        act(() => root.render(<Reservar isLoading />));
        expect(host.querySelector('[role="status"]').textContent).toContain('Cargando perfil de la barbería');

        act(() => root.render(<Reservar loadError="SQL stack trace secret" />));
        expect(host.querySelector('[role="alert"]').textContent).toContain('No pudimos cargar este perfil');
        expect(host.textContent).not.toContain('SQL stack trace secret');
    });

    it('resuelve /reservar/:slug, muestra solo datos autorizados y excluye información privada', () => {
        useKorteMock.mockReturnValue({
            ...api,
            shop: {
                name: 'Barbería Elite',
                slug: 'barberia-elite',
                description: 'Degradados y barba.',
                whatsappPhone: '+18095550144',
                address: 'Av. España #20',
                logoUrl: 'https://cdn.ejemplo.com/logo.png',
                photos: [{ url: 'https://cdn.ejemplo.com/local.jpg', alt: 'Salón' }],
                internalNotes: 'Nota privada del dueño',
            },
            services: [
                { id: 'cut', name: 'Corte clásico', description: 'Tijera y navaja', price: 500, durationMinutes: 30, isActive: true },
                { id: 'old', name: 'Servicio inactivo', description: '', price: 999, durationMinutes: 60, isActive: false },
            ],
            schedule: [
                {
                    key: 'monday',
                    label: 'Lunes',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '19:00',
                    breaks: [{ id: 'b1', startTime: '12:00', endTime: '13:00', label: 'Almuerzo privado' }],
                },
            ],
            clients: [{ id: 'cli-1', name: 'Cliente Secreto', phone: '+18095559999', notes: 'Privada' }],
            appointments: [{ id: 'appt-1', clientName: 'Otro Cliente', notes: 'Cita privada' }],
            integrity: { status: 'healthy' },
            getSlotsForDate: vi.fn(() => ({ slots: ['10:00'], reason: '' })),
        });

        act(() => {
            root.render(
                <MemoryRouter initialEntries={['/reservar/barberia-elite']}>
                    <Routes>
                        <Route path="/reservar/:slug" element={<Reservar />} />
                    </Routes>
                </MemoryRouter>
            );
        });

        expect(host.textContent).toContain('Barbería Elite');
        expect(host.textContent).toContain('Degradados y barba.');
        expect(host.textContent).toContain('Av. España #20');
        expect(host.textContent).toContain('(809) 555-0144');
        expect(host.textContent).toContain('Corte clásico');
        expect(host.textContent).toContain('09:00 - 19:00 (Pausa: 12:00 - 13:00)');
        expect(host.querySelector('img[alt="Logo de Barbería Elite"]')).not.toBeNull();
        expect(host.querySelector('img[alt="Salón"]')).not.toBeNull();

        expect(host.textContent).not.toContain('Servicio inactivo');
        expect(host.textContent).not.toContain('Cliente Secreto');
        expect(host.textContent).not.toContain('Otro Cliente');
        expect(host.textContent).not.toContain('Nota privada del dueño');
        expect(host.textContent).not.toContain('Almuerzo privado');
    });

    it('gestiona slugs inexistentes e inválidos sin generar negocios ficticios', () => {
        useKorteMock.mockReturnValue({
            ...api,
            shop: { name: 'Barbería Real', slug: 'barberia-real', whatsappPhone: '+18095550100' },
            integrity: { status: 'healthy' },
        });

        act(() => {
            root.render(
                <MemoryRouter key="missing" initialEntries={['/reservar/no-existe']}>
                    <Routes>
                        <Route path="/reservar/:slug" element={<Reservar />} />
                    </Routes>
                </MemoryRouter>
            );
        });
        expect(host.querySelector('[role="alert"]').textContent).toContain('Barbería no encontrada');
        expect(host.querySelector('.reservar-form')).toBeNull();
        expect(host.textContent).not.toContain('Barbería Real');

        act(() => {
            root.render(
                <MemoryRouter key="invalid" initialEntries={['/reservar/Slug_Invalido']}>
                    <Routes>
                        <Route path="/reservar/:slug" element={<Reservar />} />
                    </Routes>
                </MemoryRouter>
            );
        });
        expect(host.querySelector('[role="alert"]').textContent).toContain('Enlace de reservas no válido');
        expect(host.querySelector('.reservar-form')).toBeNull();
    });

    it('identifica la confirmación local como demostración al agendar', () => {
        useKorteMock.mockReturnValue({
            ...api,
            shop: { name: 'Korte Demo', slug: 'korte-demo', whatsappPhone: '+18095550100' },
            integrity: { status: 'healthy' },
            getSlotsForDate: vi.fn(() => ({ slots: ['10:00'], reason: '' })),
            createPublicAppointment: vi.fn(() => ({
                ok: true,
                appointment: {
                    id: 'a1',
                    serviceName: 'Corte',
                    date: '2026-12-22',
                    startTime: '10:00',
                    durationMinutes: 30,
                    price: 500,
                    clientName: 'Juan Pérez',
                    clientPhone: '+18095550123',
                },
            })),
        });

        act(() => root.render(<Reservar />));
        act(() => host.querySelector('.reservar-slot').click());

        const setInput = (selector, value) => {
            const el = host.querySelector(selector);
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            act(() => {
                setter.call(el, value);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            });
        };
        setInput('#pub-client-name', 'Juan Pérez');
        setInput('#pub-client-phone', '8095550123');

        act(() => {
            host.querySelector('.reservar-form').dispatchEvent(
                new Event('submit', { bubbles: true, cancelable: true })
            );
        });

        expect(host.querySelector('.reservar-receipt')).not.toBeNull();
        expect(host.textContent).toContain('Confirmación de demostración');
        expect(host.textContent).toContain('localStorage');
    });
});
