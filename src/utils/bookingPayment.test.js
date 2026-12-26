import { describe, expect, it } from 'vitest';
import { BOOKING_PAYMENT_METHODS, getBookingPaymentQuote, getPaymentDeadline, paymentTermsKey } from './bookingPayment';
import { PAYMENT_MODES } from './paymentSettings';

const policy = { mode: PAYMENT_MODES.REQUIRED_TRANSFER, proofLeadMinutes: 60, lastMinuteWindowMinutes: 15 };
const date = '2027-01-04';
const startTime = '10:00';

describe('plazos de pago de Santo Domingo', () => {
    it.each([
        ['2027-01-04T12:44:00Z', 'normal', '2027-01-04T13:00:00.000Z'],
        ['2027-01-04T08:45:00-04:00', 'normal', '2027-01-04T13:00:00.000Z'],
        ['2027-01-04T12:45:00.001Z', 'last-minute', '2027-01-04T13:00:00.001Z'],
        ['2027-01-04T13:45:00Z', 'last-minute', '2027-01-04T14:00:00.000Z'],
    ])('calcula el vencimiento de %s con la hora civil de la barbería', (instant, deadlineKind, deadlineAt) => {
        expect(getPaymentDeadline({ date, startTime, policy, now: new Date(instant) }))
            .toEqual({ ok: true, deadlineKind, deadlineAt });
    });

    it('pide contactar al barbero incluso un milisegundo después del límite para reservar', () => {
        expect(getPaymentDeadline({ date, startTime, policy, now: new Date('2027-01-04T13:45:00.001Z') }))
            .toMatchObject({ ok: false, code: 'PAYMENT_TOO_LATE' });
    });

    it('conserva el vencimiento normal aunque caiga el día anterior en Santo Domingo', () => {
        expect(getPaymentDeadline({ date, startTime: '00:30', policy, now: new Date('2027-01-03T20:00:00-04:00') }))
            .toMatchObject({ ok: true, deadlineAt: '2027-01-04T03:30:00.000Z' });
    });

    it('no recoloca el vencimiento normal posterior ni exige vencimiento en modalidad opcional', () => {
        expect(getPaymentDeadline({ date, startTime, policy: { ...policy, proofLeadMinutes: 5 }, now: new Date('2027-01-04T12:00:00Z') }))
            .toMatchObject({ deadlineAt: '2027-01-04T13:55:00.000Z' });
        expect(getPaymentDeadline({ policy: { ...policy, mode: PAYMENT_MODES.OPTIONAL_TRANSFER } }))
            .toEqual({ ok: true, deadlineKind: null, deadlineAt: null });
    });
});

describe('cotización de transferencia', () => {
    const account = {
        id: 'demo', isActive: true, bankName: 'Banco ficticio', holderName: 'Titular de prueba',
        accountType: 'Ahorros', accountNumber: '000041', currency: 'DOP',
    };
    const settings = { policy, bankAccounts: [account] };
    const params = {
        date, startTime, now: new Date('2027-01-04T13:00:00Z'), accountId: account.id,
        method: BOOKING_PAYMENT_METHODS.TRANSFER, items: [{ price: 0.1 }, { price: 0.2 }, { price: 100.35 }],
    };

    it('conserva los centavos exactos y proyecta solo los datos de destino', () => {
        const quote = getBookingPaymentQuote(settings, params);
        expect(quote.amounts).toEqual([10, 20, 10035]);
        expect(quote.terms.totalCents).toBe(10065);
        expect(quote.terms.bankAccount.accountNumber).toBe('000041');
        expect(quote.terms.bankAccount).not.toHaveProperty('isActive');
    });

    it('detecta cambios de cuenta o de política sin recalcular un plazo corto hasta guardar', () => {
        const first = getBookingPaymentQuote(settings, params).terms;
        const later = getBookingPaymentQuote(settings, { ...params, now: new Date('2027-01-04T13:01:00Z') }).terms;
        expect(later.deadlineAt).not.toBe(first.deadlineAt);
        expect(paymentTermsKey(first)).toBe(paymentTermsKey(later));
        expect(paymentTermsKey(first)).not.toBe(paymentTermsKey({ ...first, bankAccount: { ...first.bankAccount, accountNumber: '000042' } }));
        expect(paymentTermsKey(first)).not.toBe(paymentTermsKey({ ...first, policy: { ...policy, proofLeadMinutes: 50 } }));
    });
});
