import { isHistoricalPrice } from './appointmentHistory.js';
import { timeToMinutes } from './availability.js';
import { getBusinessStartInstant, MILLISECONDS_PER_MINUTE } from './businessTime.js';
import { PAYMENT_CURRENCY, PAYMENT_MODES } from './paymentSettings.js';

export const BOOKING_PAYMENT_METHODS = Object.freeze({ IN_PERSON: 'in-person', TRANSFER: 'bank-transfer' });
export const PAYMENT_STATUSES = Object.freeze({
    PENDING_PAYMENT: 'pending-payment',
    PENDING_VERIFICATION: 'pending-verification',
    VERIFIED: 'verified',
    REJECTED: 'proof-rejected',
    EXPIRED: 'expired',
    CASH_SELECTED: 'cash-selected',
});
export const PAYMENT_STATUS_LABELS = Object.freeze({
    [PAYMENT_STATUSES.PENDING_PAYMENT]: 'Pendiente de pago',
    [PAYMENT_STATUSES.PENDING_VERIFICATION]: 'Pendiente de verificación',
    [PAYMENT_STATUSES.VERIFIED]: 'Pago verificado',
    [PAYMENT_STATUSES.REJECTED]: 'Comprobante rechazado',
    [PAYMENT_STATUSES.EXPIRED]: 'Pago vencido',
    [PAYMENT_STATUSES.CASH_SELECTED]: 'Efectivo pendiente de cobro',
});

export function formatCents(cents) {
    const absolute = Math.abs(cents);
    const fraction = absolute % 100;
    return `${cents < 0 ? '-' : ''}${(absolute - fraction) / 100}.${String(fraction).padStart(2, '0')}`;
}

export function bookingPaymentAmounts(items) {
    const amounts = items.map(({ price }) => isHistoricalPrice(price) ? Math.round(price * 100) : NaN);
    const totalCents = amounts.reduce((sum, amount) => sum + amount, 0);
    return Number.isSafeInteger(totalCents) && totalCents > 0 ? { amounts, totalCents } : null;
}

export function effectivePaymentMethod(payment) {
    return payment.verification?.method ?? (payment.cashSwitch ? BOOKING_PAYMENT_METHODS.IN_PERSON : payment.method);
}

export function getPaymentDeadline({ date, startTime, policy, now }) {
    if (policy.mode !== PAYMENT_MODES.REQUIRED_TRANSFER) return { ok: true, deadlineAt: null, deadlineKind: null };
    const start = getBusinessStartInstant(date, timeToMinutes(startTime));
    const remaining = start ? start.getTime() - now.getTime() : NaN;
    const shortWindow = policy.lastMinuteWindowMinutes * MILLISECONDS_PER_MINUTE;
    const leadTime = policy.proofLeadMinutes * MILLISECONDS_PER_MINUTE;
    if (!Number.isFinite(remaining) || remaining < shortWindow) {
        return { ok: false, code: 'PAYMENT_TOO_LATE', error: 'Ya no queda tiempo para el plazo corto de pago. Contacta directamente al barbero.' };
    }
    const isNormal = remaining - leadTime >= shortWindow;
    return {
        ok: true,
        deadlineKind: isNormal ? 'normal' : 'last-minute',
        deadlineAt: new Date(isNormal ? start.getTime() - leadTime : now.getTime() + shortWindow).toISOString(),
    };
}

export function snapshotAccount(account) {
    const { id, bankName, holderName, accountType, accountNumber, currency } = account;
    return { id, bankName, holderName, accountType, accountNumber, currency };
}

export function getBookingPaymentQuote(settings, { method, accountId, date, startTime, now, items }) {
    if (!settings) return { ok: false, code: 'PAYMENT_UNAVAILABLE', error: 'Esta reserva no está disponible en línea por el momento. Contacta al barbero.' };
    const { policy } = settings;
    const inPerson = method === BOOKING_PAYMENT_METHODS.IN_PERSON && policy.mode !== PAYMENT_MODES.REQUIRED_TRANSFER;
    const transfer = method === BOOKING_PAYMENT_METHODS.TRANSFER && policy.mode !== PAYMENT_MODES.IN_PERSON;
    if (!inPerson && !transfer) return { ok: false, code: 'PAYMENT_METHOD_REQUIRED', error: 'Selecciona una modalidad de pago disponible.' };

    if (inPerson) return { ok: true, terms: { method, policy, bankAccount: null, deadlineAt: null, deadlineKind: null } };
    const timing = getPaymentDeadline({ date, startTime, policy, now });
    if (!timing.ok) return timing;
    const account = settings.bankAccounts.find((entry) => entry.id === accountId && entry.isActive);
    if (!account) return { ok: false, code: 'PAYMENT_ACCOUNT_UNAVAILABLE', error: 'Selecciona una cuenta bancaria activa para continuar.' };

    const pricing = bookingPaymentAmounts(items);
    if (!pricing) {
        return { ok: false, code: 'PAYMENT_AMOUNT_UNAVAILABLE', error: 'La transferencia requiere un importe total válido y mayor que cero. Contacta al barbero.' };
    }
    const { deadlineAt, deadlineKind } = timing;
    return {
        ok: true,
        terms: { method, policy, bankAccount: snapshotAccount(account), deadlineAt, deadlineKind, totalCents: pricing.totalCents },
        amounts: pricing.amounts,
    };
}

export function paymentTermsKey(terms) {
    const account = terms?.bankAccount;
    return JSON.stringify([
        terms?.method, terms?.policy?.mode, terms?.policy?.proofLeadMinutes, terms?.policy?.lastMinuteWindowMinutes,
        account?.id, account?.bankName, account?.holderName, account?.accountType, account?.accountNumber, account?.currency,
        terms?.totalCents, terms?.deadlineKind, terms?.deadlineKind === 'normal' ? terms.deadlineAt : null,
    ]);
}

export function makeBookingPayment({ id, bookingGroupId, appointments, quote, createdAt }) {
    const { method, policy, bankAccount, deadlineAt, deadlineKind, totalCents } = quote.terms;
    return {
        id,
        bookingGroupId,
        appointmentId: bookingGroupId ? null : appointments[0].id,
        bankAccountId: bankAccount?.id ?? null,
        bankAccount,
        policy,
        method,
        currency: PAYMENT_CURRENCY,
        totalCents,
        allocations: appointments.map((appointment, index) => ({ appointmentId: appointment.id, amountCents: quote.amounts[index] })),
        deadlineAt,
        deadlineKind,
        status: PAYMENT_STATUSES.PENDING_PAYMENT,
        proof: null,
        createdAt,
    };
}
