const DAY_KEYS_BY_INDEX = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
];

export function timeToMinutes(timeStr) {
    if (!timeStr || !timeStr.includes(':')) return 0;
    const [hours, minutes] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes) {
    const safe = ((totalMinutes % 1440) + 1440) % 1440;
    const hours = Math.floor(safe / 60);
    const minutes = safe % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function getTodayISO(now = new Date()) {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getDayKeyFromISO(dateISO) {
    const [year, month, day] = dateISO.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return DAY_KEYS_BY_INDEX[date.getDay()];
}

function rangesOverlap(startA, endA, startB, endB) {
    return startA < endB && endA > startB;
}

/**
 * Calcula los horarios de inicio disponibles (en formato 'HH:MM') para una fecha y duración dadas,
 * aplicando todas las reglas de jornada, descansos, bloqueos, emergencia, buffer, anticipación y citas.
 */
export function getAvailableSlots({
    dateISO,
    durationMinutes,
    schedule,
    rules,
    blockedDates,
    appointments,
    ignoreAppointmentId = null,
    now = new Date(),
}) {
    if (!dateISO || !durationMinutes) {
        return { slots: [], reason: 'Selecciona una fecha y un servicio.' };
    }

    if (rules?.isEmergencyPaused) {
        return {
            slots: [],
            reason: rules.emergencyNote?.trim()
                ? `Agenda pausada temporalmente: ${rules.emergencyNote.trim()}`
                : 'La barbería pausó temporalmente las reservas.',
        };
    }

    const todayISO = getTodayISO(now);
    if (dateISO < todayISO) {
        return { slots: [], reason: 'No se puede reservar en fechas pasadas.' };
    }

    const dayKey = getDayKeyFromISO(dateISO);
    const daySchedule = schedule.find((item) => item.key === dayKey);
    if (!daySchedule || !daySchedule.isOpen) {
        return { slots: [], reason: 'La barbería permanece cerrada este día.' };
    }

    const openMin = timeToMinutes(daySchedule.openTime);
    const closeMin = timeToMinutes(daySchedule.closeTime);
    if (closeMin <= openMin) {
        return { slots: [], reason: 'Horario laboral no disponible para este día.' };
    }

    const dayBlocks = (blockedDates || []).filter((block) => block.date === dateISO);
    const fullDayBlock = dayBlocks.find((block) => block.allDay);
    if (fullDayBlock) {
        return {
            slots: [],
            reason: fullDayBlock.reason
                ? `Día no disponible (${fullDayBlock.reason}).`
                : 'Este día está bloqueado en la agenda.',
        };
    }

    const buffer = Number(rules?.bufferMinutes || 0);
    const minLead = Number(rules?.minLeadMinutes || 0);
    const serviceDuration = Number(durationMinutes);
    const stepMinutes = 15;

    const minAllowedTodayMinutes =
        dateISO === todayISO
            ? now.getHours() * 60 + now.getMinutes() + minLead
            : -1;

    const activeAppointments = (appointments || []).filter(
        (appt) =>
            appt.date === dateISO &&
            appt.status !== 'cancelled' &&
            appt.id !== ignoreAppointmentId
    );

    const slots = [];

    for (let start = openMin; start + serviceDuration <= closeMin; start += stepMinutes) {
        const end = start + serviceDuration;

        if (dateISO === todayISO && start < minAllowedTodayMinutes) {
            continue;
        }

        if (daySchedule.hasBreak) {
            const breakStart = timeToMinutes(daySchedule.breakStart);
            const breakEnd = timeToMinutes(daySchedule.breakEnd);
            if (rangesOverlap(start, end, breakStart, breakEnd)) {
                continue;
            }
        }

        const hitsPartialBlock = dayBlocks.some((block) => {
            if (block.allDay) return true;
            const blockStart = timeToMinutes(block.startTime);
            const blockEnd = timeToMinutes(block.endTime);
            return rangesOverlap(start, end, blockStart, blockEnd);
        });
        if (hitsPartialBlock) {
            continue;
        }

        const hitsAppointment = activeAppointments.some((appt) => {
            const apptStart = timeToMinutes(appt.startTime);
            const apptEndWithBuffer = apptStart + Number(appt.durationMinutes) + buffer;
            const candidateEndWithBuffer = end + buffer;
            return rangesOverlap(start, candidateEndWithBuffer, apptStart, apptEndWithBuffer);
        });
        if (hitsAppointment) {
            continue;
        }

        slots.push(minutesToTime(start));
    }

    if (slots.length === 0) {
        return {
            slots: [],
            reason: 'No quedan espacios libres para esta duración en la fecha seleccionada.',
        };
    }

    return { slots, reason: '' };
}
