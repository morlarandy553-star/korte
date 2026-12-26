// @vitest-environment jsdom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { useKorte } from '../context/useKorte';
import { summarizeFinances } from '../utils/financialSummary';
import { BOOKING_PAYMENT_METHODS, getBookingPaymentQuote, getPaymentDeadline, PAYMENT_STATUSES } from '../utils/bookingPayment';
import { REFUND_STATUSES } from '../utils/paymentLifecycle';
import { PAYMENT_MODES } from '../utils/paymentSettings';
import { Calendario } from './Calendario';
import { Citas } from './Citas';
import { Estadisticas } from './Estadisticas';
import { Inicio } from './Inicio';
import { Reservar } from './Reservar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE = 'korte_app_state_v1';
const DATE = '2027-01-04';
const { IN_PERSON, OPTIONAL_TRANSFER, REQUIRED_TRANSFER } = PAYMENT_MODES;
const { TRANSFER } = BOOKING_PAYMENT_METHODS;
const services = [
    { id: 'cut', name: 'Corte', description: 'Corte de prueba', durationMinutes: 25, price: 450.1, isActive: true },
    { id: 'beard', name: 'Barba', description: 'Perfilado', durationMinutes: 20, price: 200.2, isActive: true },
];
const bank = {
    id: 'demo-bank', bankName: 'Banco Ficticio', holderName: 'Titular de prueba',
    accountType: 'Ahorros', accountNumber: '000042', currency: 'DOP', isActive: true,
};

function acceptService(service, clientName = 'Ana de prueba') {
    return {
        clientName, serviceId: service.id, serviceName: service.name, serviceDescription: service.description,
        durationMinutes: service.durationMinutes, price: service.price,
    };
}

function Observer({ observe }) {
    const context = useKorte();
    useEffect(() => { observe(context); }, [context, observe]);
    return null;
}

describe('A6.3.2 · reserva pública con anticipo', () => {
    let root;
    let host;
    let latest;

    function seed(mode, overrides) {
        localStorage.setItem(STORAGE, JSON.stringify({
            shop: { name: 'Korte de prueba', slug: 'korte-demo', whatsappPhone: '8095550100' },
            services,
            schedule: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((key) => ({
                key, label: key, isOpen: true, openTime: '09:00', closeTime: '17:00', breaks: [],
            })),
            rules: { minLeadMinutes: 0, bufferMinutes: 5, slotStepMinutes: 15 },
            appointments: [],
            paymentSettings: {
                policy: { mode, proofLeadMinutes: 60, lastMinuteWindowMinutes: 15 },
                bankAccounts: [bank, { ...bank, id: 'inactive-bank', accountNumber: '000043', bankName: 'Banco inactivo', isActive: false }],
            },
            ...overrides,
        }));
    }

    function mount(Page = Reservar) {
        act(() => root.render(<KorteProvider>
            <Observer observe={(context) => { latest = context; }} />
            <Page />
        </KorteProvider>));
    }

    function stored() { return JSON.parse(localStorage.getItem(STORAGE)); }

    function invoke(action, ...args) {
        let result;
        act(() => { result = latest[action](...args); });
        return result;
    }

    function click(selector) {
        const element = host.querySelector(selector);
        expect(element).not.toBeNull();
        act(() => element.click());
    }

    function clickText(selector, text) {
        const element = [...host.querySelectorAll(selector)].find((item) => item.textContent.trim() === text);
        expect(element).toBeDefined();
        act(() => element.click());
    }

    function setField(selector, value) {
        const element = host.querySelector(selector);
        expect(element).not.toBeNull();
        const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype
            : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        act(() => {
            setter.call(element, value);
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
        });
    }

    function fill(startTime = '10:00') {
        clickText('.reservar-slot', startTime);
        setField('#pub-client-name', 'Ana de prueba');
        setField('#pub-client-phone', '8095550102');
        setField('#pub-client-notes', 'Datos conservados');
    }

    function acceptTransfer() {
        if (host.querySelector('#booking-payment-method')?.value !== TRANSFER) setField('#booking-payment-method', TRANSFER);
        setField('#booking-bank-account', bank.id);
        click('#booking-accept-payment');
    }

    function quote(startTime, selected = services) {
        return getBookingPaymentQuote(latest.paymentSettings, {
            method: TRANSFER, accountId: bank.id, date: DATE, startTime, now: new Date(), items: selected,
        }).terms;
    }

    function groupPayload() {
        return {
            submissionId: 'test-family-at-10', date: DATE, startTime: '10:00', clientPhone: '8095550102',
            members: [acceptService(services[0]), acceptService(services[1], 'Luis de prueba')],
            memberStartTimes: ['10:00', '10:25'],
            paymentTerms: quote('10:00'),
        };
    }

    function asHistoricalHold(booking, proofLeadMinutes = 60) {
        const policy = { ...booking.payment.policy, mode: REQUIRED_TRANSFER, proofLeadMinutes };
        const date = booking.appointments[0].date;
        const startTime = booking.appointments[0].startTime;
        const { deadlineAt, deadlineKind } = getPaymentDeadline({ date, startTime, policy, now: new Date(booking.payment.createdAt) });
        const payment = { ...booking.payment, policy, deadlineAt, deadlineKind };
        const appointments = booking.appointments.map((appointment) => ({ ...appointment, paymentPolicy: policy, status: 'held' }));
        const state = stored();
        const replacement = JSON.stringify({
            ...state,
            payments: state.payments.map((item) => item.id === payment.id ? payment : item),
            appointments: state.appointments.map((item) => appointments.find((replacement) => replacement.id === item.id) ?? item),
        });
        localStorage.setItem(STORAGE, replacement);
        act(() => window.dispatchEvent(new StorageEvent('storage', { key: STORAGE, newValue: replacement })));
        return { ...booking, appointments, payment };
    }

    function bookFamily(mode = REQUIRED_TRANSFER) {
        seed(OPTIONAL_TRANSFER);
        mount();
        const result = invoke('createPublicBookingGroup', groupPayload());
        expect(result.ok).toBe(true);
        return mode === REQUIRED_TRANSFER ? asHistoricalHold(result) : result;
    }

    function reviewInput(payment = stored().payments[0], overrides) {
        return {
            amountCents: payment.totalCents, confirmedManually: true, proofSubmittedAt: payment.proof.submittedAt,
            proofAttempt: payment.proofHistory?.length ?? 0, effectiveNow: true, ...overrides,
        };
    }

    function submitProof(paymentId, expectedAttempts) {
        expect(invoke('submitDemoPaymentProof', paymentId, expectedAttempts).ok).toBe(true);
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2027-01-04T07:15:00-04:00'));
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
        vi.useRealTimers();
    });

    it.each([IN_PERSON, OPTIONAL_TRANSFER])('reserva presencialmente con la política %s sin crear un pago', (mode) => {
        seed(mode);
        mount();
        fill();
        if (mode === OPTIONAL_TRANSFER) {
            setField('#booking-payment-method', IN_PERSON);
            click('#booking-accept-payment');
        }
        click('button[type="submit"]');
        expect(stored().payments).toBeUndefined();
        expect(stored().appointments[0]).toMatchObject({ status: 'confirmed', paymentPolicy: { mode } });
        expect(host.textContent).toContain('Sin cobro registrado');
        expect(host.textContent).toContain(stored().appointments[0].id);
    });

    it('permite transferir opcionalmente sin fecha límite y simular un comprobante sin acreditar ingresos', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        fill();
        expect(host.textContent).not.toContain(bank.accountNumber);
        setField('#booking-payment-method', TRANSFER);
        expect(host.querySelector('#booking-bank-account').textContent).not.toContain('Banco inactivo');
        acceptTransfer();
        click('button[type="submit"]');
        const [appointment] = stored().appointments;
        expect(appointment.status).toBe('confirmed');
        expect(stored().payments[0]).toMatchObject({ deadlineAt: null, totalCents: 45010 });
        expect(host.querySelector('input[type="file"]')).toBeNull();
        clickText('button', 'Presentar comprobante simulado');
        const [payment] = stored().payments;
        expect(payment.status).toBe(PAYMENT_STATUSES.PENDING_VERIFICATION);
        expect(payment.proof).toEqual({ kind: 'demo', submittedAt: '2027-01-04T11:15:00.000Z' });
        expect(host.textContent).toContain('Pendiente de verificación');
        expect(host.textContent).not.toContain('Pago verificado');

        vi.setSystemTime(new Date('2027-01-04T11:00:00-04:00'));
        expect(invoke('changeAppointmentStatus', appointment.id, 'completed').ok).toBe(true);
        const summary = summarizeFinances({ ...latest, includesDate: () => true, now: new Date() });
        expect(summary).toMatchObject({ grossReceived: 0, completedUncollected: 45010 });
    });

    it('confirma una nueva transferencia opcional sin esperar el cobro y bloquea el horario', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        fill();
        acceptTransfer();
        click('button[type="submit"]');
        const [appointment] = stored().appointments;
        expect(appointment.status).toBe('confirmed');
        expect(host.textContent).toContain('¡Tu cita quedó confirmada!');
        expect(host.textContent).toContain('10:00 – 10:25');
        expect(host.textContent).toContain('Pendiente de pago');
        expect(host.textContent).toContain('450.10 DOP');
        expect(stored().payments[0]).toMatchObject({ status: 'pending-payment', deadlineAt: null });
        expect(latest.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
        expect(latest.getGroupSlotsForDate(DATE, [25, 20]).slots.map(({ startTime }) => startTime)).not.toContain('09:45');
        expect(invoke('createAppointment', {
            ...acceptService(services[0]), date: DATE, startTime: '10:15', clientPhone: '8095550103',
        }).ok).toBe(false);
        mount(Calendario);
        expect(host.textContent).toContain('Pendiente de pago');
        expect(host.querySelector('[data-kind="appointment"][data-start="10:00"]')).toBeTruthy();
        expect(host.querySelector('[data-kind="free"][data-start="10:00"]')).toBeNull();
    });

    it('copia el número con ceros y el importe exacto, y un doble envío solo registra una cita', async () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        fill();
        acceptTransfer();
        const writeText = vi.fn().mockResolvedValue(undefined);
        const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        try {
            await act(async () => {
                const buttons = [...host.querySelectorAll('.reservar-transfer button')];
                buttons[0].click();
                buttons[1].click();
            });
            expect(writeText.mock.calls).toEqual([['000042'], ['450.10']]);
        } finally {
            if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
            else delete navigator.clipboard;
        }
        const form = host.querySelector('form');
        act(() => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        expect(stored().appointments).toHaveLength(1);
        expect(stored().payments).toHaveLength(1);
    });

    it('guarda una familia y su pago indivisible con la distribución exacta y resiste envíos duplicados', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        const payload = groupPayload();
        const result = invoke('createPublicBookingGroup', payload);
        expect(result.ok).toBe(true);
        expect(invoke('createPublicBookingGroup', payload)).toMatchObject({ ok: false, code: 'DUPLICATE_SUBMISSION' });
        const { appointments, payments } = stored();
        expect(appointments.map(({ startTime }) => startTime)).toEqual(['10:00', '10:25']);
        expect(appointments.every((appointment) => appointment.status === 'confirmed' && appointment.paymentId === payments[0].id)).toBe(true);
        expect(payments).toHaveLength(1);
        expect(payments[0]).toMatchObject({
            totalCents: 65030, bookingGroupId: result.bookingGroupId, appointmentId: null,
            allocations: [
                { appointmentId: appointments[0].id, amountCents: 45010 },
                { appointmentId: appointments[1].id, amountCents: 20020 },
            ],
        });
    });

    it('conserva el formulario familiar al fallar la escritura y permite repetir el intento sin duplicados', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        clickText('.reservar-party__options button', '2');
        setField('#pub-member-service-2', 'beard');
        fill();
        setField('#pub-member-name-2', 'Luis de prueba');
        acceptTransfer();
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota de prueba'); });
        click('button[type="submit"]');
        expect(stored().appointments).toEqual([]);
        expect(stored().payments).toBeUndefined();
        expect(latest.appointments).toEqual([]);
        expect(host.querySelector('#pub-member-name-2').value).toBe('Luis de prueba');
        write.mockRestore();
        click('button[type="submit"]');
        expect(stored().appointments).toHaveLength(2);
        expect(stored().payments).toHaveLength(1);
        expect(host.textContent).toContain('¡Tu reserva familiar quedó confirmada!');
        expect(host.textContent).toContain('10:25 – 10:45');
    });

    it('rechaza toda la familia si un integrante está desactualizado o si cambió la secuencia', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        const payload = groupPayload();
        expect(invoke('updateService', 'beard', { description: 'Descripción nueva' }).ok).toBe(true);
        expect(invoke('createPublicBookingGroup', payload)).toMatchObject({ ok: false, code: 'SERVICE_TERMS_CHANGED' });
        const changedService = {
            ...payload,
            members: [payload.members[0], { ...payload.members[1], serviceDescription: 'Descripción nueva' }],
            memberStartTimes: [payload.startTime, '10:30'],
        };
        expect(invoke('createPublicBookingGroup', changedService)).toMatchObject({ ok: false, code: 'SLOT_TERMS_CHANGED' });
        expect(stored().appointments).toEqual([]);
        expect(stored().payments).toBeUndefined();
    });

    it('pide volver a elegir una cuenta editada y conserva los datos al actualizar catálogo y política', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        fill();
        acceptTransfer();
        expect(invoke('updateBankAccount', bank.id, { ...bank, accountNumber: '000077' }).ok).toBe(true);
        expect(host.querySelector('#booking-bank-account').value).toBe('');
        expect(host.textContent).toContain('La cuenta elegida cambió');
        expect(host.querySelector('button[type="submit"]').disabled).toBe(true);
        acceptTransfer();
        expect(invoke('updatePaymentPolicy', { proofLeadMinutes: 50 }).ok).toBe(true);
        expect(host.querySelector('#booking-accept-payment').checked).toBe(false);
        click('#booking-accept-payment');
        expect(invoke('updateService', 'cut', { price: 501.35, durationMinutes: 30, description: 'Corte actualizado' }).ok).toBe(true);
        expect(host.querySelector('button[type="submit"]').disabled).toBe(true);
        clickText('button', 'Aceptar condiciones actualizadas');
        expect(host.querySelector('#booking-accept-payment').checked).toBe(false);
        expect(host.querySelector('#pub-client-notes').value).toBe('Datos conservados');
        click('#booking-accept-payment');
        click('button[type="submit"]');
        expect(stored().payments[0]).toMatchObject({ totalCents: 50135, bankAccount: { accountNumber: '000077' }, policy: { proofLeadMinutes: 50 } });
        expect(stored().appointments[0]).toMatchObject({ durationMinutes: 30, serviceDescription: 'Corte actualizado' });
    });

    it('rechaza la política obsoleta y una cuenta desactivada al validar directamente el envío', () => {
        seed(OPTIONAL_TRANSFER, {
            paymentSettings: {
                policy: { mode: OPTIONAL_TRANSFER, proofLeadMinutes: 60, lastMinuteWindowMinutes: 15 },
                bankAccounts: [bank, { ...bank, id: 'other-bank', accountNumber: '001111' }],
            },
        });
        mount();
        const payload = groupPayload();
        expect(invoke('updatePaymentPolicy', { proofLeadMinutes: 45 }).ok).toBe(true);
        expect(invoke('createPublicBookingGroup', payload)).toMatchObject({ ok: false, code: 'PAYMENT_TERMS_CHANGED' });
        const latestTerms = quote('10:00');
        expect(invoke('setBankAccountActive', bank.id, false).ok).toBe(true);
        expect(invoke('createPublicBookingGroup', { ...payload, paymentTerms: latestTerms }))
            .toMatchObject({ ok: false, code: 'PAYMENT_ACCOUNT_UNAVAILABLE' });
        expect(stored().appointments).toEqual([]);
    });

    it.each([
        ['2027-01-04T13:00:00.000Z', true],
        ['2027-01-04T13:00:00.001Z', false],
    ])('respeta el límite exacto de presentación (%s)', (instant, accepted) => {
        const booked = bookFamily();
        expect(booked.ok).toBe(true);
        vi.setSystemTime(new Date(instant));
        expect(invoke('submitDemoPaymentProof', booked.payment.id).ok).toBe(accepted);
        expect(stored().appointments.every((appointment) => appointment.status === 'held')).toBe(true);
        expect(stored().payments[0].status).toBe(accepted ? 'pending-verification' : 'pending-payment');
    });

    it('ofrece efectivo para una política obligatoria heredada sin reescribir la configuración', () => {
        vi.setSystemTime(new Date('2027-01-04T09:45:00.001-04:00'));
        seed(REQUIRED_TRANSFER);
        mount();
        fill();
        expect(host.querySelector('#booking-bank-account')).toBeNull();
        click('button[type="submit"]');
        expect(stored().appointments[0]).toMatchObject({ status: 'confirmed', paymentPolicy: { mode: IN_PERSON } });
        expect(stored().paymentSettings.policy.mode).toBe(REQUIRED_TRANSFER);
        expect(stored().payments).toBeUndefined();
    });

    it('confirma la transferencia opcional a última hora aunque cambie el reloj después de elegir el turno', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        fill();
        acceptTransfer();
        vi.setSystemTime(new Date('2027-01-04T09:46:00-04:00'));
        click('button[type="submit"]');
        expect(stored().appointments[0]).toMatchObject({ status: 'confirmed', notes: 'Datos conservados' });
        expect(stored().payments[0]).toMatchObject({ deadlineAt: null, status: 'pending-payment' });
    });

    it('preserva instrucciones, vencimiento e historial si cambia la configuración después de reservar', () => {
        const booked = bookFamily();
        expect(booked.ok).toBe(true);
        expect(invoke('updatePaymentPolicy', { mode: IN_PERSON }).ok).toBe(true);
        expect(invoke('updateBankAccount', bank.id, { ...bank, accountNumber: '000077' }).ok).toBe(true);
        expect(invoke('setBankAccountActive', bank.id, false).ok).toBe(true);
        expect(invoke('deleteBankAccount', bank.id)).toMatchObject({ ok: false, code: 'BANK_ACCOUNT_REFERENCED' });
        expect(stored().payments[0]).toEqual(booked.payment);
        expect(stored().appointments).toEqual(booked.appointments);
        act(() => root.render(null));
        mount();
        expect(invoke('submitDemoPaymentProof', booked.payment.id)).toMatchObject({ ok: false, code: 'PAYMENT_UNAVAILABLE' });
        expect(latest.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
    });

    it('conserva el pago pendiente ante un fallo al simular el comprobante y acepta el reintento una vez', () => {
        const result = bookFamily();
        expect(result.ok).toBe(true);
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota de prueba'); });
        expect(invoke('submitDemoPaymentProof', result.payment.id)).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(stored().payments[0]).toEqual(result.payment);
        write.mockRestore();
        const retry = invoke('submitDemoPaymentProof', result.payment.id);
        expect(retry.payment.status).toBe('pending-verification');
        expect(invoke('submitDemoPaymentProof', result.payment.id).payment).toEqual(retry.payment);
        expect(stored().payments).toEqual([retry.payment]);
    });

    it('verifica un grupo una sola vez y conserva la prueba y el precio histórico', () => {
        const { payment, appointments } = bookFamily();
        expect(invoke('verifyBookingPayment', payment.id, { amountCents: payment.totalCents, confirmedManually: true }))
            .toMatchObject({ ok: false, code: 'INVALID_PAYMENT_TRANSITION' });
        submitProof(payment.id);
        const twoBeforeVerification = stored();
        const input = reviewInput();
        expect(invoke('verifyBookingPayment', payment.id, input).ok).toBe(true);
        const after = stored();
        expect(after.payments[0]).toEqual({
            ...twoBeforeVerification.payments[0], status: 'verified',
            verification: { kind: 'demo', method: TRANSFER, amountCents: 65030, receivedAt: new Date().toISOString(), verifiedAt: new Date().toISOString() },
        });
        expect(after.appointments).toEqual(appointments.map((appointment) => ({ ...appointment, status: 'confirmed' })));
        expect(invoke('verifyBookingPayment', payment.id, input).ok).toBe(true);
        expect(stored()).toEqual(after);
    });

    it.each([{ amountCents: 45010 }, { amountCents: 65031 }, { confirmedManually: false }])(
        'rechaza una confirmación incompleta o imprecisa: %o',
        (override) => {
            const { payment } = bookFamily();
            submitProof(payment.id);
            const before = stored();
            expect(invoke('verifyBookingPayment', payment.id, reviewInput(before.payments[0], override)))
                .toMatchObject({ ok: false, code: 'PAYMENT_AMOUNT_MISMATCH' });
            expect(stored()).toEqual(before);
        },
    );

    it('reemplaza solo el comprobante vigente al corregir un rechazo y protege los motivos internos', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        fill();
        acceptTransfer();
        click('button[type="submit"]');
        const [payment] = stored().payments;
        asHistoricalHold({ payment, appointments: stored().appointments });
        clickText('button', 'Presentar comprobante simulado');
        const input = reviewInput();
        expect(invoke('rejectBookingProof', payment.id, { ...input, reason: ' ' }))
            .toMatchObject({ ok: false, code: 'PAYMENT_REASON_REQUIRED' });
        expect(invoke('rejectBookingProof', payment.id, { ...input, reason: 'Motivo privado de prueba' }).ok).toBe(true);
        expect(host.textContent).toContain('Comprobante rechazado');
        expect(host.textContent).not.toContain('Motivo privado de prueba');
        expect(JSON.stringify(latest.getPublicPaymentReceipt(payment.id))).not.toContain('Motivo privado de prueba');
        expect(invoke('submitDemoPaymentProof', payment.id, 0).ok).toBe(false);
        clickText('button', 'Presentar otro comprobante simulado');
        expect(host.textContent).toContain('Pendiente de verificación');
        const corrected = stored().payments[0];
        expect(corrected.proofHistory).toEqual([
            { kind: 'demo', submittedAt: input.proofSubmittedAt, rejectedAt: new Date().toISOString(), reason: 'Motivo privado de prueba' },
        ]);
        expect(invoke('verifyBookingPayment', payment.id, input))
            .toMatchObject({ ok: false, code: 'PAYMENT_PROOF_CHANGED' });
        expect(stored().appointments[0].status).toBe('held');
    });

    it.each(['keep', 'cancel'])('requiere la decisión %s tras un comprobante rechazado y vencido', (action) => {
        const { payment } = bookFamily();
        submitProof(payment.id);
        const printed = reviewInput();
        expect(invoke('rejectBookingProof', payment.id, { ...printed, reason: 'No coincide la referencia' }).ok).toBe(true);
        expect(invoke('decideRejectedPayment', payment.id, { confirmed: true, action, reason: 'Revisión de prueba' }).ok).toBe(false);
        act(() => vi.advanceTimersByTime(105 * 60 * 1000));
        expect(invoke('submitDemoPaymentProof', payment.id, 1)).toMatchObject({ ok: false, code: 'PAYMENT_DEADLINE_PASSED' });
        expect(stored().appointments.every((appointment) => appointment.status === 'held')).toBe(true);
        const resolution = { confirmed: true, action, reason: 'Revisión de prueba' };
        expect(invoke('decideRejectedPayment', payment.id, { ...resolution, confirmed: false }).ok).toBe(false);
        expect(invoke('decideRejectedPayment', payment.id, resolution).ok).toBe(true);
        expect(stored().payments[0]).toMatchObject({ status: 'proof-rejected', resolution: { action }, proofHistory: [{ reason: 'No coincide la referencia' }] });
        expect(stored().payments[0]).not.toHaveProperty('verification');
        expect(stored().appointments.every((appointment) => appointment.status === (action === 'keep' ? 'confirmed' : 'cancelled'))).toBe(true);
        expect(latest.getSlotsForDate(DATE, 25).slots.includes('10:00')).toBe(action === 'cancel');
        const after = stored();
        expect(invoke('decideRejectedPayment', payment.id, resolution).ok).toBe(true);
        expect(stored()).toEqual(after);
    });

    it('mantiene la retención de un comprobante a tiempo y permite verificarlo después del plazo', () => {
        const { payment } = bookFamily();
        submitProof(payment.id);
        act(() => vi.advanceTimersByTime(110 * 60 * 1000));
        expect(stored().appointments.every((appointment) => appointment.status === 'held')).toBe(true);
        expect(stored().payments[0].status).toBe('pending-verification');
        expect(latest.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        expect(stored().payments[0].status).toBe('verified');
        expect(latest.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
    });

    it('libera todo el bloque justo al vencer si faltó el comprobante y mantiene el historial', () => {
        const { payment, appointments } = bookFamily();
        act(() => vi.advanceTimersByTime(105 * 60 * 1000 - 1));
        expect(stored().payments[0].status).toBe('pending-payment');
        expect(latest.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
        act(() => vi.advanceTimersByTime(1));
        const after = stored();
        expect(after.payments[0]).toEqual({ ...payment, status: 'expired', expiredAt: '2027-01-04T13:00:00.000Z' });
        expect(after.appointments).toEqual(appointments.map((appointment) => ({
            ...appointment, status: 'cancelled', cancelledAt: '2027-01-04T13:00:00.000Z', cancellationReason: 'payment-expired',
        })));
        expect(latest.getSlotsForDate(DATE, 25).slots).toContain('10:00');
        expect(invoke('reconcilePaymentDeadlines').ok).toBe(true);
        expect(stored()).toEqual(after);
    });

    it('reconcilia al cargar y conserva literalmente las citas ya completadas o canceladas', () => {
        const booking = bookFamily();
        const atRest = stored();
        expect(invoke('changeAppointmentStatus', booking.appointments[1].id, 'cancelled').ok).toBe(true);
        const cancelled = stored().appointments[1];
        const completed = { ...booking.appointments[0], status: 'completed', notes: 'Historial preexistente' };
        act(() => root.render(null));
        localStorage.setItem(STORAGE, JSON.stringify({ ...atRest, appointments: [completed, cancelled] }));
        vi.setSystemTime(new Date('2027-01-04T09:01:00-04:00'));
        mount();
        expect(stored().payments[0].status).toBe('expired');
        expect(stored().appointments).toEqual([completed, cancelled]);
    });

    it('conserva las reservas opcionales y presenciales cuando avanza el reloj', () => {
        const { payment } = bookFamily(OPTIONAL_TRANSFER);
        const input = {
            ...acceptService(services[0]), date: DATE, startTime: '11:00', clientPhone: '8095550199',
        };
        const settings = latest.paymentSettings;
        input.paymentTerms = getBookingPaymentQuote(settings, { ...input, method: IN_PERSON }).terms;
        expect(invoke('createPublicAppointment', input).ok).toBe(true);
        const before = stored();
        act(() => vi.advanceTimersByTime(290 * 60 * 1000));
        expect(stored()).toEqual(before);
        expect(stored().payments).toEqual([payment]);
    });

    it('no libera el horario si falla guardar el vencimiento y lo libera al reintentar', () => {
        bookFamily();
        const atRest = stored();
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota de prueba'); });
        act(() => vi.advanceTimersByTime(105 * 60 * 1000));
        expect(stored()).toEqual(atRest);
        expect(latest.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
        expect(latest.paymentDeadlineError).toContain('continúan retenidos');
        write.mockRestore();
        act(() => vi.advanceTimersByTime(15_000));
        expect(stored().payments[0].status).toBe('expired');
        expect(latest.getSlotsForDate(DATE, 25).slots).toContain('10:00');
    });

    it('rechaza reprogramar una retención antes del vencimiento y conserva el plazo al moverla', () => {
        seed(OPTIONAL_TRANSFER);
        mount();
        expect(invoke('updatePaymentPolicy', { proofLeadMinutes: 15 }).ok).toBe(true);
        const draft = {
            ...acceptService(services[0]), date: DATE, startTime: '10:00', clientPhone: '8095550102',
            paymentTerms: quote('10:00', [services[0]]),
        };
        const booked = invoke('createPublicAppointment', draft);
        const { appointments: [appointment], payment } = asHistoricalHold({ ...booked, appointments: [booked.appointment] }, 15);
        expect(payment.deadlineAt).toBe('2027-01-04T13:45:00.000Z');
        expect(invoke('updateAppointment', appointment.id, { startTime: '09:30' }))
            .toMatchObject({ ok: false, code: 'PAYMENT_DEADLINE_CONFLICT' });
        expect(invoke('updateAppointment', appointment.id, { startTime: '10:30' }).ok).toBe(true);
        expect(stored().payments[0]).toEqual(payment);
        expect(stored().appointments[0]).toEqual({ ...appointment, startTime: '10:30' });
    });

    it('concilia la cancelación individual anterior a verificar sin inventar cobros ni devoluciones', () => {
        const { payment, appointments } = bookFamily();
        submitProof(payment.id);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'cancelled').ok).toBe(true);
        const review = reviewInput();
        expect(invoke('verifyBookingPayment', payment.id, review)).toMatchObject({ ok: false, code: 'PAYMENT_RECONCILIATION_REQUIRED' });
        const refund = { requestId: 'one', status: REFUND_STATUSES.PENDING, amountCents: 20020, reason: 'Prueba' };
        expect(invoke('recordBookingRefund', payment.id, appointments[1].id, refund))
            .toMatchObject({ ok: false, code: 'REFUND_NOT_ELIGIBLE' });
        expect(stored().refunds).toBeUndefined();
        expect(stored().payments[0].totalCents).toBe(65030);
        expect(invoke('verifyBookingPayment', payment.id, { ...review, confirmCancelledAllocations: true }).ok).toBe(true);
        expect(stored().appointments.map(({ status }) => status)).toEqual(['confirmed', 'cancelled']);
    });

    it('registra devolución individual, reserva el saldo pendiente y evita duplicar pagos o devoluciones', () => {
        const { payment, appointments } = bookFamily();
        submitProof(payment.id);
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        const originalPayment = stored().payments[0];
        const [parent, child] = appointments;
        expect(invoke('changeAppointmentStatus', child.id, 'cancelled').ok).toBe(true);
        const refund = { requestId: 'first', status: REFUND_STATUSES.PENDING, amountCents: 12020, reason: 'Cita cancelada' };
        expect(invoke('recordBookingRefund', payment.id, parent.id, refund)).toMatchObject({ ok: false, code: 'REFUND_NOT_ELIGIBLE' });
        expect(invoke('recordBookingRefund', payment.id, child.id, { ...refund, amountCents: -1 })).toMatchObject({ ok: false, code: 'INVALID_REFUND' });
        expect(invoke('recordBookingRefund', payment.id, child.id, { ...refund, amountCents: 20021 })).toMatchObject({ ok: false, code: 'REFUND_EXCEEDS_BALANCE' });
        expect(invoke('recordBookingRefund', payment.id, child.id, refund).ok).toBe(true);
        expect(invoke('recordBookingRefund', payment.id, child.id, refund).ok).toBe(true);
        expect(invoke('recordBookingRefund', payment.id, child.id, { ...refund, amountCents: 12019 }))
            .toMatchObject({ ok: false, code: 'DUPLICATE_REFUND_ID' });
        expect(invoke('completeBookingRefund', refund.requestId, {})).toMatchObject({ ok: false, code: 'REFUND_CONFIRMATION_REQUIRED' });
        expect(invoke('completeBookingRefund', refund.requestId, { confirmedManually: true, effectiveNow: true }).ok).toBe(true);
        expect(invoke('completeBookingRefund', refund.requestId, { confirmedManually: true, effectiveNow: true }).ok).toBe(true);
        const remaining = { ...refund, requestId: 'remaining', amountCents: 8000, status: REFUND_STATUSES.RECORDED };
        expect(invoke('recordBookingRefund', payment.id, child.id, { ...remaining, amountCents: 8001, confirmedManually: true }))
            .toMatchObject({ ok: false, code: 'REFUND_EXCEEDS_BALANCE' });
        expect(invoke('recordBookingRefund', payment.id, child.id, remaining)).toMatchObject({ ok: false, code: 'REFUND_CONFIRMATION_REQUIRED' });
        expect(invoke('recordBookingRefund', payment.id, child.id, { ...remaining, confirmedManually: true, effectiveNow: true }).ok).toBe(true);
        expect(stored().refunds.map((item) => [item.appointmentId, item.amountCents, item.status])).toEqual([
            [child.id, 12020, 'recorded'], [child.id, 8000, 'recorded'],
        ]);
        expect(stored().payments).toEqual([originalPayment]);
        expect(stored().appointments.map(({ status, price }) => [status, price])).toEqual([['confirmed', 450.1], ['cancelled', 200.2]]);
    });

    it('registra sin devolución como decisión independiente y evita volver a devolver saldo', () => {
        const { payment, appointments } = bookFamily();
        submitProof(payment.id);
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        const [, child] = appointments;
        expect(invoke('changeAppointmentStatus', child.id, 'cancelled').ok).toBe(true);
        const decision = { requestId: 'waive', status: REFUND_STATUSES.WAIVED, amountCents: 0, reason: 'Política de prueba' };
        expect(invoke('recordBookingRefund', payment.id, child.id, decision).ok).toBe(true);
        expect(invoke('recordBookingRefund', payment.id, child.id, { ...decision, requestId: 'another', amountCents: 100, status: REFUND_STATUSES.PENDING }))
            .toMatchObject({ ok: false, code: 'REFUND_ALREADY_RESOLVED' });
        expect(stored().refunds).toEqual([expect.objectContaining({ appointmentId: child.id, status: 'waived', amountCents: 0 })]);
    });

    it('mantiene pagos y citas si falla la verificación o la escritura de una devolución', () => {
        const { payment, appointments } = bookFamily();
        submitProof(payment.id);
        const beforeVerify = stored();
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota de prueba'); });
        expect(invoke('verifyBookingPayment', payment.id, reviewInput())).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(stored()).toEqual(beforeVerify);
        write.mockRestore();
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'cancelled').ok).toBe(true);
        const beforeRefund = stored();
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota de prueba'); });
        expect(invoke('recordBookingRefund', payment.id, appointments[1].id, {
            requestId: 'refund', status: REFUND_STATUSES.PENDING, amountCents: 20020, reason: 'Cita cancelada',
        })).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(stored()).toEqual(beforeRefund);
    });

    it.each([
        (payment) => [payment, { ...payment }],
        (payment) => [{ ...payment, allocations: [{ ...payment.allocations[0], amountCents: 1 }, payment.allocations[1]] }],
    ])('conserva pagos ambiguos o corruptos y no libera sus intervalos', (corrupt) => {
        const { payment } = bookFamily();
        const data = { ...stored(), payments: corrupt(payment) };
        act(() => root.render(null));
        localStorage.setItem(STORAGE, JSON.stringify(data));
        vi.setSystemTime(new Date('2027-01-04T09:05:00-04:00'));
        mount();
        expect(latest.paymentHistoryIssues).toBe(true);
        expect(latest.managedPayments).toEqual([]);
        expect(invoke('verifyBookingPayment', payment.id, { amountCents: 65030, confirmedManually: true }))
            .toMatchObject({ ok: false, code: 'UNVERIFIED_PAYMENT_HISTORY' });
        expect(latest.getSlotsForDate(DATE, 25).slots).not.toContain('10:00');
        expect(stored()).toEqual(data);
    });

    it('muestra el pago en Citas, permite filtrar y enlaza la gestión desde Calendario', () => {
        const { payment, bookingGroupId } = bookFamily();
        submitProof(payment.id);
        mount(Calendario);
        expect(host.querySelector('a[href="/citas#pagos"]').textContent).toBe('Gestionar pagos');
        expect(host.querySelectorAll('.agenda-family')).toHaveLength(1);
        expect(host.querySelector('.agenda-family').textContent).toContain('Total · RD$650.30');
        expect(host.querySelectorAll('.agenda-appointment')).toHaveLength(2);
        expect(host.textContent).toContain('Pendiente de verificación');
        mount(Citas);
        const panel = host.querySelector('#pagos');
        expect(panel.textContent).toContain(bookingGroupId);
        expect(panel.textContent).toContain(bank.accountNumber);
        expect(panel.textContent).toContain('RD$ 200.20');
        setField('#pagos select', 'verified');
        expect(panel.textContent).toContain('No hay pagos con ese estado.');
        setField('#pagos select', 'pending-verification');
        clickText('#pagos button', 'Verificar comprobante');
        setField('#pagos input[inputmode="decimal"]', '650.30');
        act(() => [...panel.querySelectorAll('form input[type="checkbox"]')].at(-1).click());
        clickText('#pagos button', 'Registrar verificación simulada');
        setField('#pagos select', 'verified');
        expect(panel.textContent).toContain('Pago verificado');
        expect(stored().payments[0].status).toBe('verified');
    });

    it('usa la misma llave en un doble envío de una devolución manual desde Citas', () => {
        const { payment, appointments } = bookFamily();
        submitProof(payment.id);
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'cancelled').ok).toBe(true);
        mount(Citas);
        setField('#pagos .payment-record select', REFUND_STATUSES.RECORDED);
        setField('#pagos input[inputmode="decimal"]', '10,00');
        setField('#pagos textarea', 'Devolución parcial de prueba');
        click('#pagos input[type="checkbox"]');
        const form = host.querySelector('#pagos form');
        act(() => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        expect(stored().refunds).toEqual([expect.objectContaining({
            appointmentId: appointments[1].id, amountCents: 1000, status: 'recorded',
        })]);
        expect(host.querySelector('#pagos').textContent).toContain('Devolución registrada');
    });

    it('bloquea nuevas devoluciones si el historial tiene registros duplicados y conserva el original', () => {
        const { payment, appointments } = bookFamily();
        submitProof(payment.id);
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'cancelled').ok).toBe(true);
        const refund = { requestId: 'historic', status: REFUND_STATUSES.PENDING, amountCents: 10000, reason: 'Prueba' };
        expect(invoke('recordBookingRefund', payment.id, appointments[1].id, refund).ok).toBe(true);
        const data = stored();
        data.refunds.push({ ...data.refunds[0] });
        act(() => root.render(null));
        localStorage.setItem(STORAGE, JSON.stringify(data));
        mount();
        expect(latest.refundsVerifiable).toBe(false);
        expect(invoke('completeBookingRefund', refund.requestId, { confirmedManually: true }))
            .toMatchObject({ ok: false, code: 'UNVERIFIED_PAYMENT_HISTORY' });
        expect(invoke('recordBookingRefund', payment.id, appointments[1].id, { ...refund, requestId: 'new' }))
            .toMatchObject({ ok: false, code: 'UNVERIFIED_PAYMENT_HISTORY' });
        expect(stored()).toEqual(data);
    });

    it('registra efectivo con fecha efectiva, completa y acredita una visita en la misma escritura', () => {
        seed(IN_PERSON, { clients: [{ id: 'cash-client', name: 'Ana de prueba', phone: '+18095550102', visitsCount: 2, lastVisit: '' }] });
        mount();
        const saved = invoke('createAppointment', {
            ...acceptService(services[0]), clientId: 'cash-client', date: DATE, startTime: '10:00', clientPhone: '8095550102',
        });
        expect(saved.ok).toBe(true);
        vi.setSystemTime(new Date('2027-01-04T10:30:00-04:00'));
        const before = stored();
        const input = { method: IN_PERSON, amountCents: 45010, confirmedManually: true, effectiveNow: true, complete: true };
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('Cuota de prueba'); });
        expect(invoke('collectAppointmentPayment', saved.appointment.id, input)).toMatchObject({ ok: false, code: 'STORAGE_WRITE_FAILED' });
        expect(stored()).toEqual(before);
        expect(invoke('collectAppointmentPayment', saved.appointment.id, input).ok).toBe(true);
        expect(write).toHaveBeenCalledTimes(2);
        expect(stored().appointments[0]).toMatchObject({ status: 'completed', price: 450.1, paymentId: stored().payments[0].id });
        expect(stored().clients[0].visitsCount).toBe(3);
        expect(stored().payments[0]).toMatchObject({
            method: IN_PERSON, currency: 'DOP', status: 'verified', bankAccountId: null,
            verification: { amountCents: 45010, receivedAt: '2027-01-04T14:30:00.000Z' },
        });
        expect(invoke('collectAppointmentPayment', saved.appointment.id, input)).toMatchObject({ ok: false, code: 'PAYMENT_ALREADY_COLLECTED' });
        expect(stored().payments).toHaveLength(1);
        expect(stored().clients[0].visitsCount).toBe(3);
    });

    it('completa sin cobrar y permite registrar después el importe histórico completo', () => {
        seed(IN_PERSON);
        mount();
        fill();
        click('button[type="submit"]');
        const [appointment] = stored().appointments;
        vi.setSystemTime(new Date('2027-01-04T11:30:00-04:00'));
        expect(invoke('changeAppointmentStatus', appointment.id, 'completed').ok).toBe(true);
        expect(stored().payments).toBeUndefined();
        const collect = { method: IN_PERSON, amountCents: 45010, confirmedManually: true };
        expect(invoke('collectAppointmentPayment', appointment.id, { ...collect, amountCents: 100, effectiveNow: true }))
            .toMatchObject({ ok: false, code: 'PAYMENT_AMOUNT_MISMATCH' });
        expect(invoke('collectAppointmentPayment', appointment.id, collect)).toMatchObject({ ok: false, code: 'PAYMENT_EFFECTIVE_TIME_REQUIRED' });
        expect(invoke('collectAppointmentPayment', appointment.id, { ...collect, effectiveAt: '2027-01-04T18:00:00.000Z' }))
            .toMatchObject({ ok: false, code: 'PAYMENT_EFFECTIVE_TIME_REQUIRED' });
        expect(invoke('collectAppointmentPayment', appointment.id, { ...collect, effectiveAt: '2027-01-04T15:00:00.000Z' }).ok).toBe(true);
        expect(stored().payments[0].verification).toMatchObject({
            receivedAt: '2027-01-04T15:00:00.000Z', verifiedAt: '2027-01-04T15:30:00.000Z',
        });
        expect(stored().appointments[0].status).toBe('completed');
    });

    it('verifica el total familiar al llegar sin exigir comprobante y completa después sin volver a cobrar', () => {
        const { payment, appointments } = bookFamily(OPTIONAL_TRANSFER);
        vi.setSystemTime(new Date('2027-01-04T09:59:00-04:00'));
        const transfer = { method: TRANSFER, amountCents: payment.totalCents, confirmedManually: true, effectiveNow: true };
        expect(invoke('collectAppointmentPayment', appointments[0].id, transfer).ok).toBe(true);
        const [receipt] = stored().payments;
        expect(receipt).toMatchObject({ id: payment.id, proof: null, status: 'verified', totalCents: 65030, allocations: payment.allocations });
        expect(stored().appointments.map((appointment) => appointment.status)).toEqual(['confirmed', 'confirmed']);
        vi.setSystemTime(new Date('2027-01-04T11:00:00-04:00'));
        expect(invoke('changeAppointmentStatus', appointments[0].id, 'completed').ok).toBe(true);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'completed').ok).toBe(true);
        expect(stored().payments).toEqual([receipt]);
        expect(summarizeFinances({ ...latest, includesDate: () => true, now: new Date() })).toMatchObject({
            completedValue: 65030, completedUncollected: 0, grossReceived: 65030,
        });
    });

    it('concilia los indicadores de Inicio y Estadísticas con el mismo cobro familiar y precio histórico', () => {
        const { payment, appointments } = bookFamily(OPTIONAL_TRANSFER);
        submitProof(payment.id);
        mount(() => <MemoryRouter><Inicio /><Estadisticas /></MemoryRouter>);
        const summaries = [...host.querySelectorAll('[aria-label="Resumen financiero"]')];
        const daily = () => [...host.querySelectorAll('[aria-label="Resumen del día"] dd')].map((item) => item.textContent);
        expect(daily()).toEqual(['RD$0', 'RD$650.30', '2', 'RD$0']);
        expect(host.querySelector('[aria-label="Resumen del día"]').textContent).toContain('en verificación (saldo actual) · RD$650.30');
        const rows = host.querySelectorAll('.inicio-agenda li');
        expect(rows).toHaveLength(2);
        for (const [index, appointment] of appointments.entries()) {
            expect(rows[index].textContent).toContain(appointment.clientName);
            expect(rows[index].textContent).toContain(`Grupo ${index + 1}/2`);
        }
        function verifyMetric(label, value) {
            expect(summaries).toHaveLength(2);
            for (const summary of summaries) {
                const metric = [...summary.querySelectorAll('dt')].find((term) => term.textContent === label);
                expect(metric.nextElementSibling.querySelector('strong').textContent).toBe(`RD$ ${value}`);
            }
        }
        verifyMetric('Dinero efectivamente recibido', '0.00');
        verifyMetric('Transferencias pendientes de verificación (actual)', '650.30');
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        expect(invoke('updateService', services[0].id, { price: 900 }).ok).toBe(true);
        expect(daily()).toEqual(['RD$650.30', 'RD$650.30', '2', 'RD$0']);
        expect(host.querySelector('[aria-label="Próxima cita"]').textContent).toContain('Pago verificado');
        vi.setSystemTime(new Date('2027-01-04T11:00:00-04:00'));
        expect(invoke('changeAppointmentStatus', appointments[0].id, 'completed').ok).toBe(true);
        expect(daily()).toEqual(['RD$650.30', 'RD$650.30', '1', 'RD$0']);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'completed').ok).toBe(true);
        vi.setSystemTime(new Date('2027-01-05T02:00:00Z'));
        act(() => window.dispatchEvent(new Event('focus')));
        clickText('.stats-periods button', 'Últimos 7 días');
        verifyMetric('Valor de servicios completados', '650.30');
        verifyMetric('Dinero efectivamente recibido', '650.30');
        verifyMetric('Cobros netos', '650.30');
        verifyMetric('Servicios completados pendientes de cobro registrado', '0.00');
        expect(daily()).toEqual(['RD$650.30', 'RD$650.30', '0', 'RD$0']);
        expect(stored().payments).toHaveLength(1);
    });

    it('Inicio retira solo la asignación cancelada de una familia con anticipo verificado', () => {
        const { payment, appointments } = bookFamily(OPTIONAL_TRANSFER);
        submitProof(payment.id);
        expect(invoke('verifyBookingPayment', payment.id, reviewInput()).ok).toBe(true);
        const original = stored().payments;
        mount(() => <MemoryRouter><Inicio /></MemoryRouter>);
        const daily = () => [...host.querySelectorAll('.inicio-totals dd')].map((item) => item.textContent);
        expect(daily()).toEqual(['RD$650.30', 'RD$650.30', '2', 'RD$0']);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'cancelled').ok).toBe(true);
        expect(daily()).toEqual(['RD$650.30', 'RD$450.10', '1', 'RD$0']);
        expect(stored().payments).toEqual(original);
    });

    it('exige motivo para una transferencia verificada tarde y conserva cuándo se recibió realmente', () => {
        const { payment, appointments } = bookFamily(OPTIONAL_TRANSFER);
        vi.setSystemTime(new Date('2027-01-04T10:45:00-04:00'));
        const input = {
            method: TRANSFER, amountCents: payment.totalCents, confirmedManually: true, effectiveAt: '2027-01-04T13:59:00.000Z', complete: true,
        };
        const before = stored();
        expect(invoke('collectAppointmentPayment', appointments[0].id, input)).toMatchObject({ ok: false, code: 'LATE_TRANSFER_REQUIRES_REASON' });
        expect(stored()).toEqual(before);
        expect(invoke('collectAppointmentPayment', appointments[0].id, { ...input, exceptionReason: 'El servicio ya se había realizado al revisar la cuenta.' }).ok).toBe(true);
        expect(stored().payments[0].verification).toMatchObject({
            receivedAt: '2027-01-04T13:59:00.000Z', verifiedAt: '2027-01-04T14:45:00.000Z', exceptionReason: expect.any(String),
        });
        expect(stored().appointments.map((appointment) => appointment.status)).toEqual(['completed', 'confirmed']);
    });

    it('permite efectivo después de conciliar y conserva el comprobante rechazado y las instrucciones', () => {
        const { payment, appointments } = bookFamily(OPTIONAL_TRANSFER);
        const cash = { method: IN_PERSON, amountCents: payment.totalCents, confirmedManually: true, effectiveNow: true };
        expect(invoke('collectAppointmentPayment', appointments[0].id, cash).ok).toBe(false);
        expect(invoke('switchTransferToCash', payment.id, {}).code).toBe('TRANSFER_RECONCILIATION_REQUIRED');
        submitProof(payment.id);
        expect(invoke('switchTransferToCash', payment.id, { reconciled: true }).code).toBe('PAYMENT_CANNOT_SWITCH');
        expect(invoke('rejectBookingProof', payment.id, { ...reviewInput(), reason: 'El banco no reportó fondos' }).ok).toBe(true);
        expect(invoke('switchTransferToCash', payment.id, { reconciled: true }).ok).toBe(true);
        expect(invoke('submitDemoPaymentProof', payment.id, 1).ok).toBe(false);
        expect(invoke('collectAppointmentPayment', appointments[0].id, cash).ok).toBe(true);
        expect(stored().payments).toHaveLength(1);
        expect(stored().payments[0]).toMatchObject({
            id: payment.id, bankAccount: payment.bankAccount, method: TRANSFER, cashSwitch: { reconciled: true },
            allocations: payment.allocations, proofHistory: [{ reason: 'El banco no reportó fondos' }],
            verification: { method: IN_PERSON, amountCents: 65030 },
        });
        expect(invoke('switchTransferToCash', payment.id, { reconciled: true }).ok).toBe(false);
    });

    it('registra una transferencia comprobada elegida en la barbería aunque la reserva original fuera en efectivo', () => {
        seed(IN_PERSON);
        mount();
        fill();
        click('button[type="submit"]');
        const [appointment] = stored().appointments;
        const transfer = { method: TRANSFER, amountCents: 45010, confirmedManually: true, effectiveNow: true, accountId: bank.id, accountSnapshot: bank };
        expect(invoke('collectAppointmentPayment', appointment.id, { ...transfer, accountId: 'inactive-bank' }))
            .toMatchObject({ ok: false, code: 'PAYMENT_ACCOUNT_UNAVAILABLE' });
        expect(invoke('collectAppointmentPayment', appointment.id, { ...transfer, accountSnapshot: { ...bank, accountNumber: '001234' } }))
            .toMatchObject({ ok: false, code: 'PAYMENT_ACCOUNT_CHANGED' });
        expect(invoke('collectAppointmentPayment', appointment.id, transfer).ok).toBe(true);
        expect(stored().payments[0]).toMatchObject({
            policy: { mode: IN_PERSON }, method: TRANSFER, bankAccountId: bank.id, deadlineAt: null, proof: null,
        });
        expect(stored().appointments[0]).toMatchObject({ status: 'confirmed', paymentPolicy: appointment.paymentPolicy, price: appointment.price });
    });

    it('mantiene la devolución separada y asigna su valor a la hora efectiva registrada', () => {
        const { payment, appointments } = bookFamily(OPTIONAL_TRANSFER);
        expect(invoke('collectAppointmentPayment', appointments[0].id, {
            method: TRANSFER, amountCents: payment.totalCents, confirmedManually: true, effectiveAt: '2026-12-31T23:50:00.000Z',
        }).ok).toBe(true);
        expect(invoke('changeAppointmentStatus', appointments[1].id, 'cancelled').ok).toBe(true);
        const intent = { requestId: 'refund-dated', status: REFUND_STATUSES.PENDING, amountCents: 20020, reason: 'Cita cancelada' };
        expect(invoke('recordBookingRefund', payment.id, appointments[1].id, intent).ok).toBe(true);
        expect(invoke('completeBookingRefund', intent.requestId, { confirmedManually: true, effectiveAt: '2026-12-31T23:49:00.000Z' }))
            .toMatchObject({ ok: false, code: 'REFUND_EFFECTIVE_TIME_REQUIRED' });
        expect(invoke('completeBookingRefund', intent.requestId, { confirmedManually: true, effectiveAt: '2027-01-01T05:00:00.000Z' }).ok).toBe(true);
        const january = summarizeFinances({ ...latest, includesDate: (date) => date.startsWith('2027-01'), now: new Date() });
        expect(january).toMatchObject({ grossReceived: 0, recordedRefunds: 20020, netReceived: -20020 });
        expect(stored().payments[0].totalCents).toBe(65030);
    });

    it.each([Citas, Calendario])('expone el registro de efectivo en %s', (Page) => {
        seed(IN_PERSON);
        mount();
        fill();
        click('button[type="submit"]');
        vi.setSystemTime(new Date('2027-01-04T10:30:00-04:00'));
        mount(Page);
        clickText('button', 'Registrar cobro');
        setField('form[aria-label="Registrar cobro"] input[inputmode="decimal"]', '450.10');
        const [confirmed, complete] = [...host.querySelectorAll('form[aria-label="Registrar cobro"] input[type="checkbox"]')].slice(1);
        act(() => { confirmed.click(); complete.click(); });
        clickText('button', 'Guardar cobro');
        expect(stored().appointments[0].status).toBe('completed');
        expect(stored().payments[0]).toMatchObject({ method: IN_PERSON, totalCents: 45010 });
    });
});
