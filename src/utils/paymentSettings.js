export const PAYMENT_MODES = Object.freeze({
    IN_PERSON: 'in-person',
    OPTIONAL_TRANSFER: 'optional-transfer',
    REQUIRED_TRANSFER: 'required-transfer',
});

export const PAYMENT_CURRENCY = 'DOP';
export const DEFAULT_PAYMENT_SETTINGS = Object.freeze({
    policy: Object.freeze({
        mode: PAYMENT_MODES.IN_PERSON,
        proofLeadMinutes: null,
        lastMinuteWindowMinutes: 15,
    }),
    bankAccounts: Object.freeze([]),
});

export function getNewBookingPaymentSettings(settings) {
    if (settings?.policy.mode !== PAYMENT_MODES.REQUIRED_TRANSFER) return settings;
    return { ...settings, policy: DEFAULT_PAYMENT_SETTINGS.policy };
}

function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isId(value) {
    return typeof value === 'string' && value !== '' && value === value.trim();
}

function singleLine(value) {
    return typeof value === 'string' && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
        ? value.trim().replace(/\s+/g, ' ')
        : '';
}

function positiveMinutes(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) return null;
    const minutes = Number(value);
    return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : null;
}

function invalidDetails(code, errors) {
    return { ok: false, code, errors, error: Object.values(errors)[0] };
}

export function validatePaymentPolicy(input) {
    const { mode, proofLeadMinutes, lastMinuteWindowMinutes } = input;
    const errors = {};
    const leadMinutes = positiveMinutes(proofLeadMinutes);
    const windowMinutes = positiveMinutes(lastMinuteWindowMinutes);
    if (!Object.values(PAYMENT_MODES).includes(mode)) {
        errors.mode = 'Selecciona una modalidad de pago válida.';
    }
    if (leadMinutes === null && (mode === PAYMENT_MODES.REQUIRED_TRANSFER || proofLeadMinutes !== null)) {
        errors.proofLeadMinutes = 'Indica la anticipación en minutos enteros mayores que cero.';
    }
    if (windowMinutes === null) {
        errors.lastMinuteWindowMinutes = 'Indica el plazo corto en minutos enteros mayores que cero.';
    }
    if (Object.keys(errors).length) return invalidDetails('INVALID_PAYMENT_POLICY', errors);
    return { ok: true, policy: { mode, proofLeadMinutes: leadMinutes, lastMinuteWindowMinutes: windowMinutes } };
}

export function validateBankAccount(input) {
    if (!isRecord(input)) return invalidDetails('INVALID_BANK_ACCOUNT', { submit: 'Ingresa los datos de la cuenta bancaria.' });

    const bankName = singleLine(input.bankName);
    const holderName = singleLine(input.holderName);
    const accountType = singleLine(input.accountType);
    const displayNumber = singleLine(input.accountNumber);
    const errors = {};
    if (!bankName) errors.bankName = 'Ingresa el nombre del banco.';
    if (!holderName) errors.holderName = 'Ingresa el nombre del titular.';
    if (!accountType) errors.accountType = 'Ingresa el tipo de cuenta.';
    if (!/^\d+(?:[ -]+\d+)*$/.test(displayNumber)) errors.accountNumber = 'Ingresa el número de cuenta como texto, usando dígitos y, si hace falta, espacios o guiones.';
    if (input.currency !== undefined && input.currency !== PAYMENT_CURRENCY) errors.currency = 'La cuenta debe estar en pesos dominicanos (DOP).';
    if (Object.keys(errors).length) return invalidDetails('INVALID_BANK_ACCOUNT', errors);
    return {
        ok: true,
        account: { bankName, holderName, accountType, accountNumber: displayNumber.replace(/[ -]/g, ''), currency: PAYMENT_CURRENCY },
    };
}

function bankAccountKey(account) {
    const bank = account.bankName.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-DO');
    return JSON.stringify([bank, account.accountNumber]);
}

export function isDuplicateBankAccount(account, accounts, excludeId) {
    const key = bankAccountKey(account);
    return accounts.some((candidate) => candidate.id !== excludeId && bankAccountKey(candidate) === key);
}

export function checkTransferAvailability(policy, bankAccounts) {
    if (policy.mode === PAYMENT_MODES.IN_PERSON || bankAccounts.some((account) => account.isActive)) {
        return { ok: true };
    }
    return {
        ok: false,
        code: 'ACTIVE_BANK_ACCOUNT_REQUIRED',
        error: 'La transferencia requiere una cuenta activa. Activa otra cuenta o guarda la modalidad Pago presencial antes de quedar sin cuentas activas.',
    };
}

export function inspectPaymentSettings(settings) {
    const invalid = {
        ok: false,
        code: 'INVALID_STORED_PAYMENT_SETTINGS',
        error: 'La configuración guardada contiene datos de pago inválidos o ambiguos. No se pueden modificar desde este panel.',
    };
    if (!isRecord(settings) || !isRecord(settings.policy) || !Array.isArray(settings.bankAccounts)) return invalid;
    const policy = validatePaymentPolicy(settings.policy);
    if (!policy.ok) return invalid;

    const ids = new Set();
    const keys = new Set();
    const bankAccounts = [];
    for (const record of settings.bankAccounts) {
        const validation = validateBankAccount(record);
        if (!validation.ok || !isId(record.id) || ids.has(record.id) ||
            record.currency !== PAYMENT_CURRENCY || typeof record.isActive !== 'boolean') return invalid;
        const key = bankAccountKey(validation.account);
        if (keys.has(key)) return invalid;
        ids.add(record.id);
        keys.add(key);
        bankAccounts.push({ ...validation.account, id: record.id, isActive: record.isActive });
    }
    return { ok: true, settings: { policy: policy.policy, bankAccounts } };
}

export function inspectBankAccountReferences(payments) {
    const ids = new Set();
    if (payments === undefined) return { verifiable: true, ids };
    if (!Array.isArray(payments)) return { verifiable: false, ids };
    let verifiable = true;
    for (const payment of payments) {
        if (isId(payment?.bankAccountId)) ids.add(payment.bankAccountId);
        else if (payment?.bankAccountId !== null) verifiable = false;
    }
    return { verifiable, ids };
}
