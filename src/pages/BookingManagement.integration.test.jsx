// @vitest-environment jsdom
import { Blob as NodeBlob } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '../constants/routes';
import { KorteProvider } from '../context/KorteContext';
import { useKorte } from '../context/useKorte';
import { getAppointmentServiceTerms } from '../utils/appointmentService';
import { getBookingPaymentQuote, BOOKING_PAYMENT_METHODS } from '../utils/bookingPayment';
import { REFUND_STATUSES } from '../utils/paymentLifecycle';
import { PAYMENT_MODES } from '../utils/paymentSettings';
import { GestionarReserva } from './GestionarReserva';
import { Horarios } from './Horarios';
import { Reservar } from './Reservar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';
const DATE = '2027-01-04';
const SERVICE = { id: 'cut', name: 'Corte', price: 500, durationMinutes: 25, isActive: true };
const BEARD = { id: 'beard', name: 'Barba', price: 200, durationMinutes: 20, isActive: true };
const BANK = {
    id: 'test-bank', bankName: 'Banco ficticio', holderName: 'Titular de prueba',
    accountType: 'Ahorros', accountNumber: '000042', currency: 'DOP', isActive: true,
};
const SCHEDULE = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((key) => ({
    key, label: key, isOpen: true, openTime: '09:15', closeTime: '17:00',
    breaks: [{ id: 'lunch', startTime: '11:00', endTime: '11:30', label: 'Nota privada del descanso' }],
}));

function Observer({ observe }) {
    const context = useKorte();
    useEffect(() => { observe(context); }, [context, observe]);
    return null;
}

describe('A6.4 · gestión pública de reservas', () => {
    let host;
    let root;
    let context;

    function seed(overrides = {}) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            shop: { name: 'Korte de prueba', slug: 'korte-demo' },
            services: [SERVICE, BEARD],
            schedule: SCHEDULE,
            rules: { minLeadMinutes: 0 },
            appointments: [],
            clients: [{ id: 'private', name: 'Ficha privada', phone: '+18095551001', notes: 'Nota interna', visitsCount: 0 }],
            ...overrides,
        }));
    }

    function mount(Page, entry = '/') {
        act(() => root.render(null));
        act(() => root.render(<MemoryRouter initialEntries={[entry]}><KorteProvider>
            <Observer observe={(value) => { context = value; }} />
            {Page && <Page />}
        </KorteProvider></MemoryRouter>));
    }

    function setClock(localTime) {
        act(() => { vi.setSystemTime(new Date(`${DATE}T${localTime}-04:00`)); });
    }

    function stored() {
        return JSON.parse(localStorage.getItem(STORAGE_KEY));
    }

    function invoke(action, ...args) {
        let result;
        act(() => { result = context[action](...args); });
        return result;
    }

    function book(startTime = '10:00', extra = {}) {
        return invoke('createPublicAppointment', {
            ...getAppointmentServiceTerms(SERVICE), date: DATE, startTime,
            clientName: 'Ana de prueba', clientPhone: '8095550102', notes: 'Nota de la reserva',
            ...extra,
        });
    }

    function reschedule(token, index, input) {
        return invoke('changePublicBooking', token, index, {
            action: 'reschedule', confirm: true, date: DATE, ...input,
        });
    }

    function view(token) { return context.getPublicBookingManagement(token); }

    function click(label) {
        const button = [...host.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
        expect(button).toBeDefined();
        act(() => button.click());
    }

    function setField(selector, value) {
        const input = host.querySelector(selector);
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
        act(() => {
            setter.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
    }

    beforeEach(() => {
        vi.useFakeTimers();
        setClock('08:00:00');
        localStorage.clear();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('muestra las condiciones antes de reservar y abre el enlace copiado tras recargar', async () => {
        seed({ rules: { minLeadMinutes: 0, cancelLeadMinutes: 30, rescheduleLeadMinutes: 60 } });
        mount(Reservar, ROUTES.RESERVAR);
        expect(host.textContent).toContain('cancelar con al menos 30 min');
        click('10:00');
        setField('#pub-client-name', 'Ana de prueba');
        setField('#pub-client-phone', '8095550102');
        act(() => host.querySelector('form.reservar-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        const link = host.querySelector(`a[href^="${ROUTES.GESTIONAR_RESERVA}#"]`).getAttribute('href');
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
        try {
            await act(async () => click('Copiar enlace de gestión'));
            expect(writeText).toHaveBeenCalledWith(new URL(link, location.origin).href);
        } finally {
            vi.unstubAllGlobals();
        }
        mount(GestionarReserva, link);
        expect(host.textContent).toContain('Korte de prueba');
        expect(host.textContent).toContain('Ana de prueba · Corte');
        expect(host.textContent).toContain('no proporciona autenticación ni autorización segura');
        expect(host.textContent).not.toContain('Ficha privada');
        click('Reprogramar cita');
        setField('select', '12:00');
        click('Confirmar reprogramación');
        expect(host.textContent).toContain('La cita quedó reprogramada.');
        expect(stored().appointments[0]).toMatchObject({ date: DATE, startTime: '12:00', durationMinutes: 25 });
    });

    it('permite configurar límites separados desde Horarios y rechaza políticas desactualizadas', () => {
        seed();
        mount(Horarios);
        setField('#cancel-lead', '30');
        setField('#reschedule-lead', '60');
        click('Guardar anticipación de autogestión');
        expect(stored().rules).toMatchObject({ cancelLeadMinutes: 30, rescheduleLeadMinutes: 60 });
        expect(invoke('updateBookingRules', { cancelLeadMinutes: -1 })).toMatchObject({ ok: false });
        expect(book()).toMatchObject({ ok: false, code: 'MANAGEMENT_TERMS_CHANGED' });
        expect(stored().appointments).toEqual([]);
    });

    it('rechaza teléfonos, IDs públicos, tokens desconocidos y miembros ajenos', () => {
        seed();
        mount();
        const first = book();
        const second = book('12:00', { clientName: 'Otra reserva' });
        for (const input of ['', first.appointment.id, '8095550102', 'Ana de prueba', crypto.randomUUID()]) {
            expect(view(input)).toMatchObject({ ok: false, code: 'MANAGEMENT_LINK_INVALID' });
        }
        const managed = view(first.managementToken);
        expect(managed.members).toHaveLength(1);
        expect(JSON.stringify(managed)).not.toMatch(/Otra reserva|Nota de la reserva|8095550102|clientId|paymentId|bookingGroupId/);
        expect(invoke('changePublicBooking', first.managementToken, 1, { action: 'cancel', confirm: true, revision: view(second.managementToken).members[0].revision })).toMatchObject({ ok: false, code: 'MANAGEMENT_LINK_INVALID' });
        mount(GestionarReserva, `${ROUTES.GESTIONAR_RESERVA}#${first.appointment.id}`);
        expect(host.querySelector('[role="alert"]').textContent).toContain('enlace de gestión no está disponible');
    });

    it('pide confirmación, conserva disponibilidad si falla la escritura y cancela una sola vez', () => {
        seed();
        mount();
        const booking = book();
        const token = booking.managementToken;
        const member = view(token).members[0];
        const input = { action: 'cancel', revision: member.revision };
        expect(invoke('changePublicBooking', token, 0, input)).toMatchObject({ ok: false, code: 'CONFIRMATION_REQUIRED' });
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota'); });
        expect(invoke('changePublicBooking', token, 0, { ...input, confirm: true })).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(context.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
        expect(stored().appointments).toEqual([booking.appointment]);
        write.mockRestore();

        mount(GestionarReserva, `${ROUTES.GESTIONAR_RESERVA}#${token}`);
        click('Cancelar cita');
        expect(stored().appointments[0].status).toBe('confirmed');
        click('Confirmar cancelación');
        expect(host.textContent).toContain('La cita quedó cancelada.');
        expect(context.getSlotsForDate(DATE, 25).slots).toContain('10:00');
        expect(invoke('changePublicBooking', token, 0, { ...input, confirm: true })).toMatchObject({ ok: false, code: 'MANAGEMENT_STALE' });
        expect(stored().appointments[0].publicManagementHistory).toHaveLength(1);
    });

    it('conserva los límites aceptados y aplica el corte exacto con la hora de Santo Domingo', () => {
        const policy = { cancelLeadMinutes: 30, rescheduleLeadMinutes: 60 };
        seed({ rules: { minLeadMinutes: 0, ...policy } });
        mount();
        const { managementToken: token } = book('10:00', { managementPolicy: policy });
        expect(invoke('updateBookingRules', { cancelLeadMinutes: 120, rescheduleLeadMinutes: 120 }).ok).toBe(true);
        setClock('09:00:00');
        expect(view(token).members[0]).toMatchObject({ cancelReason: '', rescheduleReason: '' });
        setClock('09:00:01');
        expect(view(token).members[0].rescheduleReason).toContain('60 min');
        setClock('09:30:00');
        expect(view(token).members[0].cancelReason).toBe('');
        const revision = view(token).members[0].revision;
        setClock('09:30:01');
        expect(invoke('changePublicBooking', token, 0, { action: 'cancel', confirm: true, revision }))
            .toMatchObject({ ok: false, code: 'MANAGEMENT_NOT_ALLOWED' });
        expect(view(token).policy).toEqual(policy);
    });

    it('sin reglas adicionales permite gestionar hasta el inicio y bloquea citas iniciadas y completadas', () => {
        seed();
        mount();
        const { appointment, managementToken: token } = book();
        setClock('09:59:59');
        expect(view(token).members[0]).toMatchObject({ cancelReason: '', rescheduleReason: '' });
        setClock('10:00:00');
        let { revision } = view(token).members[0];
        expect(invoke('changePublicBooking', token, 0, { action: 'cancel', confirm: true, revision }).error).toContain('ya comenzó');
        expect(invoke('changeAppointmentStatus', appointment.id, 'completed').ok).toBe(true);
        ({ revision } = view(token).members[0]);
        expect(reschedule(token, 0, { startTime: '12:00', revision }).error).toContain('completada');
    });

    it('revalida cuadrícula, descanso, bloqueo, anticipación, pausa y citas nuevas al reprogramar', () => {
        seed({
            rules: { minLeadMinutes: 60 },
            blockedDates: [{ mode: 'hours', startDate: DATE, endDate: DATE, startTime: '14:00', endTime: '14:30', reason: 'Bloqueo privado' }],
        });
        mount();
        const { managementToken: token, appointment } = book('12:00');
        setClock('09:20:00');
        const { revision } = view(token).members[0];
        const slots = context.getPublicRescheduleSlots(token, 0, DATE).slots;
        for (const time of ['09:30', '11:00', '14:00']) expect(slots).not.toContain(time);
        expect(slots).toContain('15:00');
        for (const startTime of ['12:15', '09:30', '11:00', '14:00']) {
            expect(reschedule(token, 0, { startTime, revision })).toMatchObject({ ok: false, code: 'SLOT_UNAVAILABLE' });
        }
        expect(book('15:00').ok).toBe(true);
        const overlap = reschedule(token, 0, { startTime: '15:00', revision });
        expect(overlap).toMatchObject({ ok: false, code: 'SLOT_UNAVAILABLE' });
        expect(overlap.error).not.toContain('Ana de prueba');
        expect(invoke('toggleEmergencyPause').ok).toBe(true);
        expect(reschedule(token, 0, { startTime: '15:30', revision }).error).toContain('agenda está pausada');
        expect(stored().appointments.find(({ id }) => id === appointment.id)).toEqual(appointment);
    });

    it('mantiene el original ante una escritura fallida o un cambio externo y registra una sola reprogramación', () => {
        seed();
        mount();
        const { managementToken: token, appointment } = book();
        const change = { startTime: '12:00', revision: view(token).members[0].revision };
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota'); });
        expect(reschedule(token, 0, change)).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(stored().appointments).toEqual([appointment]);
        write.mockRestore();
        expect(reschedule(token, 0, change)).toMatchObject({ ok: true });
        expect(reschedule(token, 0, change)).toMatchObject({ ok: false, code: 'MANAGEMENT_STALE' });
        expect(stored().appointments[0]).toMatchObject({
            ...appointment, startTime: '12:00', publicManagementHistory: [
                { action: 'reschedule', before: { date: DATE, startTime: '10:00' }, after: { date: DATE, startTime: '12:00' } },
            ],
        });
        const prior = stored();
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prior, rules: { ...prior.rules, isEmergencyPaused: true } }));
        expect(reschedule(token, 0, { startTime: '13:00', revision: view(token).members[0].revision })).toMatchObject({ ok: false, code: 'STALE_STATE' });
        expect(stored().appointments).toEqual(prior.appointments);
    });

    it('gestiona integrantes por separado y conserva el pago verificado, sus asignaciones y los límites de devolución', () => {
        seed({
            paymentSettings: {
                policy: { mode: PAYMENT_MODES.OPTIONAL_TRANSFER, proofLeadMinutes: 60, lastMinuteWindowMinutes: 15 },
                bankAccounts: [BANK],
            },
        });
        mount();
        const paymentTerms = getBookingPaymentQuote(context.paymentSettings, {
            method: BOOKING_PAYMENT_METHODS.TRANSFER, accountId: BANK.id, date: DATE,
            startTime: '10:00', now: new Date(), items: [SERVICE, BEARD],
        }).terms;
        const result = invoke('createPublicBookingGroup', {
            date: DATE, startTime: '10:00', clientPhone: '8095550102', paymentTerms, memberStartTimes: ['10:00', '10:25'],
            members: [
                { ...getAppointmentServiceTerms(SERVICE), clientName: 'Ana de prueba' },
                { ...getAppointmentServiceTerms(BEARD), clientName: 'Luis de prueba' },
            ],
        });
        expect(result.ok).toBe(true);
        const { managementToken: token, payment, appointments } = result;
        expect(view(token).members.map(({ startTime }) => startTime)).toEqual(['10:00', '10:25']);
        expect(invoke('submitDemoPaymentProof', payment.id, 0).ok).toBe(true);
        expect(view(token).members[0].cancelReason).toContain('pago requiere revisión');
        const proof = stored().payments[0].proof;
        expect(invoke('verifyBookingPayment', payment.id, {
            amountCents: payment.totalCents, confirmedManually: true, proofSubmittedAt: proof.submittedAt, proofAttempt: 0, effectiveNow: true,
        }).ok).toBe(true);
        const originalPayment = stored().payments[0];
        expect(JSON.stringify(view(token))).not.toContain(BANK.accountNumber);
        expect(reschedule(token, 1, { startTime: '12:30', revision: view(token).members[1].revision }).ok).toBe(true);
        expect(stored().appointments[0]).toEqual(appointments[0]);
        const cancelled = invoke('changePublicBooking', token, 0, { action: 'cancel', confirm: true, revision: view(token).members[0].revision });
        expect(cancelled).toMatchObject({ ok: true, manualRefund: true });
        expect(stored().appointments[1]).toMatchObject({ ...appointments[1], startTime: '12:30', status: 'confirmed' });
        expect(stored().payments).toEqual([originalPayment]);
        expect(stored().refunds).toBeUndefined();
        const refund = { requestId: 'refund-test', amountCents: 50001, status: REFUND_STATUSES.PENDING, reason: 'Prueba' };
        expect(invoke('recordBookingRefund', payment.id, appointments[0].id, refund).ok).toBe(false);
        expect(stored().refunds).toBeUndefined();
        mount(GestionarReserva, `${ROUTES.GESTIONAR_RESERVA}#${token}`);
        expect(host.textContent).toContain('la barbería debe gestionarla manualmente');
        expect(host.textContent).toContain('Luis de prueba');
    });

    it('descarga el calendario desde el comprobante y desde la gestión con el horario actualizado', async () => {
        vi.stubGlobal('crypto', webcrypto);
        vi.stubGlobal('Blob', NodeBlob);
        const createObjectURL = vi.fn(() => 'blob:korte-test');
        const revokeObjectURL = vi.fn();
        vi.stubGlobal('URL', class extends URL {
            static createObjectURL = createObjectURL;
            static revokeObjectURL = revokeObjectURL;
        });
        let filename;
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { filename = this.download; });
        seed({ shop: { name: 'Korte de prueba', slug: 'korte-demo', address: 'Calle pública 10' } });
        mount(Reservar, ROUTES.RESERVAR);
        click('10:00');
        setField('#pub-client-name', 'Ana de prueba');
        setField('#pub-client-phone', '8095550102');
        act(() => host.querySelector('form.reservar-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        const path = host.querySelector(`a[href^="${ROUTES.GESTIONAR_RESERVA}#"]`).getAttribute('href');
        const { appointments } = stored();

        async function download(number) {
            await act(async () => {
                click('Añadir a mi calendario');
                await vi.waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(number));
            });
            const blob = createObjectURL.mock.calls[number - 1][0];
            expect(blob.type).toBe('text/calendar;charset=utf-8');
            expect(filename).toBe('korte-reserva.ics');
            return (await blob.text()).replaceAll('\r\n ', '');
        }
        expect(host.textContent).toContain('no actualizan automáticamente tu calendario personal');
        const receipt = await download(1);
        expect(receipt).toContain('DTSTART:20270104T140000Z\r\nDTEND:20270104T142500Z');
        expect(receipt).toContain('LOCATION:Calle pública 10');
        expect(receipt).not.toContain('Ana de prueba');
        expect(receipt).not.toContain(appointments[0].id);
        expect(receipt).not.toContain(path.split('#')[1]);

        mount(GestionarReserva, path);
        click('Reprogramar cita');
        setField('select', '12:00');
        click('Confirmar reprogramación');
        const updated = await download(2);
        expect(updated).toContain('DTSTART:20270104T160000Z\r\nDTEND:20270104T162500Z');
        expect(updated.match(/^UID:.*$/m)[0]).toBe(receipt.match(/^UID:.*$/m)[0]);
        click('Cancelar cita');
        click('Confirmar cancelación');
        expect([...host.querySelectorAll('button')].map((button) => button.textContent.trim()))
            .not.toContain('Añadir a mi calendario');
    });

    it('exporta solo integrantes activos de una reserva familiar autorizada con transferencia', async () => {
        vi.stubGlobal('crypto', webcrypto);
        seed({
            paymentSettings: {
                policy: { mode: PAYMENT_MODES.OPTIONAL_TRANSFER, proofLeadMinutes: 60, lastMinuteWindowMinutes: 15 },
                bankAccounts: [BANK],
            },
        });
        mount();
        const paymentTerms = getBookingPaymentQuote(context.paymentSettings, {
            method: BOOKING_PAYMENT_METHODS.TRANSFER, accountId: BANK.id, date: DATE,
            startTime: '10:00', now: new Date(), items: [SERVICE, BEARD],
        }).terms;
        const result = invoke('createPublicBookingGroup', {
            date: DATE, startTime: '10:00', clientPhone: '8095550102', paymentTerms, memberStartTimes: ['10:00', '10:25'],
            members: [
                { ...getAppointmentServiceTerms(SERVICE), clientName: 'Ana de prueba' },
                { ...getAppointmentServiceTerms(BEARD), clientName: 'Luis de prueba' },
            ],
        });
        expect(result.ok).toBe(true);
        const { managementToken: token, appointments, payment } = result;
        expect(await context.exportPublicBookingCalendar(appointments[0].id)).toBeNull();
        const calendar = await context.exportPublicBookingCalendar(token);
        expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(2);
        expect(calendar).toContain('DTSTART:20270104T142500Z\r\nDTEND:20270104T144500Z');
        for (const privateValue of [BANK.holderName, payment.id, token, '+18095550102', 'Luis de prueba']) {
            expect(calendar).not.toContain(privateValue);
        }
        const nonUidLines = calendar.replaceAll('\r\n ', '').split('\r\n').filter((line) => !line.startsWith('UID:'));
        expect(nonUidLines.join('\r\n')).not.toContain(BANK.accountNumber);
        expect(invoke('changePublicBooking', token, 0, {
            action: 'cancel', confirm: true, revision: view(token).members[0].revision,
        }).ok).toBe(true);
        const remaining = await context.exportPublicBookingCalendar(token);
        expect(remaining.match(/BEGIN:VEVENT/g)).toHaveLength(1);
        expect(remaining).not.toContain('DTSTART:20270104T140000Z');
        expect(remaining).toContain('DTSTART:20270104T142500Z');
    });
});
