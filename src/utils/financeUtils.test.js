import { describe, expect, it } from 'vitest';
import {
  calculateAppointmentBalance,
  calculateDailyCashClose,
  calculateStaffCommissions,
} from './financeUtils.js';

describe('financeUtils', () => {
  it('calcula seña + saldo y propinas en calculateAppointmentBalance', () => {
    const appointment = { id: 'appt-1', price: 1000 };
    const payments = [
      { id: 'pay-1', appointmentId: 'appt-1', paymentType: 'deposit', totalCents: 40000, tipCents: 0, status: 'verified' },
      { id: 'pay-2', appointmentId: 'appt-1', paymentType: 'balance', totalCents: 60000, tipCents: 15000, status: 'verified' },
    ];

    expect(calculateAppointmentBalance(appointment, payments)).toEqual({
      totalCents: 100000,
      paidCents: 100000,
      tipCents: 15000,
      refundedCents: 0,
      remainingCents: 0,
      isFullyPaid: true,
    });
  });

  it('descuenta devoluciones (refund) en balance y cierre de caja diario', () => {
    const appointment = { id: 'appt-2', price: 800, date: '2026-12-27', status: 'no_show' };
    const payments = [
      {
        id: 'pay-1',
        appointmentId: 'appt-2',
        method: 'in-person',
        paymentType: 'deposit',
        totalCents: 30000,
        tipCents: 5000,
        status: 'verified',
        createdAt: '2026-12-27T14:00:00.000Z',
      },
      {
        id: 'pay-2',
        appointmentId: 'appt-2',
        method: 'in-person',
        paymentType: 'refund',
        totalCents: 30000,
        tipCents: 0,
        status: 'verified',
        createdAt: '2026-12-27T15:00:00.000Z',
      },
      {
        id: 'pay-3',
        appointmentId: 'appt-3',
        method: 'card',
        paymentType: 'full',
        totalCents: 50000,
        tipCents: 10000,
        status: 'verified',
        createdAt: '2026-12-27T16:00:00.000Z',
      },
    ];

    const balance = calculateAppointmentBalance(appointment, payments);
    expect(balance.refundedCents).toBe(30000);
    expect(balance.remainingCents).toBe(80000);
    expect(balance.isFullyPaid).toBe(false);

    const close = calculateDailyCashClose('2026-12-27', payments, [appointment]);
    expect(close).toEqual({
      dateISO: '2026-12-27',
      byMethod: { cash: 0, transfer: 0, card: 50000 },
      totalDepositsCents: 30000,
      totalBalancesCents: 0,
      totalFullCents: 50000,
      totalTipsCents: 15000,
      totalRefundsCents: 30000,
      netCollectedCents: 50000,
      noShowCount: 1,
    });
  });

  it('calcula comisiones excluyendo propinas y reembolsos de la base comisionable', () => {
    const staff = [
      { id: 'st-1', displayName: 'Carlos', commissionRate: 60 },
      { id: 'st-2', displayName: 'Luis', commissionRate: 40 },
    ];
    const appointments = [
      { id: 'a-1', staffId: 'st-1', date: '2026-12-27', status: 'completed', price: 1000 },
      { id: 'a-2', staffId: 'st-2', date: '2026-12-27', status: 'completed', price: 500 },
      { id: 'a-3', staffId: 'st-2', date: '2026-12-27', status: 'cancelled', price: 500 },
    ];
    const payments = [
      { id: 'p-1', appointmentId: 'a-1', paymentType: 'full', totalCents: 100000, tipCents: 20000, status: 'verified' },
      { id: 'p-2', appointmentId: 'a-2', paymentType: 'full', totalCents: 50000, tipCents: 5000, status: 'verified' },
      { id: 'p-3', appointmentId: 'a-2', paymentType: 'refund', totalCents: 10000, tipCents: 0, status: 'verified' },
    ];

    const commissions = calculateStaffCommissions('2026-12-01', '2026-12-31', staff, appointments, payments);
    expect(commissions).toEqual([
      {
        staffId: 'st-1',
        displayName: 'Carlos',
        commissionRate: 60,
        completedCount: 1,
        commissionableCents: 100000,
        commissionCents: 60000,
        tipsCents: 20000,
        totalBarberCents: 80000,
      },
      {
        staffId: 'st-2',
        displayName: 'Luis',
        commissionRate: 40,
        completedCount: 1,
        commissionableCents: 40000,
        commissionCents: 16000,
        tipsCents: 5000,
        totalBarberCents: 21000,
      },
    ]);
  });
});
