import { getAppointmentInterval, isValidISODate, isValidTime24 } from './availability';
import { compareBusinessTime, getBusinessTime } from './businessTime';
import { buildLegacyClientLookup } from './clientIdentity';

export const APPOINTMENT_STATUSES = new Set(['confirmed', 'completed', 'cancelled', 'held', 'no_show']);
export const CLIENT_REFERENCE_ISSUE = 'La referencia al cliente es inválida o ambigua.';
const UNKNOWN_HISTORY = 'No es posible verificar la disponibilidad porque hay citas sin una fecha fiable.';

export function isHistoryRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function recordId(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function countIds(records) {
    const counts = new Map();
    for (const record of records) {
        const id = recordId(record?.id);
        if (id) counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
}

function decimal(value) {
    return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value;
}

export function isHistoricalPrice(value) {
    return typeof value === 'number' && value >= 0 && Number.isSafeInteger(Math.round(value * 100))
        && Math.round(value * 100) / 100 === value;
}

export function getHistoricalInterval(appointment) {
    return Number.isFinite(appointment?.durationMinutes) ? getAppointmentInterval(appointment) : null;
}

export function hasAppointmentStarted(appointment, now = new Date()) {
    const interval = getAppointmentInterval(appointment);
    return Boolean(interval && compareBusinessTime(appointment.date, interval.startMin, getBusinessTime(now)) <= 0);
}

export function hasValidVisitCount(client) {
    const count = decimal(client?.visitsCount ?? 0);
    return Number.isSafeInteger(count) && count >= 0 && count < Number.MAX_SAFE_INTEGER;
}

export function inspectAppointmentHistory(rawAppointments, clients, { migrateClients = true } = {}) {
    const unavailable = !Array.isArray(rawAppointments);
    const rows = unavailable ? [] : rawAppointments;
    const ids = countIds(rows);
    const clientIds = countIds(clients);
    const visibleClients = clients.filter((client) => isHistoryRecord(client) && client.id === recordId(client.id)
        && clientIds.get(client.id) === 1 && typeof client.name === 'string' && typeof client.phone === 'string');
    const usableClientIds = new Set(visibleClients.map((client) => client.id));
    const clientMetricsUnverified = visibleClients.length !== clients.length || visibleClients.some((client) => !hasValidVisitCount(client));
    const originals = new Map();
    const entries = new Map();
    const issues = [];
    const blockingAppointments = [];
    const unverifiedDates = new Set();
    let unknownAvailability = unavailable;
    let lookupLegacyClient;

    const appointments = rows.map((raw, index) => {
        if (!isHistoryRecord(raw)) {
            unknownAvailability = true;
            issues.push({ key: `row:${index}`, date: null, unreadable: true, messages: ['El registro de cita tiene un formato inválido.'] });
            return raw;
        }
        const appointment = { ...raw, durationMinutes: decimal(raw.durationMinutes), price: decimal(raw.price) };
        const needsMigration = !Object.hasOwn(raw, 'clientId');
        if (needsMigration) appointment.clientId = null;

        const id = recordId(appointment.id);
        const uniqueId = id && id === appointment.id && ids.get(id) === 1;
        const date = isValidISODate(appointment.date) ? appointment.date : null;
        const validTime = isValidTime24(appointment.startTime);
        const interval = getHistoricalInterval(appointment);
        const knownStatus = APPOINTMENT_STATUSES.has(appointment.status);
        const validReference = appointment.clientId === null || usableClientIds.has(appointment.clientId);
        const messages = [];
        if (!uniqueId) messages.push(ids.get(id) > 1 ? 'Identificador de cita duplicado.' : 'Identificador de cita ausente o inválido.');
        if (!date) messages.push('Fecha de cita inválida.');
        if (!validTime) messages.push('Hora de inicio inválida.');
        if (!Number.isFinite(appointment.durationMinutes) || appointment.durationMinutes <= 0
            || appointment.durationMinutes > 1440 || (validTime && !interval)) messages.push('Duración histórica inválida.');
        if (!knownStatus) messages.push('Estado de cita desconocido.');
        if (appointment.status === 'held' && !recordId(appointment.paymentId)) messages.push('La retención carece de referencia al pago.');
        if (!isHistoricalPrice(appointment.price)) messages.push('Precio histórico inválido.');
        if (!recordId(appointment.serviceId) || !recordId(appointment.serviceName)) messages.push('Información histórica del servicio incompleta.');
        if (!validReference) messages.push(CLIENT_REFERENCE_ISSUE);
        if (Object.hasOwn(appointment, 'visitCreditPending') && (typeof appointment.visitCreditPending !== 'boolean'
            || (appointment.visitCreditPending && (needsMigration || appointment.status !== 'completed' || appointment.clientId !== null)))) {
            messages.push('El indicador de visita pendiente es inconsistente.');
        }
        if (needsMigration && migrateClients && messages.length === 0) {
            lookupLegacyClient ??= buildLegacyClientLookup(clients);
            const candidate = lookupLegacyClient(appointment);
            if (usableClientIds.has(candidate)) appointment.clientId = candidate;
        }

        const entry = { key: uniqueId ? `id:${id}` : `row:${index}`, date, messages,
            canRepairReference: messages.length === 1 && !validReference };
        entries.set(appointment, entry);
        if (messages.length) {
            originals.set(appointment, raw);
            issues.push(entry);
        }
        if (appointment.status !== 'cancelled' && appointment.status !== 'no_show') {
            if (!date) unknownAvailability = true;
            else if (!interval) unverifiedDates.add(date);
            else blockingAppointments.push({
                ...appointment,
                id: uniqueId ? id : null,
                status: knownStatus ? appointment.status : 'confirmed',
                clientName: typeof appointment.clientName === 'string' ? appointment.clientName : '',
            });
        }
        return appointment;
    });

    const history = { appointments, ids, entries, originals, issues, unavailable, unknownAvailability, unverifiedDates,
        blockingAppointments, visibleClients, clientMetricsUnverified };
    return { ...history, availabilityError: (date) => historyAvailabilityError(history, (affected) => affected === date) };
}

export function historyAvailabilityError(history, includesDate) {
    if (history?.unknownAvailability) return UNKNOWN_HISTORY;
    if (history && [...history.unverifiedDates].some(includesDate)) {
        return 'No es posible verificar la disponibilidad de la fecha afectada por una cita con hora o duración inválida.';
    }
    return '';
}

export function historyDataUnavailable(history, integrity) {
    return history.unavailable || ['corrupt', 'stale', 'storage-error'].includes(integrity.status);
}

export function historyTotalsUnavailable(history, integrity, includesDate) {
    return historyDataUnavailable(history, integrity) || history.issues.some(({ date }) => !date || includesDate(date));
}

export function historicalText(value, fallback = '') {
    return typeof value === 'string' && value.trim() ? value : fallback;
}
