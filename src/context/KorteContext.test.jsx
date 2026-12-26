// @vitest-environment jsdom
import React, { act, useContext, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from './KorteContext';
import { KorteContext } from './korteContextStore';
import { addCivilDays, getCivilWeekday, getTodayISO } from '../utils/businessTime';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';
const beardTerms = {
    serviceId: 'srv-barba', serviceName: 'Arreglo de barba', serviceDescription: 'Perfilado con navaja, hidratación y toalla tibia.',
    price: 300, durationMinutes: 20,
};
const validRecipient = { clientName: 'Ana', clientPhone: '8095550199' };

function getFutureWeekdayISO(daysAhead = 7) {
    let date = addCivilDays(getTodayISO(), daysAhead);
    while ([0, 6].includes(getCivilWeekday(date))) date = addCivilDays(date, 1);
    return date;
}

function nextWeekdayISO(weekday) {
    let date = addCivilDays(getTodayISO(), 1);
    while (getCivilWeekday(date) !== weekday) date = addCivilDays(date, 1);
    return date;
}

function ContextObserver({ onRender }) {
    const contextValue = useContext(KorteContext);
    useEffect(() => {
        onRender(contextValue);
    });
    return null;
}

describe('KorteContext - changeAppointmentStatus()', () => {
    let container;
    let root;
    let latestContext;

    const baseClient = {
        id: 'cli-1',
        name: 'Carlos Perez',
        phone: '8095550101',
        visitsCount: 2,
        lastVisit: '2026-12-10',
    };

    const completedHistoryClient = {
        id: 'cli-1',
        name: 'Carlos Perez',
        phone: '8095550101',
        visitsCount: 3,
        lastVisit: '2026-12-15',
    };

    function seedStorageState({ appointments, clients = [baseClient], services }) {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                appointments,
                clients,
                ...(services ? { services } : {}),
            })
        );
    }

    function mountProvider() {
        act(() => {
            root.render(
                <KorteProvider>
                    <ContextObserver
                        onRender={(ctx) => {
                            latestContext = ctx;
                        }}
                    />
                </KorteProvider>
            );
        });

        if (!latestContext) {
            throw new Error(
                'KorteContext no se inicializo despues de montar KorteProvider (latestContext es null).'
            );
        }
    }

    function readPersistedState() {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-15T10:00:00-04:00'));
        localStorage.clear();
        latestContext = null;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) {
            act(() => {
                root.unmount();
            });
        }
        if (container) {
            container.remove();
        }
        localStorage.clear();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('confirmed -> completed al inicio: conserva los datos históricos, suma una visita y actualiza lastVisit', () => {
        const appointment = {
            id: 'appt-1',
            clientName: 'Carlos Perez',
            clientPhone: '8095550101',
            serviceId: 'barba',
            serviceName: 'Arreglo de barba',
            date: '2026-12-15',
            startTime: '10:00',
            durationMinutes: 30,
            price: 300,
            status: 'confirmed',
        };
        seedStorageState({
            appointments: [appointment],
            services: [{ id: 'barba', name: 'Arreglo actualizado', price: 650, durationMinutes: 45, isActive: true }],
        });
        mountProvider();

        expect(latestContext.appointments[0].clientId).toBe(baseClient.id);

        let result;
        act(() => {
            result = latestContext.changeAppointmentStatus('appt-1', 'completed');
        });

        expect(result).toEqual({ ok: true });
        expect(latestContext.appointments.find((a) => a.id === 'appt-1')).toEqual({ ...appointment, clientId: baseClient.id, status: 'completed' });

        const updatedClient = latestContext.clients.find((c) => c.phone === '8095550101');
        expect(updatedClient?.visitsCount).toBe(3);
        expect(updatedClient?.lastVisit).toBe('2026-12-15');

        const persisted = readPersistedState();
        expect(persisted).not.toBeNull();
        expect(persisted.appointments.find((a) => a.id === 'appt-1')).toEqual({ ...appointment, clientId: baseClient.id, status: 'completed' });
        expect(persisted.clients.find((c) => c.phone === '8095550101')?.visitsCount).toBe(3);
        expect(persisted.clients.find((c) => c.phone === '8095550101')?.lastVisit).toBe('2026-12-15');
    });

    it.each([
        ['2026-12-15', '10:15'],
        ['2026-12-16', '09:00'],
    ])('impide completar antes del inicio (%s %s) sin persistir cambios', (date, startTime) => {
        const appointment = {
            ...beardTerms,
            id: 'future', date, startTime, status: 'confirmed', durationMinutes: 20,
            clientPhone: baseClient.phone, price: 300,
        };
        seedStorageState({ appointments: [appointment] });
        const raw = localStorage.getItem(STORAGE_KEY);
        mountProvider();

        let result;
        act(() => { result = latestContext.changeAppointmentStatus('future', 'completed'); });
        expect(result).toMatchObject({ ok: false, code: 'APPOINTMENT_NOT_STARTED' });
        expect(latestContext.appointments).toEqual([{ ...appointment, clientId: null }]);
        expect(latestContext.clients).toEqual([baseClient]);
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    });

    it('rechaza crear y reprogramar un turno que ya pasó dentro del minuto actual', () => {
        vi.setSystemTime(new Date('2026-12-15T10:00:01-04:00'));
        const appointment = { ...beardTerms, id: 'future', date: '2026-12-15', startTime: '11:00', status: 'confirmed' };
        seedStorageState({ appointments: [appointment] });
        const raw = localStorage.getItem(STORAGE_KEY);
        mountProvider();
        const slot = { date: '2026-12-15', startTime: '10:00' };
        expect(latestContext.createAppointment({ ...slot, ...beardTerms }))
            .toMatchObject({ ok: false, error: expect.stringContaining('ya pasó') });
        expect(latestContext.updateAppointment('future', slot))
            .toMatchObject({ ok: false, error: expect.stringContaining('ya pasó') });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    });

    it('finaliza en el instante exacto de medianoche de la barbería y conserva la fecha y hora de la cita', () => {
        const appointment = {
            ...beardTerms, id: 'midnight', clientId: null, date: '2027-01-01', startTime: '00:00',
            status: 'confirmed', createdAt: '2026-12-28T20:17:23.123Z',
        };
        seedStorageState({ appointments: [appointment] });
        const original = localStorage.getItem(STORAGE_KEY);
        vi.setSystemTime(new Date('2027-01-01T03:59:59.999Z'));
        mountProvider();

        expect(latestContext.appointments).toEqual([appointment]);
        expect(latestContext.changeAppointmentStatus('midnight', 'completed')).toMatchObject({ ok: false, code: 'APPOINTMENT_NOT_STARTED' });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(original);

        vi.setSystemTime(new Date('2027-01-01T04:00:00.000Z'));
        act(() => { expect(latestContext.changeAppointmentStatus('midnight', 'completed').ok).toBe(true); });
        expect(readPersistedState().appointments).toEqual([{ ...appointment, status: 'completed', visitCreditPending: true }]);
    });

    it.each(['panel', 'calendar', 'whatsapp_link'])('reserva desde %s con un único snapshot de catálogo', (source) => {
        mountProvider();
        const date = getFutureWeekdayISO();
        let result;
        act(() => {
            const save = source === 'whatsapp_link' ? latestContext.createPublicAppointment : latestContext.createAppointment;
            result = save({ ...beardTerms, ...validRecipient, date, startTime: '10:00', source });
        });
        expect(result).toMatchObject({ ok: true, appointment: { ...beardTerms, date, startTime: '10:00', source, status: 'confirmed' } });
        expect(readPersistedState().appointments).toEqual([result.appointment]);
    });

    it.each(['inexistente', 'inactivo'])('rechaza un servicio %s sin crear cita ni ficha de cliente', (scenario) => {
        mountProvider();
        const terms = scenario === 'inexistente' ? { ...beardTerms, serviceId: 'retirado' } : beardTerms;
        if (scenario === 'inactivo') act(() => { latestContext.toggleServiceActive(terms.serviceId); });
        const before = localStorage.getItem(STORAGE_KEY);
        expect(latestContext.createAppointment({
            ...terms, date: getFutureWeekdayISO(), startTime: '10:00', clientName: 'Ana', clientPhone: '8095550199',
        })).toMatchObject({ ok: false, code: 'SERVICE_UNAVAILABLE' });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
        expect(latestContext.appointments).toEqual([]);
        expect(latestContext.clients.some((client) => client.phone === '+18095550199')).toBe(false);
    });

    it.each([
        { price: 1 }, { durationMinutes: 5 }, { serviceName: 'Corte distinto' }, { serviceDescription: 'Incluye otro corte' },
    ])('rechaza condiciones que difieren del catálogo: %o', (override) => {
        mountProvider();
        expect(latestContext.createAppointment({ ...beardTerms, ...override, date: getFutureWeekdayISO(), startTime: '10:00' }))
            .toMatchObject({ ok: false, code: 'SERVICE_TERMS_CHANGED', serviceTerms: beardTerms });
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('revalida el turno con la nueva duración después de aceptar las condiciones actualizadas', () => {
        mountProvider();
        const slot = { date: getFutureWeekdayISO(), startTime: '19:30' };
        expect(latestContext.getSlotsForDate(slot.date, beardTerms.durationMinutes).slots).toContain(slot.startTime);
        act(() => { latestContext.updateService(beardTerms.serviceId, { price: 600, durationMinutes: 45 }); });
        const updatedTerms = { ...beardTerms, price: 600, durationMinutes: 45 };
        const before = localStorage.getItem(STORAGE_KEY);
        expect(latestContext.createAppointment({ ...beardTerms, ...slot }))
            .toMatchObject({ ok: false, code: 'SERVICE_TERMS_CHANGED', serviceTerms: updatedTerms });
        expect(latestContext.createAppointment({ ...updatedTerms, ...slot }))
            .toMatchObject({ ok: false, error: expect.stringContaining('fuera de la jornada') });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
        let result;
        act(() => { result = latestContext.createAppointment({ ...updatedTerms, ...validRecipient, ...slot, startTime: '19:00' }); });
        expect(result).toMatchObject({ ok: true, appointment: updatedTerms });
    });

    it('conserva los tres estados al editar y desactivar el servicio, rechaza su eliminación y permite reprogramar la confirmada', () => {
        const date = getFutureWeekdayISO();
        const appointments = ['confirmed', 'completed', 'cancelled'].map((status, index) => ({
            ...beardTerms, id: status, clientId: null, status, date, startTime: `1${index}:00`,
        }));
        seedStorageState({ appointments });
        mountProvider();
        for (const change of [
            () => latestContext.updateService(beardTerms.serviceId, { name: 'Barba nueva', price: 450, durationMinutes: 40 }),
            () => latestContext.toggleServiceActive(beardTerms.serviceId),
        ]) {
            act(() => { expect(change().ok).toBe(true); });
            expect(readPersistedState().appointments).toEqual(appointments);
        }
        const beforeDelete = localStorage.getItem(STORAGE_KEY);
        expect(latestContext.deleteService(beardTerms.serviceId)).toMatchObject({
            ok: false,
            code: 'SERVICE_HAS_APPOINTMENTS',
        });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(beforeDelete);
        expect(latestContext.services.some((s) => s.id === beardTerms.serviceId)).toBe(true);
        expect(readPersistedState().appointments).toEqual(appointments);
        act(() => { expect(latestContext.updateAppointment('confirmed', { startTime: '15:00' }).ok).toBe(true); });
        expect(readPersistedState().appointments).toEqual([{ ...appointments[0], startTime: '15:00' }, ...appointments.slice(1)]);
    });

    it('crea IDs independientes y estables para quienes comparten teléfono', () => {
        seedStorageState({ appointments: [], clients: [] });
        mountProvider();
        act(() => {
            expect(latestContext.createClient({ id: 'elegido', name: 'Carlos', phone: '(809) 555-0101' }).ok).toBe(true);
            expect(latestContext.createClient({ id: 'elegido', name: 'Daniel', phone: '+1 809 555 0101', contactName: 'Carlos' }).ok).toBe(true);
        });
        const [daniel, carlos] = latestContext.clients;
        expect(daniel).toMatchObject({ name: 'Daniel', contactName: 'Carlos', phone: '+18095550101' });
        expect(carlos.phone).toBe(daniel.phone);
        expect(new Set([daniel.id, carlos.id]).size).toBe(2);
        expect([daniel.id, carlos.id]).not.toContain('elegido');
        act(() => { expect(latestContext.updateClient(daniel.id, { id: carlos.id, phone: '8295550101' }).ok).toBe(true); });
        expect(readPersistedState().clients).toEqual([{ ...daniel, phone: '+18295550101' }, carlos]);
    });

    it('rechaza detalles inválidos de ficha o cita sin persistir el valor original', () => {
        mountProvider();
        const slot = { date: getFutureWeekdayISO(), startTime: '10:00' };
        const invalidPhone = '+4420794609581234';
        expect(latestContext.createClient({ name: 'Ana', phone: invalidPhone })).toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        expect(latestContext.createClient({ name: '123', phone: '8095550199' })).toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        for (const save of [latestContext.createAppointment, latestContext.createPublicAppointment]) {
            expect(save({ ...beardTerms, ...slot, clientName: 'Ana', clientPhone: invalidPhone })).toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        }
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('exige elegir si hay fichas con el teléfono y acredita solo al cliente asociado por ID', () => {
        const daniel = { ...baseClient, id: 'daniel', name: 'Daniel', phone: '+18095550101', visitsCount: 0 };
        seedStorageState({ appointments: [], clients: [baseClient, daniel] });
        mountProvider();
        const date = getFutureWeekdayISO();
        const draft = { ...beardTerms, date, startTime: '10:00', clientName: 'Daniel', clientPhone: '(809) 555-0101', contactName: 'Carlos' };
        expect(latestContext.createAppointment(draft)).toMatchObject({ ok: false, code: 'CLIENT_SELECTION_REQUIRED' });
        let booked;
        act(() => { booked = latestContext.createAppointment({ ...draft, clientId: daniel.id }).appointment; });
        expect(booked).toMatchObject({ clientId: 'daniel', clientName: 'Daniel', contactName: 'Carlos', clientPhone: '+18095550101' });
        expect(latestContext.deleteClient(daniel.id)).toMatchObject({ ok: false, code: 'CLIENT_HAS_APPOINTMENTS' });

        act(() => {
            expect(latestContext.updateAppointment(booked.id, {
                clientId: baseClient.id, clientName: 'Otro nombre', clientPhone: '8495550101', contactName: 'Marta',
                startTime: '11:00', price: 999, durationMinutes: 90,
            }).ok).toBe(true);
        });
        expect(latestContext.appointments[0]).toMatchObject({
            ...beardTerms, clientId: 'daniel', clientName: 'Daniel', clientPhone: '+18495550101', contactName: 'Marta', startTime: '11:00',
        });
        expect(latestContext.clients).toEqual([baseClient, daniel]);

        vi.setSystemTime(new Date(`${date}T11:00:00-04:00`));
        act(() => { expect(latestContext.changeAppointmentStatus(booked.id, 'completed').ok).toBe(true); });
        expect(latestContext.changeAppointmentStatus(booked.id, 'completed').ok).toBe(false);
        expect(readPersistedState().clients).toEqual([baseClient, { ...daniel, visitsCount: 1, lastVisit: date }]);
    });

    it('vincula solo coincidencias históricas inequívocas y conserva los contadores ya guardados', () => {
        const daniel = { ...baseClient, id: 'daniel', name: 'Daniel' };
        const ambiguous = { ...baseClient, id: 'homonimo', name: 'Cárlos Perez' };
        const historic = (id, clientName, source) => ({
            ...beardTerms, id, clientName, clientPhone: '(809) 555-0101', source, status: 'completed', date: '2026-12-14', startTime: '10:00',
        });
        seedStorageState({ clients: [baseClient, daniel, ambiguous], appointments: [
            historic('known', 'Daniel', 'panel'), historic('ambiguous', baseClient.name, 'panel'),
            historic('online', 'Daniel', 'whatsapp_link'), historic('unknown', 'Miguel', 'panel'),
        ] });
        const raw = localStorage.getItem(STORAGE_KEY);
        mountProvider();
        expect(latestContext.appointments.map((item) => [item.id, item.clientId])).toEqual([
            ['known', 'daniel'], ['ambiguous', null], ['online', null], ['unknown', null],
        ]);
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
        act(() => { expect(latestContext.linkAppointmentClient('ambiguous', { clientId: baseClient.id }).ok).toBe(true); });
        expect(readPersistedState().appointments[1]).toMatchObject({ ...beardTerms, clientId: baseClient.id, status: 'completed' });
        expect(readPersistedState().clients).toEqual([baseClient, daniel, ambiguous]);
    });

    it('deja las reservas públicas pendientes y acredita al resolver solo las visitas nuevas', () => {
        seedStorageState({ clients: [baseClient], appointments: [] });
        mountProvider();
        const date = getFutureWeekdayISO();
        const draft = { ...beardTerms, date, startTime: '10:00', clientName: baseClient.name, clientPhone: baseClient.phone };
        let booked;
        act(() => { booked = latestContext.createPublicAppointment({ ...draft, clientId: baseClient.id, createNewClient: true }).appointment; });
        expect(booked).toMatchObject({ clientId: null, source: 'whatsapp_link' });
        expect(latestContext.clients).toEqual([baseClient]);
        expect(latestContext.createPublicAppointment(draft)).toMatchObject({ ok: false, code: 'BOOKING_UNAVAILABLE' });
        expect(latestContext.createPublicAppointment(draft).error).not.toContain(baseClient.name);

        vi.setSystemTime(new Date(`${date}T10:00:00-04:00`));
        act(() => { expect(latestContext.changeAppointmentStatus(booked.id, 'completed').ok).toBe(true); });
        expect(latestContext.appointments[0].visitCreditPending).toBe(true);
        expect(latestContext.clients).toEqual([baseClient]);
        const raw = localStorage.getItem(STORAGE_KEY);
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Escritura denegada'); });
        expect(latestContext.linkAppointmentClient(booked.id, { clientId: baseClient.id })).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(latestContext.appointments[0].clientId).toBeNull();
        expect(latestContext.clients).toEqual([baseClient]);
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
        write.mockRestore();

        act(() => { expect(latestContext.linkAppointmentClient(booked.id, { clientId: baseClient.id }).ok).toBe(true); });
        expect(latestContext.linkAppointmentClient(booked.id, { clientId: baseClient.id }).ok).toBe(false);
        expect(readPersistedState().appointments[0]).toMatchObject({ clientId: baseClient.id, visitCreditPending: false });
        expect(readPersistedState().clients).toEqual([{ ...baseClient, visitsCount: baseClient.visitsCount + 1, lastVisit: date }]);
    });

    it('preserva una cita completada corrupta y cierra solo su fecha sin inventar sus datos', () => {
        const appointment = { id: 'historical', status: 'completed', date: '2026-12-14', startTime: '10:00', durationMinutes: null, price: null };
        seedStorageState({ appointments: [appointment] });
        const raw = localStorage.getItem(STORAGE_KEY);
        mountProvider();
        expect(latestContext.appointmentHistory.issues).toHaveLength(1);
        expect(latestContext.appointments).toEqual([{ ...appointment, clientId: null }]);
        expect(latestContext.getSlotsForDate('2026-12-14', 30)).toMatchObject({ slots: [], code: 'CORRUPT_STATE' });
        expect(latestContext.getSlotsForDate('2026-12-16', 30).slots.length).toBeGreaterThan(0);
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    });

    it('protege cada intervalo conocido y preserva las filas dañadas al reservar fuera de ellos', () => {
        const date = getFutureWeekdayISO();
        const record = { ...beardTerms, date, status: 'confirmed', clientId: null };
        const appointments = [
            { ...record, id: 'duplicate', startTime: '10:00', price: '300', metadata: { received: true } },
            { ...record, id: 'duplicate', startTime: '11:00' },
            { ...record, startTime: '14:00' },
            { ...record, id: 'bad-price', startTime: '15:00', price: '-15', durationMinutes: '20' },
            { ...record, id: 'unknown-state', startTime: '16:00', status: 'pendiente', serviceDescription: { original: true } },
            { ...record, id: 'missing-state', startTime: '17:00', status: undefined },
        ];
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ appointments, extra: { sourceVersion: 1 } }));
        const original = readPersistedState();
        mountProvider();
        expect(latestContext.appointmentHistory.issues).toHaveLength(6);
        expect(latestContext.appointmentHistory.entries.get(latestContext.appointments[5]).messages).toContain('Estado de cita desconocido.');
        expect(latestContext.appointments[5]).not.toHaveProperty('status');
        expect(latestContext.updateAppointment('duplicate', { startTime: '18:30' })).toMatchObject({ ok: false, code: 'AMBIGUOUS_APPOINTMENT_ID' });
        expect(latestContext.changeAppointmentStatus('duplicate', 'cancelled')).toMatchObject({ ok: false, code: 'AMBIGUOUS_APPOINTMENT_ID' });
        expect(latestContext.linkAppointmentClient('duplicate', { createNewClient: true })).toMatchObject({ ok: false, code: 'AMBIGUOUS_APPOINTMENT_ID' });
        expect(latestContext.changeAppointmentStatus('bad-price', 'cancelled')).toMatchObject({ ok: false, code: 'INVALID_APPOINTMENT_HISTORY' });
        const slots = latestContext.getSlotsForDate(date, 20, 'duplicate').slots;
        for (const startTime of ['10:00', '11:00', '14:00', '15:00', '16:00', '17:00']) {
            expect(slots).not.toContain(startTime);
            expect(latestContext.createAppointment({ ...beardTerms, ...validRecipient, date, startTime }).ok).toBe(false);
        }
        expect(readPersistedState()).toEqual(original);
        expect(slots).toContain('18:30');
        act(() => { expect(latestContext.createAppointment({ ...beardTerms, ...validRecipient, date, startTime: '18:30' }).ok).toBe(true); });
        expect(readPersistedState().appointments.slice(1)).toEqual(original.appointments);
        expect(readPersistedState().extra).toEqual(original.extra);
    });

    it('aísla por fecha una hora ilegible y permite guardar cambios de jornada de otros días', () => {
        const date = '2026-12-16';
        const appointment = { ...beardTerms, id: 'bad-time', date, startTime: '25:15', status: 'confirmed' };
        seedStorageState({ appointments: [appointment] });
        mountProvider();
        expect(latestContext.getSlotsForDate(date, 20)).toMatchObject({ slots: [], code: 'CORRUPT_STATE' });
        expect(latestContext.getSlotsForDate('2026-12-17', 20).slots).toContain('10:00');
        expect(latestContext.addBlockedDate({ startDate: date, endDate: date, mode: 'full-day' })).toMatchObject({ ok: false, code: 'CORRUPT_STATE' });
        expect(latestContext.updateScheduleDay('wednesday', { closeTime: '19:00' })).toMatchObject({ ok: false, code: 'CORRUPT_STATE' });
        const schedule = latestContext.schedule.map((day) => day.key === 'thursday' ? { ...day, closeTime: '19:00' } : day);
        act(() => { expect(latestContext.replaceSchedule(schedule).ok).toBe(true); });
        expect(readPersistedState().appointments).toEqual([appointment]);
        expect(latestContext.getSlotsForDate(date, 20).slots).toEqual([]);
    });

    it.each([null, 42, [], { ...beardTerms, id: 'bad-date', date: '2026-02-31', startTime: '10:00', status: 'confirmed' }].map((value) => [value]))(
        'bloquea reservas sin fecha atribuible y conserva el original %j incluso si se guarda otra configuración', (appointment) => {
            seedStorageState({ appointments: [appointment] });
            const raw = localStorage.getItem(STORAGE_KEY);
            mountProvider();
            const date = getFutureWeekdayISO();
            expect(latestContext.getSlotsForDate(date, 20)).toMatchObject({ slots: [], code: 'CORRUPT_STATE' });
            expect(latestContext.createAppointment({ ...beardTerms, ...validRecipient, date, startTime: '10:00' }))
                .toMatchObject({ ok: false, code: 'CORRUPT_STATE' });
            expect(latestContext.readHistoryBackup()).toEqual({ ok: true, raw });
            expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
            act(() => { expect(latestContext.toggleEmergencyPause().ok).toBe(true); });
            expect(readPersistedState().appointments).toEqual([appointment]);
        },
    );

    it('un registro cancelado sin fecha limita los informes y deja libre la agenda', () => {
        seedStorageState({ appointments: [{ ...beardTerms, id: 'cancelled', status: 'cancelled' }] });
        mountProvider();
        expect(latestContext.appointmentHistory.issues).toHaveLength(1);
        expect(latestContext.appointmentHistory.issues[0].date).toBeNull();
        expect(latestContext.getSlotsForDate(getFutureWeekdayISO(), 20).slots).toContain('10:00');
    });

    it('corrige una referencia explícitamente sin alterar otros campos ni acreditar visitas históricas', () => {
        const appointment = { ...beardTerms, id: 'ambiguous-client', date: '2026-12-14', startTime: '10:00', status: 'completed', clientId: 'broken', price: '300' };
        const clients = [baseClient, { ...baseClient, id: 'broken' }, { ...baseClient, id: 'broken', name: 'Otra persona' }];
        seedStorageState({ appointments: [appointment], clients });
        const raw = localStorage.getItem(STORAGE_KEY);
        mountProvider();
        expect(latestContext.appointmentHistory.issues[0]).toMatchObject({ canRepairReference: true });
        expect(latestContext.linkAppointmentClient(appointment.id, { clientId: 'broken' })).toMatchObject({ ok: false, code: 'CLIENT_SELECTION_REQUIRED' });
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Sin espacio'); });
        expect(latestContext.linkAppointmentClient(appointment.id, { clientId: baseClient.id })).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(latestContext.appointments[0].clientId).toBe('broken');
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
        write.mockRestore();

        act(() => { expect(latestContext.linkAppointmentClient(appointment.id, { clientId: baseClient.id }).ok).toBe(true); });
        expect(readPersistedState().appointments).toEqual([{ ...appointment, clientId: baseClient.id, clientReferenceBeforeRepair: 'broken' }]);
        expect(readPersistedState().clients).toEqual(clients);
        expect(latestContext.appointmentHistory.issues).toEqual([]);
    });

    it('conserva una colección de citas ilegible y bloquea la escritura del documento completo', () => {
        const raw = '{"appointments":{"legacy":"preservar"}}';
        localStorage.setItem(STORAGE_KEY, raw);
        mountProvider();
        expect(latestContext.appointmentHistory.unavailable).toBe(true);
        expect(latestContext.toggleEmergencyPause().ok).toBe(false);
        expect(latestContext.readHistoryBackup()).toEqual({ ok: true, raw });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    });

    it('rechaza una escritura que convertiría un precio fuera de rango en null', () => {
        const raw = '{"appointments":[{"id":"overflow","status":"completed","date":"2026-12-14","startTime":"10:00","durationMinutes":20,"price":1e400}]}';
        localStorage.setItem(STORAGE_KEY, raw);
        mountProvider();
        expect(latestContext.readHistoryBackup()).toEqual({ ok: true, raw });
        expect(latestContext.toggleEmergencyPause()).toMatchObject({ ok: false, code: 'CORRUPT_STATE' });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    });

    it('confirmed -> cancelled: permite la transicion sin incrementar visitas ni modificar lastVisit', () => {
        seedStorageState({
            appointments: [
                {
                    id: 'appt-2',
                    serviceId: beardTerms.serviceId,
                    serviceName: beardTerms.serviceName,
                    clientName: 'Carlos Perez',
                    clientPhone: '8095550101',
                    date: '2026-12-15',
                    startTime: '11:00',
                    durationMinutes: 30,
                    price: 300,
                    status: 'confirmed',
                },
            ],
        });
        mountProvider();

        let result;
        act(() => {
            result = latestContext.changeAppointmentStatus('appt-2', 'cancelled');
        });

        expect(result).toEqual({ ok: true });
        expect(latestContext.appointments.find((a) => a.id === 'appt-2')?.status).toBe('cancelled');

        const client = latestContext.clients.find((c) => c.phone === '8095550101');
        expect(client?.visitsCount).toBe(2);
        expect(client?.lastVisit).toBe('2026-12-10');

        const persisted = readPersistedState();
        expect(persisted).not.toBeNull();
        expect(persisted.appointments.find((a) => a.id === 'appt-2')?.status).toBe('cancelled');
        expect(persisted.clients.find((c) => c.phone === '8095550101')?.visitsCount).toBe(2);
        expect(persisted.clients.find((c) => c.phone === '8095550101')?.lastVisit).toBe('2026-12-10');
    });

    it('completed -> cancelled: rechaza la transicion sin alterar la cita, el cliente ni localStorage', () => {
        seedStorageState({
            appointments: [
                {
                    id: 'appt-3',
                    clientName: 'Carlos Perez',
                    clientPhone: '8095550101',
                    date: '2026-12-15',
                    startTime: '12:00',
                    durationMinutes: 30,
                    price: 300,
                    status: 'completed',
                },
            ],
            clients: [completedHistoryClient],
        });
        mountProvider();

        const originalAppointment = structuredClone(
            latestContext.appointments.find((a) => a.id === 'appt-3')
        );
        const originalClient = structuredClone(
            latestContext.clients.find((c) => c.phone === '8095550101')
        );
        const originalPersisted = structuredClone(readPersistedState());

        let result;
        act(() => {
            result = latestContext.changeAppointmentStatus('appt-3', 'cancelled');
        });

        expect(result.ok).toBe(false);
        expect(result.error).toBe('Una cita completada no puede cambiar de estado.');
        expect(latestContext.appointments.find((a) => a.id === 'appt-3')).toEqual(
            originalAppointment
        );
        expect(latestContext.clients.find((c) => c.phone === '8095550101')).toEqual(
            originalClient
        );
        expect(readPersistedState()).toEqual(originalPersisted);
    });

    it('cancelled -> completed: rechaza la transicion sin alterar la cita, el cliente ni localStorage', () => {
        seedStorageState({
            appointments: [
                {
                    id: 'appt-4',
                    clientName: 'Carlos Perez',
                    clientPhone: '8095550101',
                    date: '2026-12-15',
                    startTime: '13:00',
                    durationMinutes: 30,
                    price: 300,
                    status: 'cancelled',
                },
            ],
            clients: [baseClient],
        });
        mountProvider();

        const originalAppointment = structuredClone(
            latestContext.appointments.find((a) => a.id === 'appt-4')
        );
        const originalClient = structuredClone(
            latestContext.clients.find((c) => c.phone === '8095550101')
        );
        const originalPersisted = structuredClone(readPersistedState());

        let result;
        act(() => {
            result = latestContext.changeAppointmentStatus('appt-4', 'completed');
        });

        expect(result.ok).toBe(false);
        expect(result.error).toBe('Una cita cancelada no puede cambiar de estado.');
        expect(latestContext.appointments.find((a) => a.id === 'appt-4')).toEqual(
            originalAppointment
        );
        expect(latestContext.clients.find((c) => c.phone === '8095550101')).toEqual(
            originalClient
        );
        expect(readPersistedState()).toEqual(originalPersisted);
    });

    it('completed -> completed: rechaza la transicion y no incrementa visitas ni altera localStorage', () => {
        seedStorageState({
            appointments: [
                {
                    id: 'appt-5',
                    clientName: 'Carlos Perez',
                    clientPhone: '8095550101',
                    date: '2026-12-15',
                    startTime: '14:00',
                    durationMinutes: 30,
                    price: 300,
                    status: 'completed',
                },
            ],
            clients: [completedHistoryClient],
        });
        mountProvider();

        const originalAppointment = structuredClone(
            latestContext.appointments.find((a) => a.id === 'appt-5')
        );
        const originalClient = structuredClone(
            latestContext.clients.find((c) => c.phone === '8095550101')
        );
        const originalPersisted = structuredClone(readPersistedState());

        let result;
        act(() => {
            result = latestContext.changeAppointmentStatus('appt-5', 'completed');
        });

        expect(result.ok).toBe(false);
        expect(result.error).toBe('Una cita completada no puede cambiar de estado.');
        expect(latestContext.appointments.find((a) => a.id === 'appt-5')).toEqual(
            originalAppointment
        );
        expect(latestContext.clients.find((c) => c.phone === '8095550101')).toEqual(
            originalClient
        );
        expect(readPersistedState()).toEqual(originalPersisted);
    });
});

describe('KorteContext - updateAppointment()', () => {
    let container;
    let root;
    let latestContext;

    const baseClient = {
        id: 'cli-1',
        name: 'Carlos Perez',
        phone: '+18095550101',
        visitsCount: 2,
        lastVisit: '2026-12-10',
    };

    function seedStorageState({ appointments, clients = [baseClient], services }) {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                appointments,
                clients,
                ...(services ? { services } : {}),
            })
        );
    }

    function mountProvider() {
        act(() => {
            root.render(
                <KorteProvider>
                    <ContextObserver
                        onRender={(ctx) => {
                            latestContext = ctx;
                        }}
                    />
                </KorteProvider>
            );
        });

        if (!latestContext) {
            throw new Error(
                'KorteContext no se inicializo despues de montar KorteProvider (latestContext es null).'
            );
        }
    }

    function readPersistedState() {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    }

    beforeEach(() => {
        localStorage.clear();
        latestContext = null;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) {
            act(() => {
                root.unmount();
            });
        }
        if (container) {
            container.remove();
        }
        localStorage.clear();
    });

    it('rechaza reprogramar una cita cancelled sin alterar memoria ni localStorage', () => {
        const initialDate = getFutureWeekdayISO(7);
        const targetDate = getFutureWeekdayISO(8);

        seedStorageState({
            appointments: [
                {
                    id: 'appt-upd-1',
                    clientName: 'Carlos Perez',
                    clientPhone: '+18095550101',
                    serviceId: 'srv-adultos',
                    serviceName: 'Corte adultos',
                    date: initialDate,
                    startTime: '10:00',
                    durationMinutes: 30,
                    price: 500,
                    status: 'cancelled',
                },
            ],
        });
        mountProvider();

        const originalAppointment = structuredClone(
            latestContext.appointments.find((a) => a.id === 'appt-upd-1')
        );
        const originalPersisted = structuredClone(readPersistedState());

        let result;
        act(() => {
            result = latestContext.updateAppointment('appt-upd-1', {
                date: targetDate,
                startTime: '11:00',
            });
        });

        expect(result.ok).toBe(false);
        expect(result.error).toBe('No se puede modificar una cita cancelada.');
        expect(latestContext.appointments.find((a) => a.id === 'appt-upd-1')).toEqual(
            originalAppointment
        );
        expect(readPersistedState()).toEqual(originalPersisted);
    });

    it('rechaza reprogramar una cita completed sin alterar memoria ni localStorage', () => {
        const initialDate = getFutureWeekdayISO(7);
        const targetDate = getFutureWeekdayISO(8);

        seedStorageState({
            appointments: [
                {
                    id: 'appt-upd-2',
                    clientName: 'Carlos Perez',
                    clientPhone: '+18095550101',
                    serviceId: 'srv-adultos',
                    serviceName: 'Corte adultos',
                    date: initialDate,
                    startTime: '10:00',
                    durationMinutes: 30,
                    price: 500,
                    status: 'completed',
                },
            ],
        });
        mountProvider();

        const originalAppointment = structuredClone(
            latestContext.appointments.find((a) => a.id === 'appt-upd-2')
        );
        const originalPersisted = structuredClone(readPersistedState());

        let result;
        act(() => {
            result = latestContext.updateAppointment('appt-upd-2', {
                date: targetDate,
                startTime: '11:00',
            });
        });

        expect(result.ok).toBe(false);
        expect(result.error).toBe('No se puede modificar una cita que ya fue completada.');
        expect(latestContext.appointments.find((a) => a.id === 'appt-upd-2')).toEqual(
            originalAppointment
        );
        expect(readPersistedState()).toEqual(originalPersisted);
    });

    it('reprograma una cita confirmed actualizando fecha/hora y conservando snapshots historicos', () => {
        const initialDate = getFutureWeekdayISO(7);
        const targetDate = getFutureWeekdayISO(9);

        seedStorageState({
            services: [
                {
                    id: 'srv-adultos',
                    name: 'Corte adultos VIP actualizado',
                    price: 950,
                    durationMinutes: 60,
                    isActive: true,
                },
            ],
            appointments: [
                {
                    id: 'appt-upd-3',
                    clientName: 'Carlos Perez',
                    clientPhone: '+18095550101',
                    serviceId: 'srv-adultos',
                    serviceName: 'Corte adultos',
                    date: initialDate,
                    startTime: '10:00',
                    durationMinutes: 30,
                    price: 500,
                    status: 'confirmed',
                    notes: 'Nota original',
                },
            ],
        });
        mountProvider();

        let result;
        act(() => {
            result = latestContext.updateAppointment('appt-upd-3', {
                date: targetDate,
                startTime: '14:30',
                serviceId: 'srv-otro',
                serviceName: 'Servicio alterado',
                price: 9999,
                durationMinutes: 90,
                status: 'completed',
            });
        });

        expect(result.ok).toBe(true);

        const updatedInMemory = latestContext.appointments.find((a) => a.id === 'appt-upd-3');
        expect(updatedInMemory).toMatchObject({
            id: 'appt-upd-3',
            date: targetDate,
            startTime: '14:30',
            status: 'confirmed',
            serviceId: 'srv-adultos',
            serviceName: 'Corte adultos',
            price: 500,
            durationMinutes: 30,
        });

        const persisted = readPersistedState();
        const updatedInStorage = persisted.appointments.find((a) => a.id === 'appt-upd-3');
        expect(updatedInStorage).toMatchObject({
            id: 'appt-upd-3',
            date: targetDate,
            startTime: '14:30',
            status: 'confirmed',
            serviceId: 'srv-adultos',
            serviceName: 'Corte adultos',
            price: 500,
            durationMinutes: 30,
        });
    });
});

describe('KorteContext - integrity and schedule operations', () => {
    let container;
    let root;
    let latestContext;

    const keys = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    const labels = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const validWeek = () => keys.map((key, index) => ({
        key, label: labels[index], isOpen: true, openTime: '09:00', closeTime: '18:00', breaks: [],
    }));

    function mount() {
        act(() => root.render(<KorteProvider><ContextObserver onRender={(ctx) => { latestContext = ctx; }} /></KorteProvider>));
    }

    beforeEach(() => {
        localStorage.clear();
        latestContext = null;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) act(() => root.unmount());
        container?.remove();
        vi.restoreAllMocks();
        localStorage.clear();
    });

    it('bloquea operaciones ante horario corrupto y permite reparación explícita preservando otros datos', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ shop: { name: 'Tienda conservada' }, customMetadata: { keep: true }, schedule: [{ key: 'monday' }] }));
        mount();
        expect(latestContext.integrity.status).toBe('schedule-corrupt');
        let blocked;
        let repaired;
        act(() => {
            blocked = latestContext.updateScheduleDay('monday', { openTime: '10:00' });
            repaired = latestContext.replaceSchedule(validWeek());
        });
        expect(blocked).toMatchObject({ ok: false, code: 'CORRUPT_STATE' });
        expect(repaired.ok).toBe(true);
        expect(latestContext.integrity.status).toBe('healthy');
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).shop.name).toBe('Tienda conservada');
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).customMetadata).toEqual({ keep: true });
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).schedule).toHaveLength(7);
    });

    it('no repara JSON ilegible y conserva exactamente los datos originales', () => {
        localStorage.setItem(STORAGE_KEY, '{not-json');
        mount();
        let result;
        act(() => { result = latestContext.replaceSchedule(validWeek()); });
        expect(result).toMatchObject({ ok: false, code: 'CORRUPT_STATE' });
        expect(localStorage.getItem(STORAGE_KEY)).toBe('{not-json');
        expect(latestContext.createAppointment({ ...beardTerms, ...validRecipient, date: getFutureWeekdayISO(), startTime: '10:00' }))
            .toMatchObject({ ok: false, code: 'CORRUPT_STATE' });
    });

    it('reporta fallo de escritura sin adelantar el estado en memoria', () => {
        mount();
        const clientsBefore = latestContext.clients;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
        let result;
        act(() => { result = latestContext.createClient({ name: 'Nuevo', phone: '8095550000' }); });
        expect(result).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(latestContext.clients).toBe(clientsBefore);
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('rechaza cambios externos antes de persistir una operación', () => {
        mount();
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ shop: { name: 'Cambio externo' } }));
        let result;
        act(() => { result = latestContext.createClient({ name: 'Nuevo', phone: '8095550000' }); });
        expect(result).toMatchObject({ ok: false, code: 'STALE_STATE' });
        expect(latestContext.clients).toHaveLength(3);
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).shop.name).toBe('Cambio externo');
    });

    it('expone el fallo de lectura y bloquea operaciones sin inicializar almacenamiento', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
        const setItem = vi.spyOn(Storage.prototype, 'setItem');
        mount();
        expect(latestContext.integrity.status).toBe('storage-error');
        let result;
        act(() => { result = latestContext.createClient({ name: 'Nuevo', phone: '8095550000' }); });
        expect(result).toMatchObject({ ok: false, code: 'STORAGE_READ_FAILED' });
        expect(setItem).not.toHaveBeenCalled();
    });

    it('refleja corrupción llegada mediante storage y no la sobrescribe', () => {
        mount();
        const corrupt = '{broken';
        act(() => window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: corrupt })));
        expect(latestContext.integrity.status).toBe('corrupt');
        let result;
        act(() => { result = latestContext.createClient({ name: 'Nuevo' }); });
        expect(result.ok).toBe(false);
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('replaceSchedule protege citas confirmadas y no altera el estado al rechazar', () => {
        const appointmentDate = nextWeekdayISO(2);
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            shop: { name: 'Preservar' },
            schedule: [{ key: 'bad' }],
            appointments: [{ id: 'confirmed', status: 'confirmed', date: appointmentDate, startTime: '12:15', durationMinutes: 30, price: 500 }],
        }));
        mount();
        const replacement = validWeek().map((day) => day.key === 'tuesday'
            ? { ...day, breaks: [{ id: 'lunch', startTime: '12:00', endTime: '13:00', label: 'Lunch' }] }
            : day);
        const original = localStorage.getItem(STORAGE_KEY);
        let result;
        act(() => { result = latestContext.replaceSchedule(replacement); });
        expect(result).toMatchObject({ ok: false, code: 'APPOINTMENT_CONFLICT' });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
    });

    it('detecta conflictos de varios destinos al copiar sin guardar ningún cambio', () => {
        const appointments = [
            { id: 'tue', status: 'confirmed', date: nextWeekdayISO(2), startTime: '12:15', durationMinutes: 30, price: 500 },
            { id: 'wed', status: 'confirmed', date: nextWeekdayISO(3), startTime: '12:15', durationMinutes: 30, price: 500 },
        ];
        const week = validWeek().map((day) => day.key === 'monday'
            ? { ...day, breaks: [{ id: 'lunch', startTime: '12:00', endTime: '13:00', label: 'Almuerzo' }] }
            : day);
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ schedule: week, appointments }));
        mount();
        const before = localStorage.getItem(STORAGE_KEY);
        let result;
        act(() => { result = latestContext.copyScheduleDayToActive('monday'); });
        expect(result).toMatchObject({ ok: false, code: 'APPOINTMENT_CONFLICT' });
        expect(result.conflicts).toHaveLength(2);
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    });

    it('clona descansos con IDs distintos y guarda solo el modelo canónico', () => {
        const week = validWeek().map((day) => day.key === 'monday'
            ? { ...day, breaks: [{ id: 'source-break', startTime: '12:00', endTime: '13:00', label: 'Almuerzo' }] }
            : day);
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ schedule: week }));
        mount();
        let result;
        act(() => { result = latestContext.copyScheduleDayToActive('monday'); });
        expect(result.ok).toBe(true);
        const savedSchedule = JSON.parse(localStorage.getItem(STORAGE_KEY)).schedule;
        const sourceId = savedSchedule.find((day) => day.key === 'monday').breaks[0].id;
        const targetBreaks = savedSchedule.filter((day) => day.key !== 'monday').map((day) => day.breaks[0]);
        expect(targetBreaks.every((brk) => brk && brk.id && brk.id !== sourceId)).toBe(true);
        expect(new Set(targetBreaks.map((brk) => brk.id)).size).toBe(targetBreaks.length);
        expect(savedSchedule.some((day) => Object.hasOwn(day, 'hasBreak') || Object.hasOwn(day, 'breakStart'))).toBe(false);
    });
});

describe('KorteContext - integridad A5 del catálogo de servicios y clientes', () => {
    let container;
    let root;
    let latestContext;

    function mount() {
        act(() => {
            root.render(
                <KorteProvider>
                    <ContextObserver onRender={(ctx) => { latestContext = ctx; }} />
                </KorteProvider>
            );
        });
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-15T10:00:00-04:00'));
        localStorage.clear();
        latestContext = null;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) act(() => root.unmount());
        container?.remove();
        vi.restoreAllMocks();
        vi.useRealTimers();
        localStorage.clear();
    });

    it('rechaza crear y editar servicios inválidos o duplicados y nunca sobrescribe el id', () => {
        mount();
        let created;
        act(() => {
            created = latestContext.createService({
                id: 'srv-adultos',
                name: '  Corte   niños VIP ',
                description: 'Incluye diseño',
                price: '450.50',
                durationMinutes: '35',
                isActive: true,
            });
        });
        expect(created.ok).toBe(true);
        const createdService = latestContext.services[0];
        expect(createdService.id).not.toBe('srv-adultos');
        expect(createdService).toMatchObject({
            name: 'Corte niños VIP',
            price: 450.5,
            durationMinutes: 35,
            isActive: true,
        });

        const before = localStorage.getItem(STORAGE_KEY);
        expect(latestContext.createService({ name: 'corte ninos vip', price: 300, durationMinutes: 20 }))
            .toMatchObject({ ok: false, code: 'DUPLICATE_SERVICE_NAME' });
        expect(latestContext.createService({ name: 'Nuevo', price: 0, durationMinutes: 20 }))
            .toMatchObject({ ok: false, code: 'INVALID_SERVICE_DETAILS' });
        expect(latestContext.createService({ name: 'Nuevo', price: 100, durationMinutes: 3 }))
            .toMatchObject({ ok: false, code: 'INVALID_SERVICE_DETAILS' });
        expect(latestContext.updateService('inexistente', { price: 300 }))
            .toMatchObject({ ok: false, code: 'SERVICE_NOT_FOUND' });
        let updated;
        act(() => {
            updated = latestContext.updateService(createdService.id, { id: 'otro-id', price: 500 });
        });
        expect(updated.ok).toBe(true);
        expect(latestContext.services.find((s) => s.id === createdService.id)?.price).toBe(500);
        expect(latestContext.services.some((s) => s.id === 'otro-id')).toBe(false);
        expect(latestContext.deleteService('inexistente')).toMatchObject({ ok: false, code: 'SERVICE_NOT_FOUND' });
        expect(latestContext.toggleServiceActive('inexistente')).toMatchObject({ ok: false, code: 'SERVICE_NOT_FOUND' });
        expect(before).not.toBeNull();
    });

    it('excluye servicios inactivos, corruptos o con ID duplicado de activeServices y disponibilidad', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            services: [
                { id: 'ok', name: 'Corte', price: 500, durationMinutes: 30, isActive: true },
                { id: 'inactive', name: 'Retirado', price: 400, durationMinutes: 30, isActive: false },
                { id: 'dup', name: 'Duplicado 1', price: 300, durationMinutes: 20, isActive: true },
                { id: 'dup', name: 'Duplicado 2', price: 350, durationMinutes: 25, isActive: true },
                { id: 'bad', name: 'Corrupto', price: -5, durationMinutes: 20, isActive: false },
            ],
            appointments: [],
        }));
        mount();
        expect(latestContext.activeServices.map((s) => s.id)).toEqual(['ok']);
        expect(latestContext.toggleServiceActive('bad')).toMatchObject({ ok: false, code: 'INVALID_SERVICE_DETAILS' });
        expect(latestContext.toggleServiceActive('dup')).toMatchObject({ ok: false, code: 'SERVICE_NOT_FOUND' });
        const date = getFutureWeekdayISO();
        expect(latestContext.createAppointment({
            serviceId: 'dup', serviceName: 'Duplicado 1', price: 300, durationMinutes: 20,
            date, startTime: '10:00', ...validRecipient,
        })).toMatchObject({ ok: false, code: 'SERVICE_UNAVAILABLE' });
        expect(latestContext.createPublicAppointment({
            serviceId: 'inactive', serviceName: 'Retirado', price: 400, durationMinutes: 30,
            date, startTime: '10:00', ...validRecipient,
        })).toMatchObject({ ok: false, code: 'SERVICE_UNAVAILABLE' });
    });

    it('reporta fallo de persistencia en operaciones de servicio sin alterar el estado', () => {
        mount();
        const servicesBefore = latestContext.services;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('sin espacio'); });
        let result;
        act(() => { result = latestContext.createService({ name: 'Cejas', price: 150, durationMinutes: 15, isActive: true }); });
        expect(result).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(latestContext.services).toBe(servicesBefore);
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('valida visitas, fecha de última visita y notas al crear o actualizar clientes', () => {
        mount();
        expect(latestContext.createClient({ name: 'Ana', phone: '8095550199', visitsCount: -1 }))
            .toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        expect(latestContext.createClient({ name: 'Ana', phone: '8095550199', visitsCount: 0, lastVisit: '2026-12-10' }))
            .toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        expect(latestContext.createClient({ name: 'Ana', phone: '8095550199', visitsCount: 1, lastVisit: '2026-12-20' }))
            .toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        expect(latestContext.createClient({ name: 'Ana', phone: '8095550199', notes: 123 }))
            .toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        expect(latestContext.updateClient('cli-1', { visitsCount: 'abc' }))
            .toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        expect(latestContext.updateClient('cli-1', { visitsCount: 0 }))
            .toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it.each(['confirmed', 'completed', 'cancelled'])(
        'deleteService rechaza eliminar un servicio con cita en estado %s',
        (status) => {
            const date = getFutureWeekdayISO();
            const appointment = { ...beardTerms, id: `appt-${status}`, clientId: null, status, date, startTime: '10:00' };
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                services: [
                    { id: beardTerms.serviceId, name: beardTerms.serviceName, price: beardTerms.price, durationMinutes: beardTerms.durationMinutes, isActive: true },
                    { id: 'srv-libre', name: 'Cejas', price: 150, durationMinutes: 15, isActive: true },
                ],
                appointments: [appointment],
            }));
            mount();
            const before = localStorage.getItem(STORAGE_KEY);
            expect(latestContext.deleteService(beardTerms.serviceId)).toMatchObject({
                ok: false,
                code: 'SERVICE_HAS_APPOINTMENTS',
            });
            expect(localStorage.getItem(STORAGE_KEY)).toBe(before);

            let removed;
            act(() => { removed = latestContext.deleteService('srv-libre'); });
            expect(removed.ok).toBe(true);
            expect(latestContext.services.map((s) => s.id)).toEqual([beardTerms.serviceId]);
            expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).appointments).toEqual([appointment]);
        }
    );

    it.each([
        ['fila ilegible', [null]],
        ['cita sin serviceId', [{ id: 'legacy', status: 'completed', date: '2026-12-10', startTime: '10:00', durationMinutes: 30, price: 300 }]],
    ])('deleteService rechaza eliminar cuando el historial no es verificable (%s)', (_label, appointments) => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            services: [{ id: 'srv-libre', name: 'Cejas', price: 150, durationMinutes: 15, isActive: true }],
            appointments,
        }));
        mount();
        const before = localStorage.getItem(STORAGE_KEY);
        expect(latestContext.deleteService('srv-libre')).toMatchObject({
            ok: false,
            code: 'CORRUPT_STATE',
        });
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    });

    it('mantiene compatibilidad con citas históricas cuyo servicio ya no existe en el catálogo', () => {
        const date = getFutureWeekdayISO();
        const orphanAppointment = {
            serviceId: 'srv-eliminado-antes',
            serviceName: 'Corte clásico retirado',
            price: 350,
            durationMinutes: 30,
            id: 'orphan-1',
            clientId: null,
            status: 'confirmed',
            date,
            startTime: '10:00',
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            services: [{ id: 'srv-actual', name: 'Corte actual', price: 500, durationMinutes: 30, isActive: true }],
            appointments: [orphanAppointment],
        }));
        mount();
        let rescheduled;
        act(() => { rescheduled = latestContext.updateAppointment('orphan-1', { startTime: '11:00' }); });
        expect(rescheduled.ok).toBe(true);
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).appointments).toEqual([
            { ...orphanAppointment, startTime: '11:00' },
        ]);
    });

    it('Fase 2: registra walk-in sin teléfono en minuto fuera de cuadrícula, edita citas iniciadas y gestiona no_show', () => {
        vi.setSystemTime(new Date('2026-12-15T10:07:20-04:00'));
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            rules: { isEmergencyPaused: true, minLeadMinutes: 60 },
            clients: [{ id: 'cli-1', name: 'Carlos Méndez', phone: '+18095551420', visitsCount: 4, lastVisit: '2026-12-01' }],
            appointments: [],
        }));
        mount();

        // Público bloqueado por pausa y teléfono obligatorio en panel normal
        expect(latestContext.createPublicAppointment({
            ...beardTerms,
            ...validRecipient,
            date: '2026-12-15',
            startTime: '11:30',
        }).ok).toBe(false);
        expect(latestContext.createAppointment({
            ...beardTerms,
            clientName: 'Visitante',
            clientPhone: '',
            date: '2026-12-15',
            startTime: '10:30',
        })).toMatchObject({ ok: false, code: 'INVALID_CLIENT_DETAILS' });

        // Walk-in permitido a las 10:07 sin teléfono y con pausa activa
        let walkInResult;
        act(() => {
            walkInResult = latestContext.createAppointment({
                ...beardTerms,
                channel: 'walk_in',
                clientName: 'Pedro Presencial',
                clientPhone: '',
                date: '2026-12-15',
                startTime: '10:07',
                notes: 'Entró directo',
            });
        });
        expect(walkInResult).toMatchObject({
            ok: true,
            appointment: {
                clientName: 'Pedro Presencial',
                clientPhone: '',
                clientId: null,
                source: 'walk_in',
                startTime: '10:07',
                status: 'confirmed',
            },
        });

        // Avanza el reloj a las 10:15 (cita ya iniciada): permite editar notas, nombre y teléfono sin SLOT_UNAVAILABLE
        vi.setSystemTime(new Date('2026-12-15T10:15:00-04:00'));
        let edited;
        act(() => {
            edited = latestContext.updateAppointment(walkInResult.appointment.id, {
                clientName: 'Pedro Walk-in',
                clientPhone: '8095550177',
                notes: 'Fade medio con navaja',
            });
        });
        expect(edited).toMatchObject({
            ok: true,
            appointment: {
                clientName: 'Pedro Walk-in',
                clientPhone: '+18095550177',
                notes: 'Fade medio con navaja',
                startTime: '10:07',
            },
        });

        // Crea una cita futura a las 11:00: no_show rechazado antes de las 11:00 y aceptado a partir de las 11:00
        let futureResult;
        act(() => {
            futureResult = latestContext.createAppointment({
                ...beardTerms,
                clientName: 'Carlos Méndez',
                clientPhone: '+18095551420',
                clientId: 'cli-1',
                date: '2026-12-15',
                startTime: '11:00',
            });
        });
        expect(futureResult.ok).toBe(true);
        const visitsBefore = latestContext.clients.find((c) => c.id === 'cli-1').visitsCount;

        expect(latestContext.changeAppointmentStatus(futureResult.appointment.id, 'no_show'))
            .toMatchObject({ ok: false, code: 'APPOINTMENT_NOT_STARTED' });

        vi.setSystemTime(new Date('2026-12-15T11:05:00-04:00'));
        let noShowRes;
        act(() => {
            noShowRes = latestContext.changeAppointmentStatus(futureResult.appointment.id, 'no_show');
        });
        expect(noShowRes).toEqual({ ok: true });
        const savedNoShow = latestContext.appointments.find((a) => a.id === futureResult.appointment.id);
        expect(savedNoShow.status).toBe('no_show');
        expect(savedNoShow.noShowAt).toBe('2026-12-15T15:05:00.000Z');
        expect(latestContext.clients.find((c) => c.id === 'cli-1').visitsCount).toBe(visitsBefore);

        // no_show es estado final y libera el intervalo de las 11:00
        expect(latestContext.changeAppointmentStatus(savedNoShow.id, 'completed').ok).toBe(false);
        expect(latestContext.changeAppointmentStatus(savedNoShow.id, 'cancelled').ok).toBe(false);
        expect(latestContext.updateAppointment(savedNoShow.id, { notes: 'Cambio bloqueado' }).ok).toBe(false);
        expect(latestContext.getSlotsForDate('2026-12-15', 20, null, new Date(), 'walk_in').slots).toContain('11:05');
    });
});
