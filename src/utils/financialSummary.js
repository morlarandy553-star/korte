import { hasAppointmentStarted, isHistoricalPrice } from './appointmentHistory.js';
import { PAYMENT_STATUSES } from './bookingPayment.js';
import { getTodayISO } from './businessTime.js';
import { REFUND_STATUSES } from './paymentLifecycle.js';

function sumCents(total, amount) {
    return total !== null && Number.isSafeInteger(total + amount) ? total + amount : null;
}

export function summarizeFinances({
    appointments, appointmentHistory, managedPayments = [], managedRefunds = [], refundsVerifiable = true, includesDate, now,
}) {
    const summary = {
        completedValue: 0, grossReceived: 0, completedUncollected: 0, pendingTransfers: 0,
        pendingRefunds: 0, recordedRefunds: 0, projectedValue: 0, projectedCount: 0, undatedReceived: 0, undatedRefunds: 0,
    };
    const paid = new Set();
    for (const { payment } of managedPayments) {
        if (payment.status === PAYMENT_STATUSES.PENDING_VERIFICATION) {
            summary.pendingTransfers = sumCents(summary.pendingTransfers, payment.totalCents);
        }
        if (payment.status !== PAYMENT_STATUSES.VERIFIED) continue;
        for (const allocation of payment.allocations) paid.add(allocation.appointmentId);
        const effectiveAt = payment.verification.receivedAt;
        if (!effectiveAt) summary.undatedReceived = sumCents(summary.undatedReceived, payment.totalCents);
        else if (includesDate(getTodayISO(new Date(effectiveAt)))) summary.grossReceived = sumCents(summary.grossReceived, payment.totalCents);
    }
    for (const refund of managedRefunds) {
        if (refund.status === REFUND_STATUSES.PENDING) summary.pendingRefunds = sumCents(summary.pendingRefunds, refund.amountCents);
        if (refund.status !== REFUND_STATUSES.RECORDED) continue;
        if (!refund.refundedAt) summary.undatedRefunds = sumCents(summary.undatedRefunds, refund.amountCents);
        else if (includesDate(getTodayISO(new Date(refund.refundedAt)))) summary.recordedRefunds = sumCents(summary.recordedRefunds, refund.amountCents);
    }
    for (const appointment of appointments) {
        if (!appointment || !isHistoricalPrice(appointment.price) ||
            (appointmentHistory && appointmentHistory.entries.get(appointment)?.messages.length !== 0)) continue;
        const cents = Math.round(appointment.price * 100);
        if (appointment.status === 'completed' && includesDate(appointment.date)) {
            summary.completedValue = sumCents(summary.completedValue, cents);
            if (!paid.has(appointment.id)) summary.completedUncollected = sumCents(summary.completedUncollected, cents);
        }
        if (appointment.status === 'confirmed' && !hasAppointmentStarted(appointment, now)) {
            summary.projectedValue = sumCents(summary.projectedValue, cents);
            summary.projectedCount += 1;
        }
    }
    if (!refundsVerifiable) {
        return { ...summary, pendingRefunds: null, recordedRefunds: null, undatedRefunds: null, netReceived: null };
    }
    return {
        ...summary,
        netReceived: summary.recordedRefunds === null ? null : sumCents(summary.grossReceived, -summary.recordedRefunds),
    };
}
