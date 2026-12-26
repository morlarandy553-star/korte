import { describe, expect, it } from 'vitest';
import { summarizeFinances } from './financialSummary';
import { formatCents } from './bookingPayment';

const all = () => true;
const now = new Date('2027-01-04T16:00:00.000Z');
const november = (date) => date.startsWith('2026-11');
const december = (date) => date.startsWith('2026-12');
const january = (date) => date.startsWith('2027-01');

function payment(id, totalCents, status, appointments, receivedAt, extra = {}) {
    return {
        payment: {
            id, totalCents, status, verification: { receivedAt },
            allocations: appointments.map(([appointmentId, amountCents]) => ({ appointmentId, amountCents })), ...extra,
        },
    };
}

function service(id, price, status, date, startTime = '10:00') {
    return { id, price, status, date, startTime, durationMinutes: 30 };
}

describe('Resumen financiero en centavos', () => {
    const input = {
        now,
        appointments: [
            service('ana', 450.10, 'completed', '2027-01-03'),
            service('luis', 200.20, 'completed', '2027-01-03'),
            service('legacy', 400, 'completed', '2027-01-04'),
            service('due', 300, 'completed', '2027-01-04'),
            service('future', 500, 'confirmed', '2027-01-06'),
            service('held', 900, 'held', '2027-01-06'),
            service('cancelled', 700, 'cancelled', '2027-01-06'),
            service('past', 250, 'confirmed', '2027-01-04'),
        ],
        managedPayments: [
            payment('family', 65030, 'verified', [['ana', 45010], ['luis', 20020]], '2027-01-01T02:30:00.000Z'),
            payment('pending', 30000, 'pending-verification', [['due', 30000]]),
        ],
        managedRefunds: [
            { amountCents: 10110, status: 'recorded', recordedAt: '2027-01-04T13:10:00.000Z', refundedAt: '2027-01-02T15:00:00.000Z' },
            { amountCents: 990, status: 'pending' },
            { amountCents: 0, status: 'waived' },
        ],
    };

    it('ubica el pago familiar en diciembre de Santo Domingo y no vuelve a recibirlo al completar enero', () => {
        expect(summarizeFinances({ ...input, includesDate: december })).toMatchObject({
            grossReceived: 65030, completedValue: 0, recordedRefunds: 0, netReceived: 65030,
        });
        expect(summarizeFinances({ ...input, includesDate: january })).toMatchObject({
            completedValue: 135030, grossReceived: 0, completedUncollected: 70000, pendingTransfers: 30000,
            pendingRefunds: 990, recordedRefunds: 10110, netReceived: -10110, projectedValue: 50000,
        });
        expect(formatCents(-10110)).toBe('-101.10');
    });

    it('presenta pendientes actuales y proyección futura independientemente de movimientos del período', () => {
        expect(summarizeFinances({ ...input, includesDate: november })).toMatchObject({
            grossReceived: 0, completedValue: 0, recordedRefunds: 0, pendingTransfers: 30000,
            pendingRefunds: 990, projectedValue: 50000,
        });
    });

    it('distingue los cobros históricos comprobados sin fecha efectiva de las citas sin evidencia', () => {
        const summary = summarizeFinances({
            now, includesDate: all,
            appointments: [service('paid', 10, 'completed', '2027-01-04'), service('unknown', 25, 'completed', '2027-01-04')],
            managedPayments: [payment('old-verified', 1000, 'verified', [['paid', 1000]], undefined, {
                verification: { verifiedAt: '2027-01-04T14:00:00.000Z' },
            })],
            managedRefunds: [{ amountCents: 200, status: 'recorded', recordedAt: '2027-01-04T15:00:00.000Z' }],
        });
        expect(summary).toMatchObject({
            grossReceived: 0, netReceived: 0, completedValue: 3500, completedUncollected: 2500,
            recordedRefunds: 0, undatedReceived: 1000, undatedRefunds: 200,
        });
    });

    it('acepta el efectivo confirmado sin usar la fecha del servicio o del registro', () => {
        const summary = summarizeFinances({
            ...input, includesDate: january,
            managedPayments: [payment('cash', 5003, 'verified', [['legacy', 5003]], undefined, {
                verification: { method: 'in-person', receivedAt: '2027-01-04T14:00:00.000Z', verifiedAt: '2027-02-04T14:00:00.000Z' },
            })],
        });
        expect(summary.grossReceived).toBe(5003);
        expect(summary.netReceived).toBe(-5107);
    });

    it('conserva cobros verificables y deja sin verificar devoluciones y neto si falla su integridad', () => {
        expect(summarizeFinances({ ...input, includesDate: all, refundsVerifiable: false })).toMatchObject({
            grossReceived: 65030, netReceived: null, recordedRefunds: null, pendingRefunds: null,
            undatedRefunds: null, projectedCount: 1,
        });
    });
});
