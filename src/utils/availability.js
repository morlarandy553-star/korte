import {
  civilDateToEpochDay, compareBusinessTime, getBusinessTime, getCivilWeekday, getTodayISO,
  isValidISODate, MILLISECONDS_PER_MINUTE,
} from './businessTime.js';

export { getTodayISO, isValidISODate };

const DAY_KEYS_BY_INDEX = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

const TIME_24_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const BOOKING_SLOT_STEP_MINUTES = 30;
export const DEFAULT_BUFFER_MINUTES = 0;
export const MIN_BUFFER_MINUTES = 0;
export const MAX_BUFFER_MINUTES = 60;
export const NEW_APPOINTMENT_BUFFER_MINUTES = DEFAULT_BUFFER_MINUTES;

export function isValidBufferMinutes(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) {
    return false;
  }
  const num = Number(value);
  return Number.isInteger(num) && num >= MIN_BUFFER_MINUTES && num <= MAX_BUFFER_MINUTES;
}

export function resolveConfiguredBufferMinutes(rules) {
  return isValidBufferMinutes(rules?.bufferMinutes) ? Number(rules.bufferMinutes) : DEFAULT_BUFFER_MINUTES;
}

export function getEffectiveEndMinutes(startMin, durationMinutes, bufferMinutes = 0) {
  if (!Number.isFinite(startMin) || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    return null;
  }
  const safeBuffer = Number.isFinite(bufferMinutes) && bufferMinutes >= 0 ? bufferMinutes : 0;
  return startMin + durationMinutes + safeBuffer;
}
export const BOOKING_CHANNELS = Object.freeze({
  PUBLIC: 'public',
  PANEL: 'panel',
  CALENDAR: 'calendar',
  WALK_IN: 'walk_in',
});

export function isInternalBookingChannel(channel) {
  return (
    channel === BOOKING_CHANNELS.PANEL ||
    channel === BOOKING_CHANNELS.CALENDAR ||
    channel === BOOKING_CHANNELS.WALK_IN
  );
}
export const FAMILY_BUFFER_MODES = Object.freeze({
  AFTER_GROUP: 'after-group',
  BETWEEN_MEMBERS: 'between-members',
});
export const MAX_GROUP_BOOKING_SIZE = 5;
export const WEEKDAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const WEEKDAY_LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function isValidTime24(timeStr) {
  return typeof timeStr === 'string' && TIME_24_REGEX.test(timeStr);
}

export function timeToMinutes(timeStr) {
  if (!isValidTime24(timeStr)) {
    return null;
  }
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

export function firstBookingStartMinute(openMin) {
  return Math.ceil(openMin / BOOKING_SLOT_STEP_MINUTES) * BOOKING_SLOT_STEP_MINUTES;
}

export function minutesToTime(totalMinutes) {
  if (!Number.isFinite(totalMinutes)) {
    return '';
  }
  const whole = Math.floor(totalMinutes);
  const safe = ((whole % 1440) + 1440) % 1440;
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function getDayKeyFromISO(dateISO) {
  return DAY_KEYS_BY_INDEX[getCivilWeekday(dateISO)] ?? null;
}

function rangesOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

function hasOwnProp(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObjectRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readOwnBreakId(brk) {
  if (!isPlainObjectRecord(brk) || !hasOwnProp(brk, 'id') || typeof brk.id !== 'string') {
    return '';
  }
  return brk.id.trim();
}

/**
 * Valida la estructura de `day.breaks` sin mutar `day` ni `day.breaks`.
 * Permite IDs ausentes o vacíos para su normalización y deduplicación posterior.
 */
export function validateDayBreaksStructure(day) {
  if (!isPlainObjectRecord(day)) {
    return 'La configuración del día no es un objeto válido.';
  }

  if (!hasOwnProp(day, 'breaks')) {
    return '';
  }

  const rawBreaks = day.breaks;
  if (rawBreaks === undefined) {
    return 'La propiedad breaks no puede ser undefined.';
  }
  if (rawBreaks === null) {
    return 'La propiedad breaks no puede ser null.';
  }
  if (!Array.isArray(rawBreaks)) {
    return 'La propiedad breaks debe ser un arreglo.';
  }

  for (let i = 0; i < rawBreaks.length; i += 1) {
    const brk = rawBreaks[i];
    if (!isPlainObjectRecord(brk)) {
      return `El descanso en la posición ${i} debe ser un objeto válido.`;
    }
    if (!hasOwnProp(brk, 'startTime') || typeof brk.startTime !== 'string') {
      return `El descanso en la posición ${i} debe tener startTime como texto.`;
    }
    if (!hasOwnProp(brk, 'endTime') || typeof brk.endTime !== 'string') {
      return `El descanso en la posición ${i} debe tener endTime como texto.`;
    }
    if (hasOwnProp(brk, 'label') && brk.label !== undefined && typeof brk.label !== 'string') {
      return `El descanso en la posición ${i} debe tener label como texto.`;
    }
  }

  return '';
}

/**
- Normaliza descansos desde el formato moderno (`breaks[]`) o heredado (`hasBreak`, `breakStart`, `breakEnd`).
 */
export function normalizeDayBreaks(day) {
  if (!isPlainObjectRecord(day)) {
    return [];
  }

  const hasBreaksProp = hasOwnProp(day, 'breaks');

  if (hasBreaksProp && Array.isArray(day.breaks)) {
    const dayPrefix = typeof day.key === 'string' && day.key.trim() ? day.key.trim() : 'day';
    const seenExistingIds = new Set();
    const preservedByIndex = day.breaks.map((brk) => {
      const rawId = readOwnBreakId(brk);
      if (rawId && !seenExistingIds.has(rawId)) {
        seenExistingIds.add(rawId);
        return rawId;
      }
      return '';
    });

    const allocatedIds = new Set(seenExistingIds);

    return day.breaks.map((brk, index) => {
      const preservedId = preservedByIndex[index];
      if (preservedId) {
        return {
          id: preservedId,
          startTime: isPlainObjectRecord(brk) && hasOwnProp(brk, 'startTime') && typeof brk.startTime === 'string' ? brk.startTime : '',
          endTime: isPlainObjectRecord(brk) && hasOwnProp(brk, 'endTime') && typeof brk.endTime === 'string' ? brk.endTime : '',
          label: isPlainObjectRecord(brk) && hasOwnProp(brk, 'label') && typeof brk.label === 'string' ? brk.label.trim() : '',
        };
      }

      const rawId = readOwnBreakId(brk);
      const baseId = rawId || `${dayPrefix}-break-${index + 1}`;
      let candidateId = baseId;
      let suffix = 2;
      while (allocatedIds.has(candidateId)) {
        candidateId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      allocatedIds.add(candidateId);

      return {
        id: candidateId,
        startTime: isPlainObjectRecord(brk) && hasOwnProp(brk, 'startTime') && typeof brk.startTime === 'string' ? brk.startTime : '',
        endTime: isPlainObjectRecord(brk) && hasOwnProp(brk, 'endTime') && typeof brk.endTime === 'string' ? brk.endTime : '',
        label: isPlainObjectRecord(brk) && hasOwnProp(brk, 'label') && typeof brk.label === 'string' ? brk.label.trim() : '',
      };
    });
  }

  if (!hasBreaksProp && day.hasBreak) {
    return [
      {
        id: `${day.key || 'day'}-break-1`,
        startTime: typeof day.breakStart === 'string' ? day.breakStart : '',
        endTime: typeof day.breakEnd === 'string' ? day.breakEnd : '',
        label: '',
      },
    ];
  }

  return [];
}

/**
- Valida la configuración de una jornada diaria y todos sus descansos.
- Los días cerrados omiten la validación semántica de horarios, pero siguen sujetos a validación estructural.
 */
export function getDayScheduleValidationError(day) {
  if (!isPlainObjectRecord(day)) return 'La configuración del día no es un objeto válido.';
  const breakStructureError = validateDayBreaksStructure(day);
  if (breakStructureError) {
    return breakStructureError;
  }

  if (!day.isOpen) {
    return '';
  }

  const openMin = timeToMinutes(day.openTime);
  const closeMin = timeToMinutes(day.closeTime);

  if (openMin === null || closeMin === null) {
    return 'Ingresa horas válidas de apertura y cierre.';
  }

  if (closeMin <= openMin) {
    return 'La hora de cierre debe ser posterior a la hora de apertura.';
  }

  const breaks = normalizeDayBreaks(day);
  const parsedBreaks = [];

  for (const brk of breaks) {
    const bStart = timeToMinutes(brk.startTime);
    const bEnd = timeToMinutes(brk.endTime);

    if (bStart === null || bEnd === null) {
      return 'Ingresa horas válidas de inicio y fin para cada descanso.';
    }

    if (bEnd <= bStart) {
      return 'El fin de cada descanso debe ser posterior al inicio.';
    }

    if (bStart < openMin || bEnd > closeMin || bEnd - bStart >= closeMin - openMin) {
      return 'Todos los descansos deben estar dentro de la jornada laboral.';
    }

    parsedBreaks.push({ startMin: bStart, endMin: bEnd });
  }

  parsedBreaks.sort((a, b) => a.startMin - b.startMin);
  for (let i = 1; i < parsedBreaks.length; i += 1) {
    if (parsedBreaks[i].startMin < parsedBreaks[i - 1].endMin) {
      return 'Los descansos no pueden superponerse entre sí.';
    }
  }

  return '';
}

/** Valida y normaliza un horario semanal completo al orden y formato canónicos. */
export function validateWeeklySchedule(schedule) {
  if (!Array.isArray(schedule) || schedule.length !== WEEKDAY_KEYS.length) {
    return { valid: false, code: 'INVALID_SCHEDULE', reason: 'El horario debe contener exactamente siete días.' };
  }
  const byKey = new Map();
  for (const day of schedule) {
    if (!isPlainObjectRecord(day) || !WEEKDAY_KEYS.includes(day.key) || byKey.has(day.key)) {
      return { valid: false, code: 'INVALID_SCHEDULE', reason: 'El horario contiene un día inválido o duplicado.' };
    }
    if (typeof day.label !== 'string' || !day.label.trim() || typeof day.isOpen !== 'boolean' ||
        typeof day.openTime !== 'string' || typeof day.closeTime !== 'string') {
      return { valid: false, code: 'INVALID_SCHEDULE', reason: `La estructura de ${day.key} está incompleta o es inválida.` };
    }
    const error = getDayScheduleValidationError(day);
    if (error) return { valid: false, code: 'INVALID_SCHEDULE', reason: `${day.label || day.key}: ${error}` };
    const canonicalBreaks = normalizeDayBreaks(day);
    byKey.set(day.key, {
      key: day.key,
      label: WEEKDAY_LABELS[WEEKDAY_KEYS.indexOf(day.key)],
      isOpen: day.isOpen,
      openTime: day.openTime,
      closeTime: day.closeTime,
      breaks: canonicalBreaks,
    });
  }
  if (byKey.size !== WEEKDAY_KEYS.length || WEEKDAY_KEYS.some((key) => !byKey.has(key))) {
    return { valid: false, code: 'INVALID_SCHEDULE', reason: 'El horario debe incluir cada día de la semana exactamente una vez.' };
  }
  return { valid: true, code: '', reason: '', schedule: WEEKDAY_KEYS.map((key) => byKey.get(key)) };
}

export function isBlockingAppointment(appointment) {
  return ['confirmed', 'completed', 'held'].includes(appointment?.status);
}

export function getAppointmentInterval(appointment) {
  const startMin = timeToMinutes(appointment?.startTime);
  const rawDuration = appointment?.durationMinutes;
  if (typeof rawDuration !== 'number' && typeof rawDuration !== 'string') return null;
  const duration = Number(rawDuration);
  if (startMin === null || !Number.isFinite(duration) || duration <= 0 || startMin + duration > 24 * 60) return null;
  return { startMin, endMin: startMin + duration };
}

export function isGroupAppointment(appointment) {
  return Boolean(
    typeof appointment?.bookingGroupId === 'string' &&
    appointment.bookingGroupId.trim() &&
    Number.isInteger(appointment.bookingGroupSize) &&
    appointment.bookingGroupSize >= 2 &&
    appointment.bookingGroupSize <= MAX_GROUP_BOOKING_SIZE
  );
}

export function getStoredAppointmentBuffer(appointment) {
  const buffer = appointment.rescheduledBufferMinutes ?? appointment.bufferMinutes;
  return Number.isFinite(buffer) && buffer >= 0 ? buffer : 0;
}

function getPreservedFamilySlot(history, appointment, dateISO, duration) {
  if (!history || !isGroupAppointment(appointment) || appointment.date !== dateISO ||
      appointment.durationMinutes !== duration ||
      !Object.values(FAMILY_BUFFER_MODES).includes(appointment.bookingGroupBufferMode) ||
      !Number.isSafeInteger(appointment.bufferMinutes) || appointment.bufferMinutes < 0) return null;

  const group = history.appointments
    .filter((member) => member?.bookingGroupId === appointment.bookingGroupId)
    .sort((a, b) => a.bookingGroupIndex - b.bookingGroupIndex);
  const memberBuffer = appointment.bookingGroupBufferMode === FAMILY_BUFFER_MODES.BETWEEN_MEMBERS
    ? appointment.bufferMinutes
    : 0;
  // Verify the original sequence even if some members have since moved or cancelled.
  const originalIntervals = group.map((member) => getAppointmentInterval({
    startTime: member.bookingGroupOriginalSlot?.startTime,
    durationMinutes: member.durationMinutes,
  }));
  const validGroup = group.length === appointment.bookingGroupSize && group.every((member, index) =>
    history.entries.get(member)?.messages.length === 0 &&
    member.bookingGroupIndex === index + 1 &&
    member.bookingGroupSize === appointment.bookingGroupSize &&
    member.bookingGroupBufferMode === appointment.bookingGroupBufferMode &&
    member.bufferMinutes === appointment.bufferMinutes &&
    member.createdAt === appointment.createdAt &&
    member.bookingGroupOriginalSlot?.date === dateISO &&
    Number.isSafeInteger(member.durationMinutes) &&
    originalIntervals[index] &&
    (index === 0 || originalIntervals[index - 1]?.endMin + memberBuffer === originalIntervals[index].startMin)
  );
  if (!validGroup) return null;

  const stillInBlock = (member) => isBlockingAppointment(member) &&
    !Object.hasOwn(member, 'rescheduledBufferMinutes') &&
    member.date === member.bookingGroupOriginalSlot.date &&
    member.startTime === member.bookingGroupOriginalSlot.startTime;
  if (!stillInBlock(appointment)) return null;

  const siblingIds = new Set();
  const index = appointment.bookingGroupIndex - 1;
  // A cancellation or move separates the remaining appointments into distinct runs.
  if (memberBuffer === 0) {
    for (let before = index - 1; before >= 0 && stillInBlock(group[before]); before -= 1) {
      siblingIds.add(group[before].id);
    }
    for (let after = index + 1; after < group.length && stillInBlock(group[after]); after += 1) {
      siblingIds.add(group[after].id);
    }
  }
  return { startMin: originalIntervals[index].startMin, buffer: appointment.bufferMinutes, siblingIds };
}

function isAppointmentBeingRescheduled(appointment, ignoreAppointmentId) {
  return ignoreAppointmentId !== null && appointment.id === ignoreAppointmentId &&
    (appointment.status === 'confirmed' || appointment.status === 'held');
}

function unambiguousIgnoredId(appointments, id) {
  return typeof id === 'string' && id.trim() && appointments.filter((appointment) => appointment?.id === id).length === 1 ? id : null;
}

export function validateAppointmentsForAvailability(appointments, ignoreAppointmentId = null) {
  if (!Array.isArray(appointments)) return { valid: false, reason: 'El registro de citas de la agenda es inválido.' };
  const ignoredId = unambiguousIgnoredId(appointments, ignoreAppointmentId);
  for (const appt of appointments) {
    if (!isPlainObjectRecord(appt)) return { valid: false, reason: 'Existe un registro de cita con formato inválido en la agenda; no se pueden calcular horarios disponibles.' };
    if (isAppointmentBeingRescheduled(appt, ignoredId) || appt.status === 'cancelled' || appt.status === 'no_show') continue;
    const statusLabel = appt.status === 'completed' ? 'completada' : appt.status === 'confirmed' ? 'confirmada' : 'de estado desconocido';
    if (!isValidISODate(appt.date)) return { valid: false, reason: `Existe una cita ${statusLabel} con fecha inválida en la agenda; no se pueden calcular horarios disponibles.` };
    if (!getAppointmentInterval(appt)) {
      return { valid: false, reason: `Existe una cita ${statusLabel} con horario o duración inválidos en esta fecha; no se pueden calcular horarios disponibles.` };
    }
  }
  return { valid: true, reason: '' };
}

/**
- Unifica cualquier bloqueo (nuevo o legado) al contrato único:
- { id, mode: 'full-day' | 'hours', startDate, endDate, startTime, endTime, reason }.
 */
export function normalizeBlock(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const isLegacy = typeof raw.date === 'string' && !raw.startDate;
  let mode;

  if (isLegacy) {
    mode = raw.allDay ? 'full-day' : 'hours';
  } else if (raw.mode === 'full-day' || raw.mode === 'hours') {
    mode = raw.mode;
  } else {
    return null;
  }

  const startDate = isLegacy ? raw.date : raw.startDate;
  if (!isValidISODate(startDate)) {
    return null;
  }

  if (mode === 'full-day') {
    const hasExplicitEndDate = raw.endDate !== undefined && raw.endDate !== null;
    const endDate = hasExplicitEndDate ? raw.endDate : startDate;

    if (!isValidISODate(endDate) || endDate < startDate) {
      return null;
    }

    return {
      id: raw.id || '',
      mode: 'full-day',
      startDate,
      endDate,
      startTime: null,
      endTime: null,
      reason: typeof raw.reason === 'string' ? raw.reason.trim() : '',
    };
  }

  const startTime = raw.startTime;
  const endTime = raw.endTime;
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (startMin === null || endMin === null || endMin <= startMin) {
    return null;
  }

  return {
    id: raw.id || '',
    mode: 'hours',
    startDate,
    endDate: startDate,
    startTime,
    endTime,
    reason: typeof raw.reason === 'string' ? raw.reason.trim() : '',
  };
}

function blockToEpochMinuteRange(rawBlock) {
  const block = normalizeBlock(rawBlock);
  if (!block) {
    return null;
  }

  const startDay = civilDateToEpochDay(block.startDate);
  if (block.mode === 'full-day') {
    const endDay = civilDateToEpochDay(block.endDate);
    return {
      start: startDay * 1440,
      end: (endDay + 1) * 1440,
    };
  }

  return {
    start: startDay * 1440 + timeToMinutes(block.startTime),
    end: startDay * 1440 + timeToMinutes(block.endTime),
  };
}

export function doBlocksOverlap(rawBlockA, rawBlockB) {
  const rangeA = blockToEpochMinuteRange(rawBlockA);
  const rangeB = blockToEpochMinuteRange(rawBlockB);
  if (!rangeA || !rangeB) {
    return false;
  }
  return rangesOverlap(rangeA.start, rangeA.end, rangeB.start, rangeB.end);
}

export function validateNewBlock(candidate, existingBlocks = [], todayISO = getTodayISO()) {
  if (!candidate || typeof candidate !== 'object') {
    return { valid: false, reason: 'Datos de bloqueo inválidos.' };
  }

  if (!Array.isArray(existingBlocks)) {
    return { valid: false, reason: 'La lista de bloqueos existentes tiene un formato inválido.' };
  }

  const startDate = candidate.startDate;
  if (!isValidISODate(startDate)) {
    return { valid: false, reason: 'Selecciona una fecha válida para el bloqueo.' };
  }

  if (startDate < todayISO) {
    return { valid: false, reason: 'No puedes bloquear fechas que ya pasaron.' };
  }

  if (candidate.mode === 'full-day') {
    const hasExplicitEndDate =
      candidate.endDate !== undefined && candidate.endDate !== null;
    const endDate = hasExplicitEndDate ? candidate.endDate : startDate;

    if (!isValidISODate(endDate)) {
      return { valid: false, reason: 'La fecha final del bloqueo no es válida.' };
    }
    if (endDate < startDate) {
      return { valid: false, reason: 'La fecha final no puede ser anterior a la fecha de inicio.' };
    }
  } else if (candidate.mode === 'hours') {
    const startMin = timeToMinutes(candidate.startTime);
    const endMin = timeToMinutes(candidate.endTime);
    if (startMin === null || endMin === null || endMin <= startMin) {
      return { valid: false, reason: 'La hora de fin debe ser posterior a la hora de inicio.' };
    }
  } else {
    return { valid: false, reason: 'Modalidad de bloqueo no soportada.' };
  }

  const normalizedCandidate = normalizeBlock({
    ...candidate,
    endDate:
      candidate.mode === 'full-day'
        ? candidate.endDate !== undefined && candidate.endDate !== null
          ? candidate.endDate
          : startDate
        : startDate,
  });

  if (!normalizedCandidate) {
    return { valid: false, reason: 'Datos de bloqueo inválidos.' };
  }

  const normalizedExistingBlocks = [];
  for (const rawExisting of existingBlocks) {
    const normalizedExisting = normalizeBlock(rawExisting);
    if (!normalizedExisting) {
      return {
        valid: false,
        reason: 'Existe un bloqueo registrado con formato inválido; corrígelo o elimínalo antes de agregar uno nuevo.',
      };
    }
    normalizedExistingBlocks.push(normalizedExisting);
  }

  const overlappingBlock = normalizedExistingBlocks.find((existing) =>
    doBlocksOverlap(normalizedCandidate, existing)
  );

  if (overlappingBlock) {
    return {
      valid: false,
      reason: 'Este bloqueo se superpone con otro bloqueo ya registrado en esa fecha u horario.',
    };
  }

  return { valid: true, block: normalizedCandidate, reason: '' };
}

export function getBlocksCoveringDate(blockedDates = [], dateISO) {
  if (!Array.isArray(blockedDates)) {
    throw new TypeError('blockedDates debe ser un arreglo.');
  }

  const normalizedBlocks = blockedDates.map((rawBlock, index) => {
    const normalized = normalizeBlock(rawBlock);
    if (!normalized) {
      throw new Error(`Bloqueo inválido en la posición ${index}.`);
    }
    return normalized;
  });

  if (!isValidISODate(dateISO)) {
    return [];
  }

  return normalizedBlocks.filter(
    (block) => dateISO >= block.startDate && dateISO <= block.endDate
  );
}

function resolveDayAvailabilityContext({
  dateISO,
  durationMinutes,
  schedule,
  rules,
  blockedDates,
  appointments,
  appointmentHistory,
  ignoreAppointmentId = null,
  now = new Date(),
  timeZone,
  channel = BOOKING_CHANNELS.PUBLIC,
}) {
  const normalizedChannel = isInternalBookingChannel(channel) ? channel : BOOKING_CHANNELS.PUBLIC;
  const isInternal = isInternalBookingChannel(normalizedChannel);

  const weeklyValidation = validateWeeklySchedule(schedule);
  if (!weeklyValidation.valid) return { ok: false, code: weeklyValidation.code, reason: weeklyValidation.reason };
  if (!isValidISODate(dateISO)) {
    return { ok: false, reason: 'Selecciona una fecha válida.' };
  }
  const historyError = appointmentHistory?.availabilityError(dateISO);
  if (historyError) return { ok: false, code: 'CORRUPT_STATE', reason: historyError };

  const serviceDuration = Number(durationMinutes);
  if (!Number.isFinite(serviceDuration) || serviceDuration <= 0) {
    return { ok: false, reason: 'Selecciona un servicio con duración válida.' };
  }

  if (!isInternal && rules?.isEmergencyPaused) {
    return {
      ok: false,
      reason: rules.emergencyNote?.trim()
        ? `Agenda pausada temporalmente: ${rules.emergencyNote.trim()}`
        : 'La barbería pausó temporalmente las reservas.',
    };
  }

  if (!Number.isFinite(now.getTime())) return { ok: false, reason: 'El reloj no permite verificar el horario.' };
  const businessNow = getBusinessTime(now, timeZone);
  if (dateISO < businessNow.dateISO) {
    return { ok: false, reason: 'No se puede reservar en fechas pasadas.' };
  }

  const dayKey = getDayKeyFromISO(dateISO);
  const daySchedule = weeklyValidation.schedule.find((item) => item.key === dayKey);

  if (!daySchedule || !daySchedule.isOpen) {
    return { ok: false, reason: 'La barbería permanece cerrada este día.' };
  }

  const dayValidationError = getDayScheduleValidationError(daySchedule);
  if (dayValidationError) {
    return { ok: false, reason: 'Horario laboral inválido para este día.' };
  }

  const rawBlockedDates = blockedDates === undefined ? [] : blockedDates;
  if (!Array.isArray(rawBlockedDates)) {
    return { ok: false, reason: 'La configuración de bloqueos de la agenda es inválida.' };
  }

  const dayBlocks = [];
  for (const rawBlock of rawBlockedDates) {
    const normalizedBlock = normalizeBlock(rawBlock);
    if (!normalizedBlock) {
      return {
        ok: false,
        reason: 'Existe un bloqueo con formato inválido en la agenda; no se pueden calcular horarios disponibles.',
      };
    }
    if (dateISO >= normalizedBlock.startDate && dateISO <= normalizedBlock.endDate) {
      dayBlocks.push(normalizedBlock);
    }
  }

  const rawAppointments = appointmentHistory?.blockingAppointments ?? (appointments === undefined ? [] : appointments);
  const appointmentValidation = validateAppointmentsForAvailability(rawAppointments, ignoreAppointmentId);
  if (!appointmentValidation.valid) return { ok: false, code: appointmentValidation.code, reason: appointmentValidation.reason };

  const openMin = timeToMinutes(daySchedule.openTime);
  const closeMin = timeToMinutes(daySchedule.closeTime);

  const fullDayBlock = dayBlocks.find((block) => block.mode === 'full-day');
  if (fullDayBlock) {
    return {
      ok: false,
      reason: fullDayBlock.reason
        ? `Día no disponible (${fullDayBlock.reason}).`
        : 'Este día está bloqueado en la agenda.',
    };
  }

  const rawMinLead = isInternal ? 0 : Number(rules?.minLeadMinutes ?? 0);
  const minLead = Number.isFinite(rawMinLead) && rawMinLead >= 0 ? rawMinLead : 0;

  const earliestInstant = new Date(now.getTime() + Math.ceil(minLead * MILLISECONDS_PER_MINUTE));
  if (!Number.isFinite(earliestInstant.getTime())) return { ok: false, reason: 'La anticipación mínima configurada no es válida.' };
  const earliestStart = normalizedChannel === BOOKING_CHANNELS.WALK_IN
    ? {
        dateISO: businessNow.dateISO,
        millisecondsOfDay:
          Math.floor(businessNow.millisecondsOfDay / MILLISECONDS_PER_MINUTE) * MILLISECONDS_PER_MINUTE,
      }
    : minLead === 0
      ? businessNow
      : getBusinessTime(earliestInstant, timeZone);

  const breaks = normalizeDayBreaks(daySchedule).map((brk) => ({
    startMin: timeToMinutes(brk.startTime),
    endMin: timeToMinutes(brk.endTime),
  }));

  const hourBlocks = dayBlocks
    .filter((block) => block.mode === 'hours')
    .map((block) => ({
      startMin: timeToMinutes(block.startTime),
      endMin: timeToMinutes(block.endTime),
      reason: block.reason,
    }));

  const ignoredId = unambiguousIgnoredId(rawAppointments, ignoreAppointmentId);
  const rescheduling = ignoredId && appointmentHistory?.appointments.find((appt) =>
    appt?.id === ignoredId && (appt.status === 'confirmed' || appt.status === 'held')
  );
  const preservedFamilySlot = getPreservedFamilySlot(appointmentHistory, rescheduling, dateISO, serviceDuration);
  const currentSlot = preservedFamilySlot?.startMin ?? (
    rescheduling && !isGroupAppointment(rescheduling) &&
    rescheduling.date === dateISO && rescheduling.durationMinutes === serviceDuration
      ? timeToMinutes(rescheduling.startTime)
      : null
  );
  const blockingAppointments = rawAppointments
    .filter((appt) =>
      appt.status !== 'cancelled' &&
      appt.status !== 'no_show' &&
      appt.date === dateISO &&
      !isAppointmentBeingRescheduled(appt, ignoredId)
    )
    .map((appt) => ({
      id: appt.id,
      buffer: getStoredAppointmentBuffer(appt),
      clientName: typeof appt.clientName === 'string' ? appt.clientName : '',
      startTime: appt.startTime,
      ...getAppointmentInterval(appt),
    }));

  const configuredBuffer = resolveConfiguredBufferMinutes(rules);

  return {
    ok: true,
    channel: normalizedChannel,
    openMin,
    closeMin,
    duration: serviceDuration,
    buffer: rescheduling ? getStoredAppointmentBuffer(rescheduling) : configuredBuffer,
    currentSlot,
    preservedFamilySlot,
    dateISO,
    earliestStart,
    breaks,
    hourBlocks,
    blockingAppointments,
  };
}

function evaluateCandidateInterval(ctx, startMin, duration, preservedSlot = null) {
  const endMin = startMin + duration;

  if (startMin < ctx.openMin || endMin > ctx.closeMin) {
    return {
      valid: false,
      reason: 'El horario seleccionado está fuera de la jornada laboral.',
    };
  }

  if (
    ctx.channel !== BOOKING_CHANNELS.WALK_IN &&
    startMin !== ctx.currentSlot &&
    startMin % BOOKING_SLOT_STEP_MINUTES !== 0
  ) {
    return {
      valid: false,
      reason: 'El turno debe empezar en una hora terminada en :00 o :30.',
    };
  }

  if (compareBusinessTime(ctx.dateISO, startMin, ctx.earliestStart) < 0) {
    return {
      valid: false,
      reason: 'El horario ya pasó o no cumple con la anticipación mínima requerida.',
    };
  }

  const hitsBreak = ctx.breaks.some((brk) =>
    rangesOverlap(startMin, endMin, brk.startMin, brk.endMin)
  );
  if (hitsBreak) {
    return {
      valid: false,
      restriction: 'break',
      reason: 'El horario seleccionado coincide con un descanso de la jornada.',
    };
  }

  const matchingBlock = ctx.hourBlocks.find((blk) =>
    rangesOverlap(startMin, endMin, blk.startMin, blk.endMin)
  );
  if (matchingBlock) {
    return {
      valid: false,
      restriction: 'blocked',
      reason: matchingBlock.reason
        ? `Horario bloqueado (${matchingBlock.reason}).`
        : 'El horario seleccionado está bloqueado en la agenda.',
    };
  }

  const conflictingAppt = ctx.blockingAppointments.find((appt) => {
    const buffer = preservedSlot?.siblingIds.has(appt.id)
      ? 0
      : Math.max(preservedSlot?.buffer ?? ctx.buffer, appt.buffer);
    return rangesOverlap(startMin, endMin, appt.startMin - buffer, appt.endMin + buffer);
  });
  if (conflictingAppt) {
    const overlapsAppointment = ctx.blockingAppointments.some((appt) =>
      rangesOverlap(startMin, endMin, appt.startMin, appt.endMin)
    );
    return {
      valid: false,
      restriction: overlapsAppointment ? 'appointment' : 'buffer',
      reason: `Choca con la cita de ${conflictingAppt.clientName || 'otro cliente'} (${conflictingAppt.startTime}) o con el margen entre citas.`,
    };
  }

  return { valid: true, reason: '' };
}

function evaluateCandidateMinute(ctx, startMin) {
  const preserved = ctx.preservedFamilySlot;
  return evaluateCandidateInterval(ctx, startMin, ctx.duration, preserved?.startMin === startMin ? preserved : null);
}

// Includes starts that cannot be booked so a calendar can explain why.
export function getSlotEvaluations(params) {
  const ctx = resolveDayAvailabilityContext(params);
  if (!ctx.ok) return { evaluations: [], reason: ctx.reason };

  const evaluations = [];
  for (let start = firstBookingStartMinute(ctx.openMin); start < ctx.closeMin; start += BOOKING_SLOT_STEP_MINUTES) {
    evaluations.push({ time: minutesToTime(start), ...evaluateCandidateMinute(ctx, start) });
  }
  return { evaluations, reason: '' };
}

/**
- Calcula los horarios de inicio disponibles ('HH:MM') para una fecha y duración dadas.
 */
export function getAvailableSlots(params) {
  const ctx = resolveDayAvailabilityContext(params);
  if (!ctx.ok) {
    return { slots: [], reason: ctx.reason, ...(ctx.code ? { code: ctx.code } : {}) };
  }

  const slots = [];
  const isWalkIn = ctx.channel === BOOKING_CHANNELS.WALK_IN;
  const firstStart = isWalkIn ? ctx.openMin : firstBookingStartMinute(ctx.openMin);
  const step = isWalkIn ? 1 : BOOKING_SLOT_STEP_MINUTES;
  for (
    let start = firstStart;
    start + ctx.duration <= ctx.closeMin;
    start += step
  ) {
    if (evaluateCandidateMinute(ctx, start).valid) {
      slots.push(minutesToTime(start));
    }
  }

  // Keep an existing start selectable when editing a booking made on an older grid.
  const currentSlot = ctx.currentSlot;
  if (currentSlot !== null && currentSlot % BOOKING_SLOT_STEP_MINUTES !== 0 &&
      evaluateCandidateMinute(ctx, currentSlot).valid) {
    slots.push(minutesToTime(currentSlot));
    slots.sort();
  }

  if (slots.length === 0) {
    return {
      slots: [],
      reason: 'No quedan espacios libres para esta duración en la fecha seleccionada.',
    };
  }

  return { slots, reason: '' };
}

/**
- Valida un turno puntual aplicando exactamente las mismas reglas que getAvailableSlots.
 */
export function validateAppointmentSlot({
  dateISO,
  startTime,
  durationMinutes,
  schedule,
  rules,
  blockedDates,
  appointments,
  appointmentHistory,
  ignoreAppointmentId = null,
  now = new Date(),
  timeZone,
  channel = BOOKING_CHANNELS.PUBLIC,
}) {
  const startMin = timeToMinutes(startTime);
  if (startMin === null) {
    return { valid: false, reason: 'Selecciona una hora de inicio válida.' };
  }

  const ctx = resolveDayAvailabilityContext({
    dateISO,
    durationMinutes,
    schedule,
    rules,
    blockedDates,
    appointments,
    appointmentHistory,
    ignoreAppointmentId,
    now,
    timeZone,
    channel,
  });

  if (!ctx.ok) {
    return { valid: false, reason: ctx.reason, ...(ctx.code ? { code: ctx.code } : {}) };
  }

  const { valid, reason } = evaluateCandidateMinute(ctx, startMin);
  return { valid, reason };
}

function parseGroupDurations(durations) {
  if (!Array.isArray(durations) || durations.length === 0) {
    return { ok: false, reason: 'Selecciona al menos un servicio con duración válida.' };
  }
  if (durations.length > MAX_GROUP_BOOKING_SIZE) {
    return { ok: false, reason: `Puedes reservar hasta ${MAX_GROUP_BOOKING_SIZE} personas en una misma solicitud.` };
  }
  const parsed = Array.from(durations, (item) => {
    if (typeof item !== 'number' && typeof item !== 'string') return NaN;
    return Number(item);
  });
  if (parsed.some((value) => !Number.isFinite(value) || value <= 0)) {
    return { ok: false, reason: 'Selecciona un servicio con duración válida para cada persona.' };
  }
  return { ok: true, durations: parsed };
}

function getGroupSpan(durations) {
  return durations.reduce((sum, duration) => sum + duration, 0);
}

function hasWholeMinuteGroupTimes(durations) {
  return durations.length === 1 || durations.every(Number.isInteger);
}

const INVALID_GROUP_TIMES = 'Los servicios del grupo deben expresarse en minutos completos.';

function evaluateGroupSequence(ctx, startMin, durations) {
  const totalSpanMinutes = getGroupSpan(durations);
  const check = evaluateCandidateInterval(ctx, startMin, totalSpanMinutes);
  if (!check.valid) return { ...check, items: [] };

  let cursorMin = startMin;
  const items = durations.map((duration, index) => {
    const endMin = cursorMin + duration;
    const item = {
      index,
      startTime: minutesToTime(cursorMin),
      endTime: minutesToTime(endMin),
      durationMinutes: duration,
    };
    cursorMin = endMin;
    return item;
  });

  return {
    valid: true,
    reason: '',
    items,
    totalSpanMinutes,
  };
}

/**
 * Calcula los horarios de inicio disponibles para un grupo consecutivo de servicios,
 * reutilizando exactamente el mismo contexto y validaciones que getAvailableSlots.
 * Solo el primer turno se alinea a la cuadrícula. Cada integrante empieza al
 * terminar el servicio anterior.
 */
export function getAvailableGroupSlots({
  dateISO,
  durations,
  schedule,
  rules,
  blockedDates,
  appointments,
  appointmentHistory,
  now = new Date(),
  timeZone,
}) {
  const parsedDurations = parseGroupDurations(durations);
  if (!parsedDurations.ok) {
    return { slots: [], reason: parsedDurations.reason };
  }
  const safeDurations = parsedDurations.durations;
  const ctx = resolveDayAvailabilityContext({
    dateISO,
    durationMinutes: safeDurations[0],
    schedule,
    rules,
    blockedDates,
    appointments,
    appointmentHistory,
    now,
    timeZone,
  });
  if (!ctx.ok) {
    return { slots: [], reason: ctx.reason, ...(ctx.code ? { code: ctx.code } : {}) };
  }
  if (!hasWholeMinuteGroupTimes(safeDurations)) {
    return { slots: [], reason: INVALID_GROUP_TIMES };
  }

  const requiredSpan = getGroupSpan(safeDurations);

  const slots = [];
  for (
    let start = firstBookingStartMinute(ctx.openMin);
    start + requiredSpan <= ctx.closeMin;
    start += BOOKING_SLOT_STEP_MINUTES
  ) {
    const seq = evaluateGroupSequence(ctx, start, safeDurations);
    if (seq.valid) {
      slots.push({
        startTime: minutesToTime(start),
        endTime: seq.items[seq.items.length - 1].endTime,
        totalSpanMinutes: seq.totalSpanMinutes,
        items: seq.items,
      });
    }
  }

  if (slots.length === 0) {
    return {
      slots: [],
      reason: 'No quedan espacios libres para todo el grupo en la fecha seleccionada.',
    };
  }

  return { slots, reason: '' };
}

/**
 * Valida una secuencia consecutiva de turnos para un grupo aplicando las mismas reglas
 * que getAvailableGroupSlots.
 */
export function validateGroupAppointmentSlots({
  dateISO,
  startTime,
  durations,
  schedule,
  rules,
  blockedDates,
  appointments,
  appointmentHistory,
  now = new Date(),
  timeZone,
}) {
  const startMin = timeToMinutes(startTime);
  if (startMin === null) {
    return { valid: false, reason: 'Selecciona una hora de inicio válida.', items: [] };
  }

  const parsedDurations = parseGroupDurations(durations);
  if (!parsedDurations.ok) {
    return { valid: false, reason: parsedDurations.reason, items: [] };
  }
  const safeDurations = parsedDurations.durations;

  const ctx = resolveDayAvailabilityContext({
    dateISO,
    durationMinutes: safeDurations[0],
    schedule,
    rules,
    blockedDates,
    appointments,
    appointmentHistory,
    now,
    timeZone,
  });
  if (!ctx.ok) {
    return { valid: false, reason: ctx.reason, items: [], ...(ctx.code ? { code: ctx.code } : {}) };
  }
  if (!hasWholeMinuteGroupTimes(safeDurations)) {
    return { valid: false, reason: INVALID_GROUP_TIMES, items: [] };
  }

  return evaluateGroupSequence(ctx, startMin, safeDurations);
}

/**
- Detecta citas confirmadas futuras que quedarían fuera de la jornada o dentro de descansos.
 */
export function findConflictingAppointmentsForDaySchedule({
  daySchedule,
  appointments = [],
  todayISO = getTodayISO(),
}) {
  if (!daySchedule || !daySchedule.key) {
    return [];
  }

  const futureDayAppointments = (appointments || []).filter((appt) => {
    if (appt?.status !== 'confirmed' && appt?.status !== 'held') return false;
    if (!isValidISODate(appt.date)) return true;
    if (appt.date < todayISO) return false;
    return getDayKeyFromISO(appt.date) === daySchedule.key;
  });

  if (!daySchedule.isOpen) {
    return futureDayAppointments;
  }

  const openMin = timeToMinutes(daySchedule.openTime);
  const closeMin = timeToMinutes(daySchedule.closeTime);
  if (openMin === null || closeMin === null || closeMin <= openMin) {
    return futureDayAppointments;
  }

  const breaks = normalizeDayBreaks(daySchedule)
    .map((brk) => ({
      startMin: timeToMinutes(brk.startTime),
      endMin: timeToMinutes(brk.endTime),
    }))
    .filter((brk) => brk.startMin !== null && brk.endMin !== null && brk.endMin > brk.startMin);

  return futureDayAppointments.filter((appt) => {
    const startMin = timeToMinutes(appt.startTime);
    const dur = Number(appt.durationMinutes);
    if (startMin === null || !Number.isFinite(dur) || dur <= 0) return true;
    const endMin = startMin + dur;

    if (startMin < openMin || endMin > closeMin) {
      return true;
    }

    return breaks.some((brk) => rangesOverlap(startMin, endMin, brk.startMin, brk.endMin));
  });
}

/**
- Detecta citas confirmadas futuras que coincidirían con un nuevo bloqueo.
 */
export function findConflictingAppointmentsForBlock({
  block,
  appointments = [],
  todayISO = getTodayISO(),
}) {
  const normalizedBlock = normalizeBlock(block);
  if (!normalizedBlock) {
    return [];
  }

  return (appointments || []).filter((appt) => {
    if (appt?.status !== 'confirmed' && appt?.status !== 'held') return false;
    if (!isValidISODate(appt.date) || appt.date < todayISO) return false;
    if (appt.date < normalizedBlock.startDate || appt.date > normalizedBlock.endDate) {
      return false;
    }

    if (normalizedBlock.mode === 'full-day') {
      return true;
    }

    const startMin = timeToMinutes(appt.startTime);
    const dur = Number(appt.durationMinutes);
    if (startMin === null || !Number.isFinite(dur) || dur <= 0) return false;

    const blockStart = timeToMinutes(normalizedBlock.startTime);
    const blockEnd = timeToMinutes(normalizedBlock.endTime);
    return rangesOverlap(startMin, startMin + dur, blockStart, blockEnd);
  });
}
