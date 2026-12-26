import { timeToMinutes } from './availability.js';
import { getBusinessStartInstant, MILLISECONDS_PER_MINUTE } from './businessTime.js';

export const DEFAULT_BOOKING_MANAGEMENT_POLICY = Object.freeze({
    cancelLeadMinutes: 0,
    rescheduleLeadMinutes: 0,
});

export function isValidManagementLead(value) {
    return Number.isSafeInteger(value) && value >= 0 &&
        Number.isSafeInteger(value * MILLISECONDS_PER_MINUTE);
}

export function isManagementToken(value) {
    return typeof value === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

export function describeManagementLead(minutes) {
    return minutes === 0 ? 'hasta antes del inicio' : `con al menos ${minutes} min de anticipación`;
}

export function managementWindowError(appointment, leadMinutes, now) {
    if (appointment.status === 'cancelled') return 'Esta cita ya está cancelada.';
    if (appointment.status === 'no_show') return 'Esta cita fue registrada como inasistencia.';
    if (appointment.status === 'completed') return 'Esta cita ya fue completada.';
    if (appointment.status !== 'confirmed') return 'El estado de la cita requiere atención de la barbería.';
    const start = getBusinessStartInstant(appointment.date, timeToMinutes(appointment.startTime));
    if (!start) return 'No se pudo verificar el inicio de esta cita.';
    const remaining = start.getTime() - now.getTime();
    if (remaining <= 0) return 'Esta cita ya comenzó.';
    if (remaining < leadMinutes * MILLISECONDS_PER_MINUTE) {
        return `La gestión de esta cita requiere al menos ${leadMinutes} min de anticipación.`;
    }
    return '';
}
