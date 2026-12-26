// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentCollection } from './AppointmentCollection';

const { useKorteMock } = vi.hoisted(() => ({ useKorteMock: vi.fn() }));
vi.mock('../../context/useKorte', () => ({ useKorte: useKorteMock }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(element, value) {
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value');
    descriptor.set.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('AppointmentCollection — idempotencia contra doble clic', () => {
    let host;
    let root;

    const startedAppointment = {
        id: 'appt-collect-1',
        clientName: 'Carlos Méndez',
        serviceId: 'srv-cut',
        serviceName: 'Corte adultos',
        price: 500,
        durationMinutes: 30,
        date: '2026-12-15',
        startTime: '10:00',
        status: 'confirmed',
    };

    beforeEach(() => {
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        vi.restoreAllMocks();
    });

    it('bloquea doble clic mientras el cobro está en vuelo y solo renueva idempotencyKey cuando responde ok: true', async () => {
        let resolveFirst;
        const collectAppointmentPayment = vi
            .fn()
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        resolveFirst = resolve;
                    }),
            )
            .mockReturnValueOnce({ ok: true })
            .mockReturnValueOnce({ ok: true });

        useKorteMock.mockReturnValue({
            appointments: [startedAppointment],
            paymentSettings: { policy: { mode: 'in-person' }, bankAccounts: [] },
            collectAppointmentPayment,
            switchTransferToCash: vi.fn(),
        });

        const now = new Date('2026-12-15T10:20:00-04:00');
        act(() => {
            root.render(
                <AppointmentCollection
                    appointment={startedAppointment}
                    entry={null}
                    now={now}
                    buttonClass="btn"
                />,
            );
        });

        act(() => {
            host.querySelector('button').click();
        });

        const amountInput = host.querySelector('input[inputmode="decimal"]');
        const confirmCheckbox = host.querySelector('input[type="checkbox"]');
        act(() => {
            setInputValue(amountInput, '500');
            confirmCheckbox.click();
        });

        const form = host.querySelector('form');
        const submitBtn = form.querySelector('button[type="submit"]');

        // Primer envío (queda pendiente) + segundo envío inmediato (doble clic bloqueado)
        act(() => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });

        expect(collectAppointmentPayment).toHaveBeenCalledTimes(1);
        expect(submitBtn.disabled).toBe(true);
        const firstKey = collectAppointmentPayment.mock.calls[0][1].idempotencyKey;
        expect(typeof firstKey).toBe('string');
        expect(firstKey.length).toBeGreaterThan(8);

        // Si el primer intento falla (ok: false), conserva la misma idempotencyKey al reintentar
        await act(async () => {
            resolveFirst({ ok: false, error: 'Error temporal de red' });
        });
        expect(submitBtn.disabled).toBe(false);

        act(() => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        expect(collectAppointmentPayment).toHaveBeenCalledTimes(2);
        const retryKey = collectAppointmentPayment.mock.calls[1][1].idempotencyKey;
        expect(retryKey).toBe(firstKey);
    });
});
