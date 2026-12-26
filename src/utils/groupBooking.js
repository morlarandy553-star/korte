import { isHistoryRecord } from './appointmentHistory.js';
import { getAppointmentServiceTerms } from './appointmentService.js';
import { validateClientDetails } from './clientIdentity.js';
import { isGroupAppointment, MAX_GROUP_BOOKING_SIZE } from './availability.js';

export const MIN_GROUP_BOOKING_SIZE = 1;
export { isGroupAppointment, MAX_GROUP_BOOKING_SIZE };

export function sumPricesExact(items) {
    if (!Array.isArray(items)) return 0;
    const totalCents = items.reduce((sum, item) => {
        const numeric = Number(item?.price ?? 0);
        return Number.isFinite(numeric) ? sum + Math.round(numeric * 100) : sum;
    }, 0);
    return totalCents / 100;
}

export function formatGroupBadge(appointment) {
    if (!isGroupAppointment(appointment)) return '';
    const size = appointment.bookingGroupSize;
    const index = Number.isInteger(appointment.bookingGroupIndex) &&
        appointment.bookingGroupIndex >= 1 &&
        appointment.bookingGroupIndex <= size
        ? appointment.bookingGroupIndex
        : null;
    return index ? `Grupo ${index}/${size}` : `Grupo (${size})`;
}

export function buildGroupBookingSummary(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return {
            groupSize: 0,
            totalDurationMinutes: 0,
            startTime: '',
            endTime: '',
            totalPrice: 0,
        };
    }

    const totalDurationMinutes = items.reduce((sum, item) => {
        const duration = Number(item?.durationMinutes ?? 0);
        return Number.isFinite(duration) && duration > 0 ? sum + duration : sum;
    }, 0);

    return {
        groupSize: items.length,
        totalDurationMinutes,
        startTime: typeof items[0]?.startTime === 'string' ? items[0].startTime : '',
        endTime: typeof items[items.length - 1]?.endTime === 'string' ? items[items.length - 1].endTime : '',
        totalPrice: sumPricesExact(items),
    };
}

/**
 * Valida la estructura y los datos de contacto/destinatarios de una reserva pública (1 a 5 personas).
 * No consulta el catálogo ni la disponibilidad; eso se valida de forma autoritativa antes de guardar.
 */
export function validatePublicGroupBookingInput(payload) {
    if (!isHistoryRecord(payload)) {
        return {
            valid: false,
            code: 'INVALID_BOOKING_PAYLOAD',
            errors: { submit: 'Los datos de la reserva no tienen un formato válido.' },
            memberErrors: [],
            error: 'Los datos de la reserva no tienen un formato válido.',
        };
    }

    const members = Array.isArray(payload.members) ? payload.members : [];
    if (members.length < MIN_GROUP_BOOKING_SIZE) {
        const error = 'Agrega al menos una persona para realizar la reserva.';
        return {
            valid: false,
            code: 'GROUP_SIZE_INVALID',
            errors: { members: error },
            memberErrors: [],
            error,
        };
    }

    if (members.length > MAX_GROUP_BOOKING_SIZE) {
        const error = `Puedes reservar hasta ${MAX_GROUP_BOOKING_SIZE} personas en una misma solicitud.`;
        return {
            valid: false,
            code: 'GROUP_SIZE_EXCEEDED',
            errors: { members: error },
            memberErrors: [],
            error,
        };
    }

    const memberErrors = Array.from(members, () => ({}));
    const validatedMembers = [];
    const errors = {};

    for (const [index, member] of members.entries()) {
        const clientCheck = validateClientDetails({
            name: member?.clientName,
            phone: payload.clientPhone,
            contactName: payload.contactName,
        });

        if (clientCheck.errors.name) {
            memberErrors[index].name = clientCheck.errors.name;
            if (!errors.clientName) errors.clientName = clientCheck.errors.name;
        }
        if (clientCheck.errors.phone && !errors.clientPhone) {
            errors.clientPhone = clientCheck.errors.phone;
        }
        if (clientCheck.errors.contactName && !errors.contactName) {
            errors.contactName = clientCheck.errors.contactName;
        }

        const acceptedTerms = getAppointmentServiceTerms({
            id: member?.serviceId,
            name: member?.serviceName,
            description: member?.serviceDescription,
            price: member?.price,
            durationMinutes: member?.durationMinutes,
        });
        if (!acceptedTerms) {
            const serviceMsg = 'Selecciona un servicio válido para cada persona.';
            memberErrors[index].service = serviceMsg;
            if (!errors.service) errors.service = serviceMsg;
        }

        validatedMembers.push({
            clientName: clientCheck.client.name,
            acceptedTerms,
        });
    }

    const hasErrors = Object.keys(errors).length > 0;
    const contactCheck = hasErrors
        ? null
        : validateClientDetails({
            name: validatedMembers[0].clientName,
            phone: payload.clientPhone,
            contactName: payload.contactName,
        });

    return {
        valid: !hasErrors,
        code: hasErrors ? 'INVALID_CLIENT_DETAILS' : null,
        errors,
        memberErrors,
        error: hasErrors ? Object.values(errors)[0] : '',
        members: hasErrors ? [] : validatedMembers,
        clientPhone: hasErrors ? '' : contactCheck.client.phone,
        contactName: hasErrors ? '' : contactCheck.client.contactName,
        notes: typeof payload.notes === 'string' ? payload.notes.trim() : '',
    };
}

/**
 * Traduce razones técnicas/privadas del motor de disponibilidad a mensajes seguros para clientes públicos.
 * Nunca expone nombres de otros clientes, razones internas de bloqueos ni emergencyNote.
 */
export function toPublicAvailabilityMessage(result, { isPaused = false, emptyCatalog = false } = {}) {
    if (isPaused) {
        return 'En este momento no estamos recibiendo reservas en línea. Escríbenos por WhatsApp.';
    }
    if (emptyCatalog) {
        return 'No hay servicios disponibles en este momento.';
    }
    if (!result) {
        return 'Selecciona un servicio para consultar sus horarios.';
    }
    if (result.code) {
        return 'Las reservas no están disponibles temporalmente. Escríbenos por WhatsApp para consultar.';
    }

    const reason = typeof result.reason === 'string' ? result.reason : '';
    if (reason.includes('cerrada este día')) {
        return 'La barbería permanece cerrada este día.';
    }
    if (reason.includes('fechas pasadas')) {
        return 'No se puede reservar en fechas pasadas.';
    }
    if (reason.includes('paus')) {
        return 'En este momento no estamos recibiendo reservas en línea. Escríbenos por WhatsApp.';
    }
    if (reason.startsWith('Día no disponible') || reason.includes('bloqueado')) {
        return 'Este día no está disponible para reservas en línea.';
    }
    if (reason.includes('fecha válida')) {
        return 'Selecciona una fecha válida.';
    }
    if (reason.startsWith('No quedan espacios libres para todo el grupo')) {
        return 'No quedan horarios disponibles para todo el grupo en esta fecha. Prueba otra fecha o menos personas.';
    }
    return 'No hay horarios disponibles para esta selección en la fecha elegida.';
}
