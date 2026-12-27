import { BUSINESS_TIME_ZONE, getTodayISO } from './businessTime.js';

export const PAYMENT_TYPES = Object.freeze({
  DEPOSIT: 'deposit',
  BALANCE: 'balance',
  FULL: 'full',
  REFUND: 'refund',
});

const VALID_PAYMENT_TYPES = new Set(Object.values(PAYMENT_TYPES));

export function normalizePaymentType(rawType) {
  if (typeof rawType === 'string' && VALID_PAYMENT_TYPES.has(rawType)) {
    return rawType;
  }
  return PAYMENT_TYPES.FULL;
}

export function normalizePaymentMethodKey(method) {
  if (method === 'card' || method === 'tarjeta') return 'card';
  if (method === 'bank-transfer' || method === 'transfer' || method === 'transferencia') return 'transfer';
  return 'cash';
}

function isSettledPayment(payment) {
  if (!payment || typeof payment !== 'object') return false;
  if (!payment.status) return true;
  return payment.status === 'verified';
}

function paymentBelongsToAppointment(payment, appointment) {
  if (!payment || !appointment) return false;
  if (payment.appointmentId && payment.appointmentId === appointment.id) return true;
  if (appointment.paymentId && payment.id === appointment.paymentId) return true;
  if (Array.isArray(payment.allocations)) {
    return payment.allocations.some((alloc) => alloc?.appointmentId === appointment.id);
  }
  return false;
}

function paymentAmountForAppointment(payment, appointmentId) {
  if (Array.isArray(payment.allocations) && payment.allocations.length > 1) {
    const alloc = payment.allocations.find((item) => item?.appointmentId === appointmentId);
    if (alloc && Number.isFinite(Number(alloc.amountCents))) {
      return Math.round(Number(alloc.amountCents));
    }
  }
  return Math.round(Number(payment.totalCents ?? 0));
}

export function calculateAppointmentBalance(appointment, payments = []) {
  const totalCents = Math.max(0, Math.round(Number(appointment?.price ?? 0) * 100));
  let paidCents = 0;
  let tipCents = 0;
  let refundedCents = 0;

  for (const payment of Array.isArray(payments) ? payments : []) {
    if (!isSettledPayment(payment) || !paymentBelongsToAppointment(payment, appointment)) continue;
    const type = normalizePaymentType(payment.paymentType ?? payment.payment_type);
    const amount = Math.abs(paymentAmountForAppointment(payment, appointment.id));
    const tip = Math.max(0, Math.round(Number(payment.tipCents ?? payment.tip_cents ?? 0)));

    if (type === PAYMENT_TYPES.REFUND) {
      refundedCents += amount;
    } else {
      paidCents += amount;
      tipCents += tip;
    }
  }

  const netPaidCents = Math.max(0, paidCents - refundedCents);
  const remainingCents = Math.max(0, totalCents - netPaidCents);
  const isFullyPaid = totalCents > 0 ? remainingCents === 0 : paidCents > 0 && refundedCents === 0;

  return {
    totalCents,
    paidCents,
    tipCents,
    refundedCents,
    remainingCents,
    isFullyPaid,
  };
}

function resolvePaymentDateISO(payment, timeZone = BUSINESS_TIME_ZONE) {
  const rawTs = payment?.verification?.receivedAt || payment?.receivedAt || payment?.createdAt;
  if (!rawTs) return '';
  const parsed = new Date(rawTs);
  if (!Number.isFinite(parsed.getTime())) return '';
  return getTodayISO(parsed, timeZone);
}

export function calculateDailyCashClose(
  dateISO,
  payments = [],
  appointments = [],
  timeZone = BUSINESS_TIME_ZONE,
) {
  const byMethod = { cash: 0, transfer: 0, card: 0 };
  let totalDepositsCents = 0;
  let totalBalancesCents = 0;
  let totalFullCents = 0;
  let totalTipsCents = 0;
  let totalRefundsCents = 0;

  for (const payment of Array.isArray(payments) ? payments : []) {
    if (!isSettledPayment(payment)) continue;
    const paymentDate = resolvePaymentDateISO(payment, timeZone);
    if (paymentDate !== dateISO) continue;

    const type = normalizePaymentType(payment.paymentType ?? payment.payment_type);
    const amount = Math.abs(Math.round(Number(payment.totalCents ?? 0)));
    const tip = Math.max(0, Math.round(Number(payment.tipCents ?? payment.tip_cents ?? 0)));
    const methodKey = normalizePaymentMethodKey(payment.verification?.method ?? payment.method);

    if (type === PAYMENT_TYPES.REFUND) {
      totalRefundsCents += amount;
      byMethod[methodKey] -= amount;
      continue;
    }

    if (type === PAYMENT_TYPES.DEPOSIT) totalDepositsCents += amount;
    else if (type === PAYMENT_TYPES.BALANCE) totalBalancesCents += amount;
    else totalFullCents += amount;

    totalTipsCents += tip;
    byMethod[methodKey] += amount;
  }

  const netCollectedCents = totalDepositsCents + totalBalancesCents + totalFullCents - totalRefundsCents;
  const noShowCount = (Array.isArray(appointments) ? appointments : []).filter(
    (appt) => appt && appt.date === dateISO && appt.status === 'no_show',
  ).length;

  return {
    dateISO,
    byMethod,
    totalDepositsCents,
    totalBalancesCents,
    totalFullCents,
    totalTipsCents,
    totalRefundsCents,
    netCollectedCents,
    noShowCount,
  };
}

export function calculateStaffCommissions(
  startDateISO,
  endDateISO,
  staffList = [],
  appointments = [],
  payments = [],
) {
  const safeStaff = Array.isArray(staffList) && staffList.length > 0
    ? staffList
    : [{ id: '__default__', displayName: 'Barbero principal', commissionRate: 50 }];
  const fallbackStaffId = safeStaff.length === 1 ? safeStaff[0].id : null;

  const buckets = new Map();
  for (const member of safeStaff) {
    const rate = Number.isFinite(Number(member.commissionRate))
      ? Math.max(0, Math.min(100, Number(member.commissionRate)))
      : 50;
    buckets.set(member.id, {
      staffId: member.id,
      displayName: member.displayName || 'Barbero',
      commissionRate: rate,
      completedCount: 0,
      commissionableCents: 0,
      commissionCents: 0,
      tipsCents: 0,
      totalBarberCents: 0,
    });
  }

  for (const appt of Array.isArray(appointments) ? appointments : []) {
    if (!appt || appt.status !== 'completed') continue;
    if (typeof appt.date !== 'string') continue;
    if (startDateISO && appt.date < startDateISO) continue;
    if (endDateISO && appt.date > endDateISO) continue;

    const targetStaffId = appt.staffId && buckets.has(appt.staffId) ? appt.staffId : fallbackStaffId;
    if (!targetStaffId || !buckets.has(targetStaffId)) continue;

    const bucket = buckets.get(targetStaffId);
    const balance = calculateAppointmentBalance(appt, payments);
    const serviceCents = Math.max(0, Math.round(Number(appt.price ?? 0) * 100));
    const netServiceCents = Math.max(0, serviceCents - balance.refundedCents);

    bucket.completedCount += 1;
    bucket.commissionableCents += netServiceCents;
    bucket.tipsCents += balance.tipCents;
  }

  return Array.from(buckets.values()).map((bucket) => {
    const commissionCents = Math.round((bucket.commissionableCents * bucket.commissionRate) / 100);
    return {
      ...bucket,
      commissionCents,
      totalBarberCents: commissionCents + bucket.tipsCents,
    };
  });
}
