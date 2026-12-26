import { isHistoricalPrice, isHistoryRecord } from './appointmentHistory.js';
import { isGroupAppointment, timeToMinutes } from './availability.js';
import { BOOKING_PAYMENT_METHODS, effectivePaymentMethod, PAYMENT_STATUSES } from './bookingPayment.js';
import { getBusinessStartInstant } from './businessTime.js';
import { PAYMENT_CURRENCY, PAYMENT_MODES, validateBankAccount, validatePaymentPolicy } from './paymentSettings.js';

export const REFUND_STATUSES = Object.freeze({ PENDING: 'pending', RECORDED: 'recorded', WAIVED: 'waived' });
export const REFUND_STATUS_LABELS = Object.freeze({
    [REFUND_STATUSES.PENDING]: 'Devolución pendiente',
    [REFUND_STATUSES.RECORDED]: 'Devolución registrada',
    [REFUND_STATUSES.WAIVED]: 'Sin devolución según la política',
});

const { PENDING_PAYMENT, PENDING_VERIFICATION, VERIFIED, REJECTED, EXPIRED, CASH_SELECTED } = PAYMENT_STATUSES;
const hasId = (id) => typeof id === 'string' && Boolean(id) && id === id.trim();
const hasText = (value) => typeof value === 'string' && Boolean(value.trim());
const hasCents = (cents) => Number.isSafeInteger(cents) && cents >= 0;
const instant = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return NaN;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && new Date(parsed).toISOString().replace('.000Z', 'Z') === value.replace('.000Z', 'Z')
        ? parsed : NaN;
};

export function effectiveMovementTime(input, now) {
    const time = input?.effectiveNow === true && input?.effectiveAt == null ? now.getTime() : instant(input?.effectiveAt);
    return Number.isFinite(time) && time <= now.getTime() ? new Date(time).toISOString() : null;
}

export function movementTimeInput(value) {
    if (value === null) return { effectiveNow: true };
    const [date, time] = value.split('T');
    return { effectiveAt: getBusinessStartInstant(date, timeToMinutes(time))?.toISOString() };
}

export function parseAmountCents(value) {
    if (typeof value !== 'string' || !/^\d+(?:[.,]\d{1,2})?$/.test(value.trim())) return NaN;
    const [whole, fraction = ''] = value.trim().split(/[.,]/);
    const cents = Number(whole + fraction.padEnd(2, '0'));
    return hasCents(cents) ? cents : NaN;
}

function countKeys(rows, getKey) {
    const counts = new Map();
    for (const row of rows) {
        const key = getKey(row);
        if (typeof key === 'string' && key.trim()) counts.set(key.trim(), (counts.get(key.trim()) ?? 0) + 1);
    }
    return counts;
}

function policyMatches(stored, policy) {
    return policy === null ? stored == null : Boolean(stored) && Object.keys(policy).every((key) => stored[key] === policy[key]);
}

function validPaymentState(payment) {
    const { proof, verification, expiredAt, resolution, status, cashSwitch } = payment;
    const created = instant(payment.createdAt);
    const required = payment.policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER;
    const deadline = required ? instant(payment.deadlineAt) : Infinity;
    if (!Number.isFinite(created) ||
        (required ? !(deadline >= created) || !['normal', 'last-minute'].includes(payment.deadlineKind)
            : payment.deadlineAt !== null || payment.deadlineKind !== null)) return false;

    const attempts = payment.proofHistory === undefined ? [] : payment.proofHistory;
    if (!Array.isArray(attempts)) return false;
    const isTimelyProof = (attempt, after) => attempt?.kind === 'demo' && instant(attempt.submittedAt) >= after && instant(attempt.submittedAt) <= deadline;
    let previous = created;
    for (const attempt of attempts) {
        const rejected = instant(attempt?.rejectedAt);
        if (!isTimelyProof(attempt, previous) || !(rejected >= instant(attempt.submittedAt)) || !hasText(attempt.reason)) return false;
        previous = rejected;
    }
    if (status !== VERIFIED && verification !== undefined) return false;
    if (status !== EXPIRED && expiredAt !== undefined) return false;
    if (status !== REJECTED && resolution !== undefined) return false;
    const cash = payment.method === BOOKING_PAYMENT_METHODS.IN_PERSON;
    if (cash && status !== VERIFIED) return false;
    if (cashSwitch !== undefined && (cash || payment.policy?.mode !== PAYMENT_MODES.OPTIONAL_TRANSFER ||
        ![CASH_SELECTED, VERIFIED].includes(status) || proof !== null || cashSwitch?.reconciled !== true ||
        !(instant(cashSwitch.at) >= previous))) return false;

    switch (status) {
        case PENDING_PAYMENT:
            return (required || payment.policy?.mode === PAYMENT_MODES.OPTIONAL_TRANSFER) && proof === null && attempts.length === 0;
        case PENDING_VERIFICATION:
            return (required || payment.policy?.mode === PAYMENT_MODES.OPTIONAL_TRANSFER) && isTimelyProof(proof, previous);
        case VERIFIED: {
            const verifiedAt = instant(verification?.verifiedAt);
            if (verification?.kind !== 'demo' || verification.amountCents !== payment.totalCents || !(verifiedAt >= previous)) return false;
            if (verification.method === undefined && verification.receivedAt === undefined) {
                return !cash && !cashSwitch && isTimelyProof(proof, previous) && verifiedAt >= instant(proof.submittedAt);
            }
            const method = effectivePaymentMethod({ ...payment, verification: undefined });
            return verification.method === method && instant(verification.receivedAt) <= verifiedAt &&
                (cashSwitch ? verifiedAt >= instant(cashSwitch.at) : true) &&
                (proof === null ? !required && (!cash || attempts.length === 0)
                    : method === BOOKING_PAYMENT_METHODS.TRANSFER && isTimelyProof(proof, previous) && verifiedAt >= instant(proof.submittedAt));
        }
        case REJECTED:
            return proof === null && attempts.length > 0 && (resolution === undefined ||
                (required && ['keep', 'cancel'].includes(resolution?.action) && hasText(resolution.reason) &&
                    instant(resolution.decidedAt) >= Math.max(deadline, previous)));
        case EXPIRED:
            return required && proof === null && attempts.length === 0 && instant(expiredAt) >= deadline;
        case CASH_SELECTED:
            return Boolean(cashSwitch);
        default:
            return false;
    }
}

export function inspectFinance(payments, refunds, history) {
    const paymentRows = Array.isArray(payments) ? payments : [];
    const ids = countKeys(paymentRows, (row) => row?.id);
    const groups = countKeys(paymentRows, (row) => row?.bookingGroupId);
    const targets = countKeys(paymentRows, (row) => row?.appointmentId);
    const allocations = countKeys(paymentRows.flatMap((row) => Array.isArray(row?.allocations) ? row.allocations : []), (row) => row?.appointmentId);
    const appointments = new Map(history.appointments.filter((item) => history.ids.get(item?.id) === 1).map((item) => [item.id, item]));
    const linked = new Map();
    for (const item of history.appointments) {
        if (!hasId(item?.paymentId)) continue;
        const related = linked.get(item.paymentId) ?? [];
        related.push(item);
        linked.set(item.paymentId, related);
    }

    const entries = new Map();
    for (const payment of paymentRows) {
        if (!hasId(payment?.id) || ids.get(payment.id) !== 1 || !Object.values(BOOKING_PAYMENT_METHODS).includes(payment.method) ||
            payment.currency !== PAYMENT_CURRENCY || !hasCents(payment.totalCents) || payment.totalCents === 0 ||
            !Array.isArray(payment.allocations)) continue;
        if (payment.method === BOOKING_PAYMENT_METHODS.TRANSFER ?
            !hasId(payment.bankAccountId) || payment.bankAccount?.id !== payment.bankAccountId ||
            payment.bankAccount.currency !== PAYMENT_CURRENCY || !validateBankAccount(payment.bankAccount).ok
            : payment.bankAccountId !== null || payment.bankAccount !== null) continue;
        if (payment.policy !== null) {
            if (!isHistoryRecord(payment.policy)) continue;
            const policy = validatePaymentPolicy(payment.policy);
            if (!policy.ok || !policyMatches(payment.policy, policy.policy)) continue;
        }
        if (!validPaymentState(payment)) continue;

        const group = hasId(payment.bookingGroupId);
        const related = linked.get(payment.id) ?? [];
        if (related.length !== payment.allocations.length ||
            (group ? payment.appointmentId !== null || groups.get(payment.bookingGroupId) !== 1 || related.length < 2
                : payment.bookingGroupId !== null || !hasId(payment.appointmentId) || targets.get(payment.appointmentId) !== 1 || related.length !== 1)) continue;
        let total = 0;
        const participants = [];
        const validAllocations = payment.allocations.every((allocation) => {
            const appointment = appointments.get(allocation?.appointmentId);
            if (!appointment || allocations.get(appointment.id) !== 1 || appointment.paymentId !== payment.id ||
                history.entries.get(appointment)?.messages.length !== 0 ||
                !isHistoricalPrice(appointment.price) || Math.round(appointment.price * 100) !== allocation.amountCents ||
                !policyMatches(appointment.paymentPolicy, payment.policy)) return false;
            if (group ? !isGroupAppointment(appointment) || appointment.bookingGroupId !== payment.bookingGroupId ||
                appointment.bookingGroupSize !== related.length
                : isGroupAppointment(appointment) || appointment.id !== payment.appointmentId) return false;
            if (appointment.status === 'held') {
                const start = getBusinessStartInstant(appointment.date, timeToMinutes(appointment.startTime));
                if (!start || payment.policy.mode !== PAYMENT_MODES.REQUIRED_TRANSFER ||
                    !(instant(payment.deadlineAt) <= start.getTime()) || payment.resolution ||
                    statusReleasesHold(payment.status)) return false;
            }
            total += allocation.amountCents;
            participants.push({ appointment, amountCents: allocation.amountCents });
            return true;
        });
        if (!validAllocations || total !== payment.totalCents) continue;
        if (group) {
            const positions = participants.map(({ appointment }) => appointment.bookingGroupIndex).sort((a, b) => a - b);
            if (positions.some((position, index) => position !== index + 1)) continue;
        }
        entries.set(payment.id, { payment, participants });
    }
    const refundEntries = new Map();
    const refundRows = Array.isArray(refunds) ? refunds : [];
    const refundIds = countKeys(refundRows, (row) => row?.id);
    const refundGroups = new Map();
    for (const refund of refundRows) {
        const entry = entries.get(refund?.paymentId);
        const participant = entry?.participants.find(({ appointment }) => appointment.id === refund?.appointmentId);
        if (!hasId(refund?.id) || refundIds.get(refund.id) !== 1 || entry?.payment.status !== VERIFIED ||
            participant?.appointment.status !== 'cancelled' || !hasCents(refund.amountCents) ||
            !Object.values(REFUND_STATUSES).includes(refund.status) || refund.kind !== 'demo' || !hasText(refund.reason) ||
            (refund.requestedStatus !== refund.status &&
                !(refund.requestedStatus === REFUND_STATUSES.PENDING && refund.status === REFUND_STATUSES.RECORDED)) ||
            !Number.isFinite(instant(refund.createdAt)) || instant(refund.createdAt) < instant(entry.payment.verification.verifiedAt) ||
            (refund.status === REFUND_STATUSES.WAIVED ? refund.amountCents !== 0 : refund.amountCents === 0) ||
            (refund.status === REFUND_STATUSES.RECORDED ? !(instant(refund.recordedAt) >= instant(refund.createdAt)) ||
                (refund.refundedAt !== undefined && (!(instant(refund.refundedAt) <= instant(refund.recordedAt)) ||
                    instant(refund.refundedAt) < instant(entry.payment.verification.receivedAt)))
                : refund.recordedAt !== undefined || refund.refundedAt !== undefined)) continue;
        refundEntries.set(refund.id, refund);
        const previous = refundGroups.get(participant.appointment.id) ?? { amountCents: 0, pending: 0, waived: 0, limit: participant.amountCents };
        previous.amountCents += refund.amountCents;
        previous.pending += Number(refund.status === REFUND_STATUSES.PENDING);
        previous.waived += Number(refund.status === REFUND_STATUSES.WAIVED);
        refundGroups.set(participant.appointment.id, previous);
    }
    const refundsVerifiable = Array.isArray(refunds) && refundEntries.size === refundRows.length &&
        [...refundGroups.values()].every((item) => item.amountCents <= item.limit && item.pending <= 1 && item.waived <= 1 && !(item.pending && item.waived));
    const unlinked = [...linked].some(([id]) => !entries.has(id)) || history.appointments.some((appointment) =>
        (appointment?.status === 'held' || appointment?.paymentId != null) && !hasId(appointment.paymentId));
    return {
        payments, refunds, entries, refundEntries, refundsVerifiable,
        paymentIssues: !Array.isArray(payments) || entries.size !== paymentRows.length || unlinked,
    };
}

function statusReleasesHold(status) {
    return status === VERIFIED || status === EXPIRED;
}

export function canExpirePayment(payment) {
    return payment.policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER && payment.status === PENDING_PAYMENT;
}

export function needsRejectedPaymentDecision(payment, now) {
    return payment.status === REJECTED && payment.deadlineAt !== null && !payment.resolution &&
        now.getTime() >= instant(payment.deadlineAt);
}

export function publicPaymentReceipt(payment) {
    const {
        id, bookingGroupId, appointmentId, bankAccountId, bankAccount, policy, method,
        currency, totalCents, allocations, deadlineAt, deadlineKind, status, proof, createdAt,
    } = payment;
    const { bankName, holderName, accountType, accountNumber } = bankAccount;
    return {
        id, bookingGroupId, appointmentId, bankAccountId,
        bankAccount: { id: bankAccountId, bankName, holderName, accountType, accountNumber, currency },
        policy: { mode: policy.mode, proofLeadMinutes: policy.proofLeadMinutes, lastMinuteWindowMinutes: policy.lastMinuteWindowMinutes },
        method, currency, totalCents, allocations: allocations.map(({ appointmentId, amountCents }) => ({ appointmentId, amountCents })),
        deadlineAt, deadlineKind, status, proof: proof ? { kind: proof.kind, submittedAt: proof.submittedAt } : null, createdAt,
        ...(payment.proofHistory?.length ? { rejectedAttempts: payment.proofHistory.length } : {}),
        ...(payment.resolution ? { reservationDecision: payment.resolution.action } : {}),
        ...(payment.cashSwitch ? { cashSelected: true } : {}),
    };
}
