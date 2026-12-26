const RD_AREA_CODES = new Set(['809', '829', '849']);
const E164_GENERAL_REGEX = /^\+[1-9]\d{7,14}$/;
const NANP_NUMBER = /^1[2-9]\d{2}[2-9]\d{6}$/;

export function normalizePhoneToE164(rawInput) {
    if (typeof rawInput !== 'string') return null;
    const trimmed = rawInput.trim();
    const hasPlus = trimmed.startsWith('+');
    const number = (hasPlus ? trimmed.slice(1).trimStart() : trimmed).replace(/\((\d+)\)/g, '$1');
    if (!/^\d+(?:[ \t]+\d+|[ \t]*-[ \t]*\d+)*$/.test(number)) return null;
    let digits = number.replace(/[ \t-]/g, '');
    if (!hasPlus && digits.length === 10) digits = `1${digits}`;
    if (!hasPlus && (!NANP_NUMBER.test(digits) || !RD_AREA_CODES.has(digits.slice(1, 4)))) return null;
    const candidate = `+${digits}`;
    if (!E164_GENERAL_REGEX.test(candidate) || (digits.startsWith('1') && !NANP_NUMBER.test(digits))) return null;
    return candidate;
}

export function validatePhoneInput(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) {
        return 'Ingresa el teléfono o WhatsApp del cliente.';
    }

    const normalized = normalizePhoneToE164(rawInput);
    if (!normalized) {
        if (!trimmed.startsWith('+')) {
            return 'Ingresa un número válido de RD con 809, 829 o 849. Para otros países usa + y el código de país.';
        }
        return 'Número internacional inválido. Verifica el código de país y los dígitos (ej. +19175550198).';
    }

    return '';
}

export function formatPhoneForDisplay(rawPhone) {
    const normalized = normalizePhoneToE164(rawPhone);
    if (!normalized) {
        return String(rawPhone || '').trim();
    }

    if (
        normalized.startsWith('+1') &&
        normalized.length === 12 &&
        RD_AREA_CODES.has(normalized.slice(2, 5))
    ) {
        const area = normalized.slice(2, 5);
        const prefix = normalized.slice(5, 8);
        const line = normalized.slice(8, 12);
        return `(${area}) ${prefix}-${line}`;
    }

    return normalized;
}

export function buildWhatsappUrl(rawPhone) {
    const normalized = normalizePhoneToE164(rawPhone);
    return `https://wa.me/${normalized?.slice(1) || ''}`;
}
