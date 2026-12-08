const RD_AREA_CODES = new Set(['809', '829', '849']);
const E164_GENERAL_REGEX = /^\+[1-9]\d{7,14}$/;

export function sanitizePhoneTyping(value) {
    const raw = String(value || '');
    const hasLeadingPlus = raw.trimStart().startsWith('+');
    const digits = raw.replace(/\D/g, '').slice(0, 15);
    return hasLeadingPlus ? `+${digits}` : digits;
}

export function normalizePhoneToE164(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return null;

    const hasPlus = trimmed.startsWith('+');
    const digits = trimmed.replace(/\D/g, '');

    if (!hasPlus) {
        if (digits.length === 10 && RD_AREA_CODES.has(digits.slice(0, 3))) {
            return `+1${digits}`;
        }
        if (
            digits.length === 11 &&
            digits.startsWith('1') &&
            RD_AREA_CODES.has(digits.slice(1, 4))
        ) {
            return `+${digits}`;
        }
        return null;
    }

    const candidate = `+${digits}`;
    if (!E164_GENERAL_REGEX.test(candidate)) {
        return null;
    }

    if (
        candidate.startsWith('+1') &&
        RD_AREA_CODES.has(candidate.slice(2, 5)) &&
        candidate.length !== 12
    ) {
        return null;
    }

    return candidate;
}

export function validatePhoneInput(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) {
        return 'Ingresa el teléfono o WhatsApp del cliente.';
    }

    const normalized = normalizePhoneToE164(trimmed);
    if (!normalized) {
        if (!trimmed.startsWith('+')) {
            return 'Para RD usa 10 dígitos (809, 829 o 849). Para otros países empieza con + y el código de país.';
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
    if (!normalized) {
        const fallbackDigits = String(rawPhone || '').replace(/\D/g, '');
        return `https://wa.me/${fallbackDigits}`;
    }
    return `https://wa.me/${normalized.slice(1)}`;
}
