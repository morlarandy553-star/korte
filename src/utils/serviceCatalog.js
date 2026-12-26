import { getAppointmentServiceTerms } from './appointmentService.js';
import { isHistoricalPrice, isHistoryRecord } from './appointmentHistory.js';

export const MIN_SERVICE_PRICE = 1;
export const MAX_SERVICE_PRICE = 100000;
export const MIN_SERVICE_DURATION_MINUTES = 5;
export const MAX_SERVICE_DURATION_MINUTES = 240;

const DECIMAL_PRICE_REGEX = /^\d+(?:\.\d{1,2})?$/;
const INTEGER_REGEX = /^\d+$/;

export function cleanServiceText(value) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export function serviceNameKey(value) {
    return cleanServiceText(value)
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLocaleLowerCase('es-DO');
}

export function parseStrictDecimalPrice(value) {
    if (typeof value === 'number') {
        if (!Number.isFinite(value) || value < 0) return NaN;
        return Math.round(value * 100) / 100 === value ? value : NaN;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!DECIMAL_PRICE_REGEX.test(trimmed)) return NaN;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : NaN;
    }
    return NaN;
}

export function parseStrictIntegerDuration(value) {
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) ? value : NaN;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!INTEGER_REGEX.test(trimmed)) return NaN;
        const parsed = Number(trimmed);
        return Number.isSafeInteger(parsed) ? parsed : NaN;
    }
    return NaN;
}

export function validateServiceDetails(raw, existingServices = [], excludeId = null) {
    const errors = {};
    if (!isHistoryRecord(raw)) {
        errors.submit = 'Los datos del servicio no tienen un formato válido.';
        return {
            service: null,
            errors,
            valid: false,
            code: 'INVALID_SERVICE_DETAILS',
        };
    }

    const name = cleanServiceText(raw.name);
    const normalizedCandidate = serviceNameKey(name);
    let hasDuplicateName = false;

    if (!name) {
        errors.name = 'Ingresa el nombre del servicio.';
    } else if (name.length < 2 || !/\p{L}/u.test(name)) {
        errors.name = 'El nombre debe tener al menos 2 caracteres válidos.';
    } else if (Array.isArray(existingServices)) {
        const isDuplicate = existingServices.some(
            (item) =>
                isHistoryRecord(item) &&
                item.id !== excludeId &&
                typeof item.name === 'string' &&
                serviceNameKey(item.name) === normalizedCandidate
        );
        if (isDuplicate) {
            hasDuplicateName = true;
            errors.name = 'Ya existe un servicio con ese nombre en tu catálogo.';
        }
    }

    if (raw.description !== undefined && raw.description !== null && typeof raw.description !== 'string') {
        errors.description = 'La descripción debe ser texto.';
    }
    const description = typeof raw.description === 'string' ? raw.description.trim() : '';

    const price = parseStrictDecimalPrice(raw.price);
    if (!Number.isFinite(price) || price < MIN_SERVICE_PRICE || price > MAX_SERVICE_PRICE) {
        errors.price = 'Ingresa una tarifa válida entre RD$1 y RD$100,000 (máximo 2 decimales).';
    }

    const durationMinutes = parseStrictIntegerDuration(raw.durationMinutes);
    if (
        !Number.isInteger(durationMinutes) ||
        durationMinutes < MIN_SERVICE_DURATION_MINUTES ||
        durationMinutes > MAX_SERVICE_DURATION_MINUTES
    ) {
        errors.durationMinutes = 'La duración debe ser un entero entre 5 y 240 minutos.';
    }

    const hasExplicitIsActive = raw.isActive !== undefined;
    if (hasExplicitIsActive && typeof raw.isActive !== 'boolean') {
        errors.isActive = 'El estado activo/inactivo del servicio no es válido.';
    }
    const isActive = hasExplicitIsActive ? raw.isActive : true;

    const errorKeys = Object.keys(errors);
    const valid = errorKeys.length === 0;
    const code = valid
        ? null
        : hasDuplicateName && errorKeys.length === 1
            ? 'DUPLICATE_SERVICE_NAME'
            : 'INVALID_SERVICE_DETAILS';

    return {
        service: valid
            ? {
                name,
                description,
                price,
                durationMinutes,
                isActive,
            }
            : null,
        errors,
        valid,
        code,
    };
}

export function getBookableActiveServices(services) {
    if (!Array.isArray(services)) return [];

    const idCounts = new Map();
    for (const item of services) {
        if (!isHistoryRecord(item) || typeof item.id !== 'string' || !item.id.trim()) continue;
        idCounts.set(item.id, (idCounts.get(item.id) || 0) + 1);
    }

    return services.filter((item) => {
        if (!isHistoryRecord(item) || item.isActive !== true) return false;
        if (typeof item.id !== 'string' || !item.id.trim() || idCounts.get(item.id) !== 1) return false;
        const terms = getAppointmentServiceTerms(item);
        return Boolean(terms && isHistoricalPrice(terms.price));
    });
}
