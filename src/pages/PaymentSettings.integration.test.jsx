// @vitest-environment jsdom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { useKorte } from '../context/useKorte';
import { DEFAULT_PAYMENT_SETTINGS, PAYMENT_MODES, validatePaymentPolicy } from '../utils/paymentSettings';
import { Configuracion } from './Configuracion';
import { Reservar } from './Reservar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';
const { IN_PERSON, OPTIONAL_TRANSFER, REQUIRED_TRANSFER } = PAYMENT_MODES;
const exampleAccount = {
    bankName: 'Banco Ficticio Número Uno',
    holderName: 'Titular de prueba',
    accountType: 'Ahorros',
    accountNumber: '000-042',
};

function Observer({ onRender }) {
    const context = useKorte();
    useEffect(() => { onRender(context); }, [context, onRender]);
    return null;
}

describe('A6.3.1 | configuración administrativa de pagos', () => {
    let host;
    let root;
    let latest;

    function mount(initialState, Screen = Configuracion) {
        if (initialState !== undefined) localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));
        act(() => root.render(
            <KorteProvider>
                <Observer onRender={(context) => { latest = context; }} />
                <Screen />
            </KorteProvider>,
        ));
    }

    function call(action, ...args) {
        let result;
        act(() => { result = latest[action](...args); });
        return result;
    }

    function stored() {
        return JSON.parse(localStorage.getItem(STORAGE_KEY));
    }

    function setField(id, value) {
        const element = host.querySelector(`#${id}`);
        const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
        act(() => {
            setter.call(element, value);
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
        });
    }

    function click(text, container = host) {
        const button = [...container.querySelectorAll('button')].find((candidate) => candidate.textContent.trim() === text);
        expect(button).toBeDefined();
        act(() => button.click());
    }

    function openAccountForm() {
        click('Añadir cuenta');
        for (const [key, value] of Object.entries(exampleAccount)) setField(`bank-account-${key}`, value);
    }

    beforeEach(() => {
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
    });

    it.each([undefined, { shop: { name: 'Barbería de prueba' }, appointments: [] }])(
        'usa efectivo por defecto y solo ofrece las políticas vigentes en %o',
        (initialState) => {
            mount(initialState);
            expect(latest.paymentSettings).toEqual(DEFAULT_PAYMENT_SETTINGS);
            expect(host.querySelector('#payment-mode').value).toBe(IN_PERSON);
            expect(host.querySelector('#payment-proofLeadMinutes')).toBeNull();
            expect([...host.querySelector('#payment-mode').options].map((option) => option.value)).toEqual([IN_PERSON, OPTIONAL_TRANSFER]);
            expect(latest.paymentSettings.policy.lastMinuteWindowMinutes).toBe(15);
        },
    );

    it('guarda las dos modalidades vigentes y conserva la política tras recargar', () => {
        mount();
        expect(call('createBankAccount', exampleAccount).ok).toBe(true);
        setField('payment-mode', OPTIONAL_TRANSFER);
        click('Guardar política de pago');
        expect(stored().paymentSettings.policy.mode).toBe(OPTIONAL_TRANSFER);

        act(() => root.render(null));
        mount();
        expect(host.querySelector('#payment-mode').value).toBe(OPTIONAL_TRANSFER);
        expect(call('updatePaymentPolicy', { mode: REQUIRED_TRANSFER })).toMatchObject({ ok: false, code: 'PAYMENT_POLICY_RETIRED' });

        setField('payment-mode', IN_PERSON);
        click('Guardar política de pago');
        expect(stored().paymentSettings.policy.mode).toBe(IN_PERSON);
    });

    it('protege la modalidad y los datos bancarios actualizados mientras había borradores abiertos', () => {
        mount();
        expect(call('createBankAccount', exampleAccount).ok).toBe(true);
        const before = stored();
        click('Editar');
        setField('bank-account-holderName', 'Titular en borrador');
        setField('payment-mode', OPTIONAL_TRANSFER);

        const updated = {
            ...before,
            paymentSettings: {
                policy: { ...before.paymentSettings.policy, mode: OPTIONAL_TRANSFER },
                bankAccounts: before.paymentSettings.bankAccounts.map((account) => ({ ...account, holderName: 'Titular actualizado' })),
            },
        };
        const raw = JSON.stringify(updated);
        localStorage.setItem(STORAGE_KEY, raw);
        act(() => window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: raw })));

        const policy = host.querySelector('[aria-labelledby="payment-policy-heading"]');
        const editor = host.querySelector('[aria-labelledby="bank-account-editor-heading"]');
        for (const form of [policy, editor]) {
            expect(form.querySelector('[role="alert"]').textContent).toContain('otra pestaña');
            expect(form.querySelector('button[type="submit"]').disabled).toBe(true);
            act(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        }
        expect(host.querySelector('#bank-account-holderName').value).toBe('Titular en borrador');
        expect(stored()).toEqual(updated);
        click('Cargar modalidad guardada');
        expect(policy.querySelector('[role="alert"]')).toBeNull();
        click('Cancelar edición');
        click('Editar');
        expect(host.querySelector('#bank-account-holderName').value).toBe('Titular actualizado');
    });

    it.each([
        [{ mode: 'other' }, 'mode'],
        [{ mode: REQUIRED_TRANSFER }, 'proofLeadMinutes'],
        [{ mode: REQUIRED_TRANSFER, proofLeadMinutes: 0 }, 'proofLeadMinutes'],
        [{ mode: REQUIRED_TRANSFER, proofLeadMinutes: '15.5' }, 'proofLeadMinutes'],
        [{ mode: REQUIRED_TRANSFER, proofLeadMinutes: 45, lastMinuteWindowMinutes: -5 }, 'lastMinuteWindowMinutes'],
        [{ mode: REQUIRED_TRANSFER, proofLeadMinutes: 45, lastMinuteWindowMinutes: '' }, 'lastMinuteWindowMinutes'],
        [{ mode: REQUIRED_TRANSFER, proofLeadMinutes: 45, lastMinuteWindowMinutes: '9007199254740992' }, 'lastMinuteWindowMinutes'],
    ])('rechaza la política inválida %o antes de guardarla', (policy, field) => {
        mount();
        expect(validatePaymentPolicy({ ...DEFAULT_PAYMENT_SETTINGS.policy, ...policy })).toMatchObject({
            ok: false, code: 'INVALID_PAYMENT_POLICY', errors: { [field]: expect.any(String) },
        });
        expect(call('updatePaymentPolicy', policy).ok).toBe(false);
        expect(stored()).toBeNull();
    });

    it.each([OPTIONAL_TRANSFER, REQUIRED_TRANSFER])('exige una cuenta válida y activa para %s', (mode) => {
        mount();
        expect(call('createBankAccount', exampleAccount).ok).toBe(true);
        const [account] = latest.paymentSettings.bankAccounts;
        expect(call('setBankAccountActive', account.id, false).ok).toBe(true);
        const before = stored();
        expect(call('updatePaymentPolicy', { mode, proofLeadMinutes: 45 })).toMatchObject({
            ok: false, code: mode === OPTIONAL_TRANSFER ? 'ACTIVE_BANK_ACCOUNT_REQUIRED' : 'PAYMENT_POLICY_RETIRED',
        });
        expect(stored()).toEqual(before);
        expect(latest.paymentSettings.policy.mode).toBe(IN_PERSON);
    });

    it('crea, edita y elimina cuentas múltiples con ID estable y número de texto', () => {
        mount();
        openAccountForm();
        click('Guardar cuenta');
        const [first] = stored().paymentSettings.bankAccounts;
        expect(first).toMatchObject({ accountNumber: '000042', currency: 'DOP', isActive: true });
        expect(call('createBankAccount', {
            ...exampleAccount, bankName: 'Otro Banco Ficticio', pin: 'campo-descartado', id: 'id-externo',
        }).ok).toBe(true);
        const [, second] = stored().paymentSettings.bankAccounts;
        expect(second.id).not.toBe(first.id);
        expect(second.id).not.toBe('id-externo');
        expect(second).not.toHaveProperty('pin');

        const [row] = host.querySelectorAll('#bank-accounts-heading ~ ul > li');
        click('Editar', row);
        expect(host.querySelector('#bank-account-accountNumber').value).toBe('000042');
        setField('bank-account-holderName', 'Titular corregido de prueba');
        click('Guardar cuenta');
        expect(stored().paymentSettings.bankAccounts).toEqual([{ ...first, holderName: 'Titular corregido de prueba' }, second]);

        expect(call('setBankAccountActive', first.id, false).ok).toBe(true);
        expect(stored().paymentSettings.bankAccounts[0].isActive).toBe(false);
        expect(call('setBankAccountActive', first.id, true).ok).toBe(true);
        expect(stored().paymentSettings.bankAccounts[0].isActive).toBe(true);
        const [, secondRow] = host.querySelectorAll('#bank-accounts-heading ~ ul > li');
        click('Eliminar', secondRow);
        expect(stored().paymentSettings.bankAccounts).toHaveLength(2);
        click('Confirmar eliminación', secondRow);
        expect(stored().paymentSettings.bankAccounts.map((account) => account.id)).toEqual([first.id]);
    });

    it.each([
        [{ bankName: ' ' }, 'bankName'],
        [{ holderName: ' ' }, 'holderName'],
        [{ accountType: '' }, 'accountType'],
        [{ accountNumber: 42 }, 'accountNumber'],
        [{ accountNumber: '00abc42' }, 'accountNumber'],
        [{ currency: 'USD' }, 'currency'],
    ])('rechaza datos bancarios inválidos %o', (changes, field) => {
        mount();
        expect(call('createBankAccount', { ...exampleAccount, ...changes })).toMatchObject({
            ok: false, code: 'INVALID_BANK_ACCOUNT', errors: { [field]: expect.any(String) },
        });
        expect(stored()).toBeNull();
    });

    it('rechaza duplicados al crear o editar y no adopta un ID generado repetido', () => {
        mount();
        expect(call('createBankAccount', exampleAccount).ok).toBe(true);
        const duplicate = { ...exampleAccount, bankName: 'Banco Ficticio Numero UNO ', accountNumber: '00 0042' };
        expect(call('createBankAccount', duplicate)).toMatchObject({ ok: false, code: 'DUPLICATE_BANK_ACCOUNT' });
        expect(call('createBankAccount', { ...exampleAccount, accountNumber: '000043' }).ok).toBe(true);
        const [first, second] = latest.paymentSettings.bankAccounts;
        expect(call('updateBankAccount', second.id, duplicate)).toMatchObject({ ok: false, code: 'DUPLICATE_BANK_ACCOUNT' });

        vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(first.id);
        expect(call('createBankAccount', { ...exampleAccount, accountNumber: '000044' }))
            .toMatchObject({ ok: false, code: 'AMBIGUOUS_BANK_ACCOUNT_ID' });
        expect(stored().paymentSettings.bankAccounts).toEqual([first, second]);
    });

    it('conserva datos ambiguos guardados e impide editarlos o usarlos para habilitar transferencias', () => {
        const account = { ...exampleAccount, id: 'duplicate', currency: 'DOP', isActive: true };
        const paymentSettings = {
            policy: DEFAULT_PAYMENT_SETTINGS.policy,
            bankAccounts: [account, { ...account, accountNumber: '000043' }],
        };
        mount({ paymentSettings });
        expect(host.textContent).toContain('datos de pago inválidos o ambiguos');
        expect(call('updateBankAccount', 'duplicate', exampleAccount)).toMatchObject({ ok: false, code: 'INVALID_STORED_PAYMENT_SETTINGS' });
        expect(call('updatePaymentPolicy', { mode: OPTIONAL_TRANSFER })).toMatchObject({ ok: false, code: 'INVALID_STORED_PAYMENT_SETTINGS' });
        expect(stored().paymentSettings).toEqual(paymentSettings);
    });

    it.each([OPTIONAL_TRANSFER, REQUIRED_TRANSFER])('protege la última cuenta de la política vigente y conserva la histórica (%s)', (mode) => {
        mount();
        expect(call('createBankAccount', exampleAccount).ok).toBe(true);
        expect(call('createBankAccount', { ...exampleAccount, accountNumber: '000043' }).ok).toBe(true);
        const [first, second] = latest.paymentSettings.bankAccounts;
        if (mode === REQUIRED_TRANSFER) {
            const previous = stored();
            previous.paymentSettings.policy = { ...previous.paymentSettings.policy, mode, proofLeadMinutes: 45 };
            act(() => root.render(null));
            mount(previous);
            expect(host.textContent).toContain('El anticipo obligatorio se conserva en el historial');
            expect(call('setBankAccountActive', first.id, false).ok).toBe(true);
            expect(call('setBankAccountActive', second.id, false).ok).toBe(true);
            expect(stored().paymentSettings.policy).toEqual(previous.paymentSettings.policy);
            expect(call('updatePaymentPolicy', { mode: OPTIONAL_TRANSFER })).toMatchObject({ ok: false, code: 'ACTIVE_BANK_ACCOUNT_REQUIRED' });
            return;
        }
        expect(call('updatePaymentPolicy', { mode, proofLeadMinutes: 45 }).ok).toBe(true);
        expect(call('setBankAccountActive', first.id, false).ok).toBe(true);
        const before = stored();
        expect(call('setBankAccountActive', second.id, false)).toMatchObject({ ok: false, code: 'ACTIVE_BANK_ACCOUNT_REQUIRED' });
        expect(call('deleteBankAccount', second.id)).toMatchObject({ ok: false, code: 'ACTIVE_BANK_ACCOUNT_REQUIRED' });
        expect(stored()).toEqual(before);
        expect(call('updatePaymentPolicy', { mode: IN_PERSON }).ok).toBe(true);
        expect(call('deleteBankAccount', second.id).ok).toBe(true);
    });

    it.each([
        [[{ bankAccountId: 'historic' }], 'BANK_ACCOUNT_REFERENCED'],
        [[{}], 'UNVERIFIED_PAYMENT_HISTORY'],
    ])('impide borrar la cuenta si el historial de pagos es %o', (payments, code) => {
        const account = { ...exampleAccount, id: 'historic', currency: 'DOP', isActive: true };
        mount({ paymentSettings: { policy: DEFAULT_PAYMENT_SETTINGS.policy, bankAccounts: [account] }, payments });
        expect(call('deleteBankAccount', account.id)).toMatchObject({ ok: false, code });
        expect(stored().paymentSettings.bankAccounts).toEqual([account]);
        expect(call('setBankAccountActive', account.id, false).ok).toBe(true);
        expect(stored().payments).toEqual(payments);
    });

    it('conserva los dos formularios ante errores y confirma solo después de guardar', () => {
        mount();
        openAccountForm();
        setField('bank-account-accountNumber', 'mal escrito');
        click('Guardar cuenta');
        expect(host.querySelector('#bank-account-accountNumber-error')).not.toBeNull();
        expect(host.querySelector('#bank-account-bankName').value).toBe(exampleAccount.bankName);
        setField('bank-account-accountNumber', exampleAccount.accountNumber);

        const storageWrite = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota llena de prueba'); });
        click('Guardar cuenta');
        expect(host.textContent).toContain('Cuota llena de prueba');
        expect(host.querySelector('#bank-account-accountNumber').value).toBe(exampleAccount.accountNumber);
        expect(host.textContent).not.toContain('Cuenta bancaria guardada.');
        expect(latest.paymentSettings.bankAccounts).toEqual([]);
        expect(stored()).toBeNull();
        storageWrite.mockRestore();
        click('Guardar cuenta');
        expect(host.textContent).toContain('Cuenta bancaria guardada.');

        setField('payment-mode', OPTIONAL_TRANSFER);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Cuota llena de prueba'); });
        click('Guardar política de pago');
        expect(host.querySelector('#payment-mode').value).toBe(OPTIONAL_TRANSFER);
        expect(host.textContent).not.toContain('Política de pago guardada.');
        expect(stored().paymentSettings.policy.mode).toBe(IN_PERSON);
    });

    it('retiene el borrador cuando otra pestaña modifica el estado antes de guardar', () => {
        mount({ appointments: [] });
        openAccountForm();
        const externalState = { appointments: [], shop: { name: 'Actualización externa de prueba' } };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(externalState));
        click('Guardar cuenta');
        expect(stored()).toEqual(externalState);
        expect(host.textContent).toContain('Los datos cambiaron desde otra pestaña');
        expect(host.querySelector('#bank-account-bankName').value).toBe(exampleAccount.bankName);
        expect(host.textContent).not.toContain('Cuenta bancaria guardada.');
    });

    it('mantiene intactas las citas, incluso legadas, y excluye los datos bancarios de Reservar', () => {
        const legacy = {
            id: 'appt-legacy', clientName: 'Cliente de prueba', clientPhone: '8095550100', serviceId: 'test-cut',
            serviceName: 'Corte de prueba', date: '2027-01-04', startTime: '10:00',
            durationMinutes: '30', price: '500.25', status: 'confirmed',
        };
        const family = { ...legacy, id: 'appt-family', startTime: '10:30', clientId: null, bookingGroupId: 'family-test', bookingGroupSize: 2, bookingGroupIndex: 1 };
        const seed = { appointments: [legacy, family], clients: [], shop: { name: 'Barbería de prueba' } };
        mount(seed);
        expect(call('createBankAccount', exampleAccount).ok).toBe(true);
        expect(call('updatePaymentPolicy', { mode: OPTIONAL_TRANSFER }).ok).toBe(true);
        expect(stored()).toEqual({ ...seed, paymentSettings: latest.paymentSettings });

        mount(undefined, Reservar);
        expect(host.textContent).toContain('Barbería de prueba');
        expect(host.textContent).not.toContain(exampleAccount.bankName);
        expect(host.textContent).not.toContain(exampleAccount.holderName);
        expect(host.textContent).not.toContain('000042');
        expect(host.querySelector('#booking-bank-account')).toBeNull();
    });
});
