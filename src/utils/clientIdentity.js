import { getTodayISO, isValidISODate } from './businessTime';
import { normalizePhoneToE164, validatePhoneInput } from './phone';

const NON_NEGATIVE_INTEGER_REGEX = /^\d+$/;

function parseStrictNonNegativeInteger(value) {
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER
            ? value
            : NaN;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!NON_NEGATIVE_INTEGER_REGEX.test(trimmed)) return NaN;
        const parsed = Number(trimmed);
        return Number.isSafeInteger(parsed) && parsed >= 0 && parsed < Number.MAX_SAFE_INTEGER
            ? parsed
            : NaN;
    }
    return NaN;
}

export function validateClientHistory({ visitsCount = 0, lastVisit = '', notes = '' } = {}, todayISO = getTodayISO()) {
    const errors = {};
    const parsedVisits = parseStrictNonNegativeInteger(visitsCount);
    if (!Number.isInteger(parsedVisits)) {
        errors.visitsCount = 'Las visitas deben ser un número entero mayor o igual a 0.';
    }

    let normalizedLastVisit = '';
    if (lastVisit !== undefined && lastVisit !== null && lastVisit !== '') {
        if (typeof lastVisit !== 'string' || !isValidISODate(lastVisit)) {
            errors.lastVisit = 'Ingresa una fecha de última visita válida.';
        } else if (lastVisit > todayISO) {
            errors.lastVisit = 'La fecha de última visita no puede ser posterior a hoy.';
        } else if (Number.isInteger(parsedVisits) && parsedVisits === 0) {
            errors.lastVisit = 'Un cliente con 0 visitas no puede tener una fecha de última visita.';
        } else {
            normalizedLastVisit = lastVisit;
        }
    }

    let normalizedNotes = '';
    if (notes !== undefined && notes !== null) {
        if (typeof notes !== 'string') {
            errors.notes = 'Las notas deben ser texto.';
        } else {
            normalizedNotes = notes.trim();
        }
    }

    return {
        history: {
            visitsCount: Number.isInteger(parsedVisits) ? parsedVisits : 0,
            lastVisit: Number.isInteger(parsedVisits) && parsedVisits === 0 ? '' : normalizedLastVisit,
            notes: normalizedNotes,
        },
        errors,
        valid: Object.keys(errors).length === 0,
    };
}

export function cleanPersonName(value) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function canonicalPersonName(value) {
    return cleanPersonName(value).normalize('NFC').toLocaleLowerCase('es-DO');
}

export function personNameKey(value) {
    return canonicalPersonName(value).normalize('NFD').replace(/\p{M}/gu, '');
}

export function validateContactName(value) {
    const name = cleanPersonName(value);
    return name && (name.length < 2 || !/\p{L}/u.test(name))
        ? 'Escribe un nombre de contacto válido (mínimo 2 caracteres).'
        : '';
}

export function validateClientDetails({ name, phone, contactName }, { phoneOptional = false } = {}) {
    const rawPhone = typeof phone === 'string' ? phone.trim() : '';
    const allowEmptyPhone = Boolean(phoneOptional && rawPhone === '');
    const client = {
        name: cleanPersonName(name),
        phone: allowEmptyPhone ? '' : normalizePhoneToE164(phone),
        contactName: cleanPersonName(contactName),
    };
    const errors = {};
    if (client.name.length < 2 || !/\p{L}/u.test(client.name)) {
        errors.name = 'Escribe el nombre de quien recibe el servicio (mínimo 2 caracteres).';
    }
    if (!allowEmptyPhone && !client.phone) {
        errors.phone = validatePhoneInput(phone) || 'Ingresa un teléfono de contacto válido.';
    }
    const contactError = validateContactName(client.contactName);
    if (contactError) errors.contactName = contactError;
    return { client, errors, valid: Object.keys(errors).length === 0 };
}

export function findClientsByPhone(clients, phone) {
    const canonical = normalizePhoneToE164(phone);
    return canonical && Array.isArray(clients)
        ? clients.filter((client) => typeof client?.id === 'string' && client.id.trim() && normalizePhoneToE164(client.phone) === canonical)
        : [];
}

export function findUniqueRecordById(records, id) {
    if (!Array.isArray(records) || typeof id !== 'string' || !id.trim()) return null;
    const matches = records.filter((record) => record?.id === id);
    return matches.length === 1 ? matches[0] : null;
}

function legacyContactKey(name, phone) {
    const normalizedName = personNameKey(name);
    const normalizedPhone = normalizePhoneToE164(phone);
    return normalizedName && normalizedPhone ? JSON.stringify([normalizedName, normalizedPhone]) : null;
}

export function buildLegacyClientLookup(clients) {
    const contacts = new Map();
    const countsById = new Map();
    for (const client of clients) {
        if (!client) continue;
        const key = legacyContactKey(client.name, client.phone);
        if (key) contacts.set(key, contacts.has(key) ? null : client);
        if (typeof client.id === 'string' && client.id.trim()) {
            countsById.set(client.id, (countsById.get(client.id) || 0) + 1);
        }
    }

    return (appointment) => {
        if (appointment.source === 'whatsapp_link') return null;
        const match = contacts.get(legacyContactKey(appointment.clientName, appointment.clientPhone));
        return match && countsById.get(match.id) === 1 && canonicalPersonName(match.name) === canonicalPersonName(appointment.clientName)
            ? match.id
            : null;
    };
}
