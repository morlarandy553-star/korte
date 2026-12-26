// @vitest-environment jsdom
import React, { act, useContext, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { KorteContext } from '../context/korteContextStore';
import { FAMILY_BUFFER_MODES } from '../utils/availability';
import { Calendario } from './Calendario';
import { Citas } from './Citas';
import { Inicio } from './Inicio';
import { Reservar } from './Reservar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';
const MONDAY = '2027-01-04';
const { AFTER_GROUP, BETWEEN_MEMBERS } = FAMILY_BUFFER_MODES;
const BASE_RULES = { isEmergencyPaused: false, emergencyNote: '', bufferMinutes: 0, minLeadMinutes: 0, slotStepMinutes: 30 };
const WEEK = [
    { key: 'monday', label: 'Lunes', isOpen: true, openTime: '09:00', closeTime: '17:00', breaks: [{ id: 'b1', startTime: '12:30', endTime: '13:30', label: 'Almuerzo privado' }] },
    { key: 'tuesday', label: 'Martes', isOpen: true, openTime: '09:00', closeTime: '17:00', breaks: [] },
    { key: 'wednesday', label: 'Miércoles', isOpen: true, openTime: '09:00', closeTime: '17:00', breaks: [] },
    { key: 'thursday', label: 'Jueves', isOpen: true, openTime: '09:00', closeTime: '17:00', breaks: [] },
    { key: 'friday', label: 'Viernes', isOpen: true, openTime: '09:00', closeTime: '17:00', breaks: [] },
    { key: 'saturday', label: 'Sábado', isOpen: false, openTime: '09:00', closeTime: '17:00', breaks: [] },
    { key: 'sunday', label: 'Domingo', isOpen: false, openTime: '09:00', closeTime: '17:00', breaks: [] },
];

const SERVICES = [
    { id: 'cut-30', name: 'Corte adultos', description: 'Fade', price: 500, durationMinutes: 30, isActive: true },
    { id: 'beard-20', name: 'Arreglo de barba', description: 'Navaja', price: 300, durationMinutes: 20, isActive: true },
    { id: 'combo-45', name: 'Corte + Barba', description: 'Completo', price: 750, durationMinutes: 45, isActive: true },
];

function Observer({ onRender }) {
    const ctx = useContext(KorteContext);
    useEffect(() => {
        onRender(ctx);
    });
    return null;
}

describe('Reservas familiares A6.2: atomicidad, validación y panel administrativo', () => {
    let host;
    let root;
    let latest;

    function seed(overrides = {}) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            shop: { name: 'Korte RD', slug: 'korte-rd', whatsappPhone: '+18095550100' },
            schedule: WEEK,
            services: SERVICES,
            rules: BASE_RULES,
            blockedDates: [],
            clients: [{ id: 'cli-1', name: 'Cliente Previo', phone: '+18095550199', visitsCount: 3, lastVisit: '2026-12-20', notes: 'Privado' }],
            appointments: [],
            ...overrides,
        }));
    }

    function mount(node) {
        act(() => {
            root.render(
                <KorteProvider>
                    <Observer onRender={(ctx) => { latest = ctx; }} />
                    <MemoryRouter>{node}</MemoryRouter>
                </KorteProvider>
            );
        });
    }

    function memberPayload(namesAndServices) {
        return namesAndServices.map(([clientName, srv]) => ({
            clientName,
            serviceId: srv.id,
            serviceName: srv.name,
            serviceDescription: srv.description,
            price: srv.price,
            durationMinutes: srv.durationMinutes,
        }));
    }

    function bookGroup(members, startTime = '10:00') {
        let result;
        act(() => {
            result = latest.createPublicBookingGroup({
                date: MONDAY, startTime, clientPhone: '8095550199', members: memberPayload(members),
            });
        });
        return result;
    }

    function historicalGroup(members, bufferMinutes, bookingGroupBufferMode = AFTER_GROUP) {
        return members.map(([clientName, service, startTime], index) => ({
            ...memberPayload([[clientName, service]])[0],
            id: `old-${index}`, date: MONDAY, startTime, status: 'confirmed',
            clientId: null, source: 'whatsapp_link', createdAt: '2027-01-02T15:00:00.000Z',
            bufferMinutes, bookingGroupBufferMode, bookingGroupId: 'old-group',
            bookingGroupIndex: index + 1, bookingGroupSize: members.length,
            bookingGroupOriginalSlot: { date: MONDAY, startTime },
        }));
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2027-01-03T10:00:00-04:00'));
        localStorage.clear();
        latest = null;
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
    });

    it.each([2, 3, 4, 5])('persiste atómicamente una reserva familiar para %i personas sin duplicar clientes', (count) => {
        seed();
        mount(null);

        const entries = Array.from({ length: count }, (_, idx) => [
            `Integrante ${idx + 1}`,
            SERVICES[idx % SERVICES.length],
        ]);
        const beforeClients = latest.clients;

        let result;
        act(() => {
            result = latest.createPublicBookingGroup({
                submissionId: `sub-${count}`,
                date: MONDAY,
                startTime: '09:00',
                clientPhone: '8095550199',
                contactName: 'Padre Responsable',
                notes: 'Llegamos juntos',
                members: memberPayload(entries),
            });
        });

        expect(result.ok).toBe(true);
        expect(result.appointments).toHaveLength(count);
        expect(result.bookingGroupId).toBeTruthy();

        const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY));
        expect(persisted.appointments).toHaveLength(count);
        expect(persisted.clients).toEqual(beforeClients);

        const groupIds = new Set(persisted.appointments.map((a) => a.bookingGroupId));
        expect(groupIds.size).toBe(1);
        expect(persisted.appointments.map((a) => a.bookingGroupIndex)).toEqual(
            Array.from({ length: count }, (_, idx) => idx + 1)
        );
        expect(persisted.appointments.every((a) => a.bookingGroupSize === count && a.clientId === null)).toBe(true);
    });

    it('rechaza todo el grupo si su identificador coincide con el de una reserva existente', () => {
        seed();
        mount(null);

        const payload = {
            date: MONDAY,
            startTime: '09:00',
            clientPhone: '8095550100',
            members: memberPayload([['Ana', SERVICES[0]], ['Luis', SERVICES[1]]]),
        };
        let original;
        act(() => { original = latest.createPublicBookingGroup(payload); });
        expect(original.ok).toBe(true);
        const beforeRaw = localStorage.getItem(STORAGE_KEY);

        vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(original.bookingGroupId);
        let duplicate;
        act(() => { duplicate = latest.createPublicBookingGroup({ ...payload, startTime: '10:00' }); });

        expect(duplicate).toMatchObject({ ok: false, code: 'BOOKING_UNAVAILABLE' });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(beforeRaw);
        expect(latest.appointments).toEqual(original.appointments);
    });

    it('rechaza grupos de más de 5 personas y previene envíos duplicados', () => {
        seed();
        mount(null);

        const sixMembers = Array.from({ length: 6 }, (_, idx) => [`P${idx + 1}`, SERVICES[0]]);
        let tooMany;
        act(() => {
            tooMany = latest.createPublicBookingGroup({
                submissionId: 'sub-6',
                date: MONDAY,
                startTime: '09:00',
                clientPhone: '8095550100',
                members: memberPayload(sixMembers),
            });
        });
        expect(tooMany).toMatchObject({ ok: false, code: 'GROUP_SIZE_EXCEEDED' });
        expect(latest.appointments).toHaveLength(0);

        const payload = {
            submissionId: 'sub-unique-1',
            date: MONDAY,
            startTime: '09:00',
            clientPhone: '8095550100',
            members: memberPayload([['Ana', SERVICES[0]], ['Luis', SERVICES[1]]]),
        };
        let first;
        let duplicate;
        act(() => { first = latest.createPublicBookingGroup(payload); });
        act(() => { duplicate = latest.createPublicBookingGroup(payload); });
        expect(first.ok).toBe(true);
        expect(duplicate).toMatchObject({ ok: false, code: 'DUPLICATE_SUBMISSION' });
        expect(latest.appointments).toHaveLength(2);
    });

    it('rechaza todo el grupo si un servicio cambia de precio/duración, se desactiva o pierde disponibilidad', () => {
        seed();
        mount(null);

        // Precio cambiado en el segundo integrante
        let changedPrice;
        act(() => {
            changedPrice = latest.createPublicBookingGroup({
                date: MONDAY,
                startTime: '09:00',
                clientPhone: '8095550100',
                members: [
                    ...memberPayload([['Carlos', SERVICES[0]]]),
                    { ...memberPayload([['Pedro', SERVICES[1]]])[0], price: 250 },
                ],
            });
        });
        expect(changedPrice).toMatchObject({ ok: false, code: 'SERVICE_TERMS_CHANGED', memberIndex: 1 });
        expect(latest.appointments).toHaveLength(0);

        // Servicio desactivado durante la reserva
        act(() => { latest.toggleServiceActive('beard-20'); });
        let inactive;
        act(() => {
            inactive = latest.createPublicBookingGroup({
                date: MONDAY,
                startTime: '09:00',
                clientPhone: '8095550100',
                members: memberPayload([['Carlos', SERVICES[0]], ['Pedro', SERVICES[1]]]),
            });
        });
        expect(inactive).toMatchObject({ ok: false, code: 'SERVICE_UNAVAILABLE', memberIndex: 1 });
        expect(latest.appointments).toHaveLength(0);

        // Pérdida de disponibilidad por cita intermedia antes de confirmar
        act(() => { latest.toggleServiceActive('beard-20'); });
        act(() => {
            latest.createAppointment({
                clientName: 'Ocupante',
                clientPhone: '8095550188',
                createNewClient: true,
                serviceId: 'cut-30',
                serviceName: 'Corte adultos',
                serviceDescription: 'Fade',
                price: 500,
                durationMinutes: 30,
                date: MONDAY,
                startTime: '09:30',
            });
        });
        let lostSlot;
        act(() => {
            lostSlot = latest.createPublicBookingGroup({
                date: MONDAY,
                startTime: '09:00',
                clientPhone: '8095550100',
                members: memberPayload([['Carlos', SERVICES[0]], ['Pedro', SERVICES[1]]]),
            });
        });
        expect(lostSlot.ok).toBe(false);
        expect(latest.appointments).toHaveLength(1);
    });

    it('no guarda citas parciales ante un fallo de escritura en localStorage y conserva el historial', () => {
        const existingAppt = {
            id: 'hist-1',
            status: 'completed',
            date: '2026-12-20',
            startTime: '10:00',
            durationMinutes: 30,
            price: 500,
            serviceId: 'cut-30',
            serviceName: 'Corte adultos',
            clientId: 'cli-1',
            clientName: 'Cliente Previo',
            clientPhone: '+18095550199',
        };
        seed({ appointments: [existingAppt] });
        mount(null);

        const beforeRaw = localStorage.getItem(STORAGE_KEY);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Quota exceeded');
        });

        let failed;
        act(() => {
            failed = latest.createPublicBookingGroup({
                submissionId: 'sub-retry',
                date: MONDAY,
                startTime: '09:00',
                clientPhone: '8095550100',
                members: memberPayload([['Ana', SERVICES[0]], ['Luis', SERVICES[1]]]),
            });
        });

        expect(failed).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(beforeRaw);
        expect(latest.appointments).toHaveLength(1);

        // Permite reintentar con el mismo submissionId cuando se recupera el almacenamiento
        vi.restoreAllMocks();
        let retried;
        act(() => {
            retried = latest.createPublicBookingGroup({
                submissionId: 'sub-retry',
                date: MONDAY,
                startTime: '09:00',
                clientPhone: '8095550100',
                members: memberPayload([['Ana', SERVICES[0]], ['Luis', SERVICES[1]]]),
            });
        });
        expect(retried.ok).toBe(true);
        expect(latest.appointments).toHaveLength(3);
    });

    it('aplica el margen de limpieza configurado e ignora ajustes obsoletos de intervalo al recargar', () => {
        seed({ rules: { ...BASE_RULES, bufferMinutes: 10, slotStepMinutes: 15, familyBufferMode: BETWEEN_MEMBERS } });
        mount(null);
        act(() => {
            expect(latest.updateBookingRules({ familyBufferMode: BETWEEN_MEMBERS, bufferMinutes: 15, slotStepMinutes: 20 }).ok)
                .toBe(true);
        });
        act(() => root.render(null));
        mount(null);
        expect(latest.getSlotsForDate(MONDAY, 30).slots.slice(0, 3)).toEqual(['09:00', '09:30', '10:00']);
        const members = [['Ana', SERVICES[1]], ['Luis', SERVICES[0]]];
        expect(bookGroup(members, '09:20')).toMatchObject({ ok: false, code: 'SLOT_UNAVAILABLE' });
        expect(bookGroup(members).appointments).toMatchObject([
            { startTime: '10:00', bufferMinutes: 15 },
            { startTime: '10:20', bufferMinutes: 15 },
        ]);
    });

    it('conserva los horarios y la política de un grupo previo al guardar otro con el margen vigente', () => {
        const before = historicalGroup([['Ana', SERVICES[1], '10:00'], ['Luis', SERVICES[0], '10:25']], 5, BETWEEN_MEMBERS);
        seed({ appointments: before, rules: { ...BASE_RULES, bufferMinutes: 10, slotStepMinutes: 15 } });
        mount(null);
        const after = bookGroup([['Julia', SERVICES[1]], ['Rosa', SERVICES[0]]], '11:30').appointments;
        expect(after.map((a) => a.startTime)).toEqual(['11:30', '11:50']);
        act(() => root.render(null));
        mount(null);
        expect(latest.appointments).toEqual([...after, ...before]);
        expect(after.every((a) => a.bufferMinutes === 10 && a.bookingGroupBufferMode === AFTER_GROUP)).toBe(true);

        expect(latest.getSlotsForDate(MONDAY, 30, before[1].id).slots).toContain('10:25');
        expect(latest.getSlotsForDate(MONDAY, 30).slots).not.toContain('10:25');
        act(() => { expect(latest.updateAppointment(before[1].id, { notes: 'Confirmado' }).ok).toBe(true); });
        expect(latest.appointments.find((a) => a.id === before[1].id)).toEqual({ ...before[1], notes: 'Confirmado' });
    });

    it('libera el turno de un integrante intermedio con margen hacia las citas que permanecen', () => {
        const appointments = historicalGroup([
            ['Ana', SERVICES[1], '10:00'], ['Luis', SERVICES[2], '10:20'], ['Julia', SERVICES[1], '11:05'],
        ], 5);
        seed({ appointments });
        mount(null);
        const [first, middle, last] = appointments;
        expect(latest.getSlotsForDate(MONDAY, 20).slots).not.toContain('10:30');
        act(() => { expect(latest.changeAppointmentStatus(middle.id, 'cancelled').ok).toBe(true); });

        const { slots } = latest.getSlotsForDate(MONDAY, 20);
        expect(slots).toContain('10:30');
        expect(slots).not.toContain('11:00');
        expect(latest.appointments).toEqual([first, { ...middle, status: 'cancelled' }, last]);
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).appointments).toEqual(latest.appointments);
    });

    it('reprograma en la cuadrícula fija y conserva el margen histórico y el identificador familiar', () => {
        const appointments = historicalGroup([['Ana', SERVICES[0], '10:00'], ['Luis', SERVICES[1], '10:30']], 15);
        seed({ appointments });
        mount(null);
        const [first, second] = appointments;
        const before = localStorage.getItem(STORAGE_KEY);
        act(() => {
            expect(latest.updateAppointment(first.id, { startTime: '11:00' }))
                .toMatchObject({ ok: false, code: 'SLOT_UNAVAILABLE' });
        });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
        act(() => { expect(latest.updateAppointment(first.id, { startTime: '11:30' }).ok).toBe(true); });
        expect(latest.appointments).toEqual([
            { ...first, startTime: '11:30', rescheduledBufferMinutes: 15 },
            second,
        ]);
        expect(latest.getSlotsForDate(MONDAY, 20).slots).not.toContain('11:00');
        expect(latest.getSlotsForDate(MONDAY, 20).slots).not.toContain('12:00');
        expect(latest.getSlotsForDate(MONDAY, 20).slots).toContain('13:30');
    });

    it('mantiene los turnos familiares legados y evita deducir excepciones a partir de su ID', () => {
        const legacy = [
            { id: 'old-a', clientName: 'Ana', startTime: '10:00', bookingGroupIndex: 1 },
            { id: 'old-b', clientName: 'Luis', startTime: '10:35', bookingGroupIndex: 2 },
        ].map((appt) => ({
            ...appt, status: 'confirmed', bookingGroupId: 'old-group', bookingGroupSize: 2,
            clientId: null, price: 500, date: MONDAY, durationMinutes: 30, bufferMinutes: 5,
            serviceId: 'cut-30', serviceName: 'Corte adultos', source: 'whatsapp_link',
        }));
        seed({ appointments: legacy, rules: { ...BASE_RULES, bufferMinutes: 0, slotStepMinutes: 15 } });
        mount(null);
        expect(latest.getSlotsForDate(MONDAY, 30, 'old-b').slots).not.toContain('10:30');
        expect(latest.getSlotsForDate(MONDAY, 30).slots).not.toContain('10:30');
        act(() => { expect(latest.updateBookingRules({ familyBufferMode: BETWEEN_MEMBERS }).ok).toBe(true); });
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).appointments).toEqual(legacy);
    });

    it('exige una secuencia original verificable para conservar una hora fuera de la cuadrícula', () => {
        seed({ rules: { ...BASE_RULES, slotStepMinutes: 15 } });
        mount(null);
        const [first, second] = bookGroup([['Ana', SERVICES[1]], ['Luis', SERVICES[0]]]).appointments;
        expect(latest.getSlotsForDate(MONDAY, 30, second.id).slots).toContain('10:20');
        act(() => root.render(null));
        seed({
            rules: { ...BASE_RULES, slotStepMinutes: 15 },
            appointments: [first, {
                ...second,
                bookingGroupOriginalSlot: { date: MONDAY, startTime: '10:25' },
            }],
        });
        mount(null);
        expect(latest.getSlotsForDate(MONDAY, 30, second.id).slots).not.toContain('10:20');
        const before = localStorage.getItem(STORAGE_KEY);
        act(() => {
            expect(latest.updateAppointment(second.id, { startTime: '10:25' }))
                .toMatchObject({ ok: false, code: 'SLOT_UNAVAILABLE' });
        });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
        act(() => {
            expect(latest.updateAppointment(second.id, { notes: 'Editar' })).toMatchObject({ ok: true });
        });
    });

    it.each([AFTER_GROUP, BETWEEN_MEMBERS])('conserva la reserva individual con la modalidad %s', (familyBufferMode) => {
        seed({ rules: { ...BASE_RULES, slotStepMinutes: 15, familyBufferMode } });
        mount(null);
        const result = bookGroup([['Ana', SERVICES[0]]]);
        expect(result.ok).toBe(true);
        expect(result.bookingGroupId).toBeNull();
        expect(result.appointments[0]).not.toHaveProperty('bookingGroupBufferMode');
        expect(result.appointments[0]).not.toHaveProperty('bookingGroupOriginalSlot');
        expect(result.appointments[0].bufferMinutes).toBe(0);
        expect(latest.getSlotsForDate(MONDAY, 20).slots).toContain('10:30');
    });

    it.each([AFTER_GROUP, BETWEEN_MEMBERS])('permite reservar y administrar un grupo con la modalidad %s', (familyBufferMode) => {
        seed({ rules: { ...BASE_RULES, familyBufferMode } });
        mount(<Reservar />);

        // Seleccionar 2 personas
        const twoBtn = [...host.querySelectorAll('.reservar-party__options button')].find(
            (btn) => btn.textContent.trim() === '2'
        );
        act(() => twoBtn.click());

        const setField = (selector, value) => {
            const el = host.querySelector(selector);
            const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
            act(() => {
                setter.call(el, value);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            });
        };

        setField('#pub-member-service-1', 'cut-30');
        setField('#pub-member-service-2', 'beard-20');
        setField('.reservar-date-input', MONDAY);
        act(() => host.querySelector('.reservar-slot').click());

        setField('#pub-client-name', 'Carlos');
        setField('#pub-member-name-2', 'Mateo');
        setField('#pub-client-phone', '8095550142');
        setField('#pub-contact-name', 'Laura');

        // Resumen previo con horas consecutivas y total RD$800
        expect(host.textContent).toContain('09:00 – 09:30');
        const secondRange = '09:30 – 09:50';
        expect(host.textContent).toContain(secondRange);
        expect(host.textContent).toContain('800');
        expect(host.textContent).not.toContain('Almuerzo privado');

        act(() => {
            host.querySelector('.reservar-form').dispatchEvent(
                new Event('submit', { bubbles: true, cancelable: true })
            );
        });

        expect(host.querySelector('.reservar-receipt')).not.toBeNull();
        expect(host.textContent).toContain('¡Tu reserva familiar quedó confirmada!');
        expect(host.textContent).toContain('localStorage');
        expect(latest.appointments).toHaveLength(2);

        const [second, first] = [...latest.appointments].sort((a, b) => b.bookingGroupIndex - a.bookingGroupIndex);
        expect(first.bookingGroupIndex).toBe(1);
        expect(second.bookingGroupIndex).toBe(2);
        expect(first.bookingGroupId).toBe(second.bookingGroupId);

        mount(<Citas />);
        setField('.citas-date-picker__input', MONDAY);
        expect(host.textContent).toContain('Grupo 1/2');
        expect(host.textContent).toContain('Grupo 2/2');

        mount(<Calendario />);
        setField('.calendario-nav__date-input', MONDAY);
        expect(host.textContent).toContain('Grupo 1/2');
        expect(host.textContent).toContain('Grupo 2/2');
        expect(host.querySelector('.agenda-family').textContent).toContain('2 personas');
        const member = host.querySelector('[data-kind="appointment"][data-start="09:30"]');
        expect(member.textContent).toContain('9:30 a. m. – 9:50 a. m.');
        expect(member.textContent).toContain('20 min');
        expect(member.querySelector('.agenda-free')).toBeNull();
        const switchView = (label) => {
            const button = [...host.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
            act(() => button.click());
        };
        switchView('Vista semanal');
        expect(host.textContent).toContain(`${secondRange} · Grupo 2/2`);
        switchView('Vista diaria');

        act(() => { expect(latest.updateService(second.serviceId, { price: 475, durationMinutes: 40 }).ok).toBe(true); });
        act(() => {
            host.querySelector('button[aria-label="Reprogramar cita de Mateo"]').click();
        });
        setField('#appt-start-time', '10:00');
        act(() => host.querySelector('[role="dialog"] button[type="submit"]').click());
        expect(host.querySelector('[role="dialog"]')).toBeNull();
        expect(latest.appointments.find((a) => a.id === first.id)).toEqual(first);
        expect(host.querySelector('.agenda-family')).toBeNull();
        expect(host.querySelector('[data-start="10:00"]').textContent).toContain('Mateo');
        expect(latest.appointments.find((a) => a.id === second.id)).toEqual({
            ...second,
            startTime: '10:00',
            rescheduledBufferMinutes: 0,
        });

        act(() => { expect(latest.changeAppointmentStatus(second.id, 'cancelled').ok).toBe(true); });
        expect(latest.appointments.find((a) => a.id === first.id)).toEqual(first);
        expect(latest.appointments.find((a) => a.id === second.id)).toMatchObject({
            status: 'cancelled', bookingGroupId: first.bookingGroupId,
        });

        mount(<Inicio />);
        expect(host.textContent).toContain('Grupo 1/2');
        expect(host.textContent).not.toContain('Grupo 2/2');
    });

    it('oculta emergencyNote privado en la vista pública cuando la agenda está pausada', () => {
        seed({
            rules: {
                isEmergencyPaused: true,
                emergencyNote: 'Cita médica privada del barbero',
                bufferMinutes: 5,
                minLeadMinutes: 0,
                slotStepMinutes: 30,
            },
        });
        mount(<Reservar />);

        expect(host.textContent).toContain('Agenda pausada temporalmente');
        expect(host.textContent).toContain('En este momento no estamos recibiendo reservas en línea.');
        expect(host.textContent).not.toContain('Cita médica privada del barbero');
    });
});
