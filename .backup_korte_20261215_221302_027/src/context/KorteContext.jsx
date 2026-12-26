import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  findConflictingAppointmentsForBlock,
  findConflictingAppointmentsForDaySchedule,
  getAvailableSlots,
  getDayScheduleValidationError,
  getTodayISO,
  isValidISODate,
  isValidTime24,
  normalizeBlock,
  normalizeDayBreaks,
  normalizeSlotStepMinutes,
  validateAppointmentSlot,
  validateNewBlock,
} from '../utils/availability';
import { normalizePhoneToE164 } from '../utils/phone';
import { KorteContext } from './korteContextStore';

const STORAGE_KEY = 'korte_app_state_v1';
const VALID_APPOINTMENT_STATUSES = new Set(['confirmed', 'completed', 'cancelled']);

const DEFAULT_SERVICES = [
  {
    id: 'srv-adultos',
    name: 'Corte adultos',
    description: 'Corte clásico o degradado (fade) con terminación a navaja.',
    price: 500,
    durationMinutes: 30,
    isActive: true,
  },
  {
    id: 'srv-corte-barba',
    name: 'Corte + Barba',
    description: 'Corte completo más perfilado y rebajado de barba.',
    price: 750,
    durationMinutes: 45,
    isActive: true,
  },
  {
    id: 'srv-barba',
    name: 'Arreglo de barba',
    description: 'Perfilado con navaja, hidratación y toalla tibia.',
    price: 300,
    durationMinutes: 20,
    isActive: true,
  },
  {
    id: 'srv-ninos',
    name: 'Corte niños',
    description: 'Corte escolar o moderno para niños hasta 12 años.',
    price: 400,
    durationMinutes: 30,
    isActive: true,
  },
];

const DEFAULT_SCHEDULE = [
  {
    key: 'monday',
    label: 'Lunes',
    isOpen: true,
    openTime: '09:00',
    closeTime: '20:00',
    breaks: [{ id: 'monday-break-1', startTime: '12:30', endTime: '13:30', label: '' }],
  },
  {
    key: 'tuesday',
    label: 'Martes',
    isOpen: true,
    openTime: '09:00',
    closeTime: '20:00',
    breaks: [{ id: 'tuesday-break-1', startTime: '12:30', endTime: '13:30', label: '' }],
  },
  {
    key: 'wednesday',
    label: 'Miércoles',
    isOpen: true,
    openTime: '09:00',
    closeTime: '20:00',
    breaks: [{ id: 'wednesday-break-1', startTime: '12:30', endTime: '13:30', label: '' }],
  },
  {
    key: 'thursday',
    label: 'Jueves',
    isOpen: true,
    openTime: '09:00',
    closeTime: '20:00',
    breaks: [{ id: 'thursday-break-1', startTime: '12:30', endTime: '13:30', label: '' }],
  },
  {
    key: 'friday',
    label: 'Viernes',
    isOpen: true,
    openTime: '09:00',
    closeTime: '20:00',
    breaks: [{ id: 'friday-break-1', startTime: '12:30', endTime: '13:30', label: '' }],
  },
  {
    key: 'saturday',
    label: 'Sábado',
    isOpen: true,
    openTime: '09:00',
    closeTime: '20:00',
    breaks: [],
  },
  {
    key: 'sunday',
    label: 'Domingo',
    isOpen: false,
    openTime: '10:00',
    closeTime: '16:00',
    breaks: [],
  },
];

const DEFAULT_RULES = {
  isEmergencyPaused: false,
  emergencyNote: '',
  bufferMinutes: 5,
  minLeadMinutes: 30,
  slotStepMinutes: 15,
};

const DEFAULT_CLIENTS = [
  {
    id: 'cli-1',
    name: 'Carlos Méndez',
    phone: '+18095551420',
    visitsCount: 8,
    lastVisit: '2026-12-04',
    notes: 'Mid fade con navaja, barba perfilada natural, sin alcohol al final.',
  },
  {
    id: 'cli-2',
    name: 'Jordy Ramírez',
    phone: '+18295558831',
    visitsCount: 4,
    lastVisit: '2026-11-29',
    notes: 'Taper fade bajo, rebajar arriba solo con tijera.',
  },
  {
    id: 'cli-3',
    name: 'Luis Alberto Peña',
    phone: '+18495553092',
    visitsCount: 1,
    lastVisit: '2026-12-06',
    notes: '',
  },
];

const DEFAULT_SHOP = {
  name: 'Korte Barbería',
  whatsappPhone: '+18095550100',
  address: 'República Dominicana',
};

function sanitizeSchedule(rawSchedule) {
  if (!Array.isArray(rawSchedule) || rawSchedule.length === 0) {
    return DEFAULT_SCHEDULE;
  }
  return rawSchedule.map((day) => ({
    key: day.key,
    label: day.label,
    isOpen: Boolean(day.isOpen),
    openTime: typeof day.openTime === 'string' ? day.openTime : '',
    closeTime: typeof day.closeTime === 'string' ? day.closeTime : '',
    breaks: normalizeDayBreaks(day),
  }));
}

function sanitizeRules(rawRules) {
  const merged = { ...DEFAULT_RULES, ...(rawRules || {}) };
  return {
    isEmergencyPaused: Boolean(merged.isEmergencyPaused),
    emergencyNote: typeof merged.emergencyNote === 'string' ? merged.emergencyNote : '',
    bufferMinutes:
      Number.isFinite(Number(merged.bufferMinutes)) && Number(merged.bufferMinutes) >= 0
        ? Number(merged.bufferMinutes)
        : DEFAULT_RULES.bufferMinutes,
    minLeadMinutes:
      Number.isFinite(Number(merged.minLeadMinutes)) && Number(merged.minLeadMinutes) >= 0
        ? Number(merged.minLeadMinutes)
        : DEFAULT_RULES.minLeadMinutes,
    slotStepMinutes: normalizeSlotStepMinutes(merged.slotStepMinutes),
  };
}

function sanitizeBlockedDates(rawBlocks) {
  if (!Array.isArray(rawBlocks)) {
    return [];
  }
  return rawBlocks
    .map((item) => normalizeBlock(item))
    .filter(Boolean);
}

function sanitizeAppointments(rawAppointments) {
  if (!Array.isArray(rawAppointments)) {
    return [];
  }
  return rawAppointments
    .filter((appt) => {
      if (!appt || typeof appt !== 'object') return false;
      const dur = Number(appt.durationMinutes);
      const price = Number(appt.price);
      return (
        isValidISODate(appt.date) &&
        isValidTime24(appt.startTime) &&
        Number.isFinite(dur) &&
        dur > 0 &&
        Number.isFinite(price) &&
        price >= 0
      );
    })
    .map((appt) => ({
      ...appt,
      status: VALID_APPOINTMENT_STATUSES.has(appt.status) ? appt.status : 'confirmed',
      durationMinutes: Number(appt.durationMinutes),
      price: Number(appt.price),
    }));
}

function buildDefaultState() {
  return {
    shop: DEFAULT_SHOP,
    services: DEFAULT_SERVICES,
    schedule: DEFAULT_SCHEDULE,
    rules: DEFAULT_RULES,
    blockedDates: [],
    clients: DEFAULT_CLIENTS,
    appointments: [],
  };
}

function parseStatePayload(raw) {
  if (!raw) {
    return buildDefaultState();
  }
  const parsed = JSON.parse(raw);
  return {
    shop: { ...DEFAULT_SHOP, ...(parsed.shop || {}) },
    services: Array.isArray(parsed.services) ? parsed.services : DEFAULT_SERVICES,
    schedule: sanitizeSchedule(parsed.schedule),
    rules: sanitizeRules(parsed.rules),
    blockedDates: sanitizeBlockedDates(parsed.blockedDates),
    clients: Array.isArray(parsed.clients) ? parsed.clients : DEFAULT_CLIENTS,
    appointments: sanitizeAppointments(parsed.appointments),
  };
}

function loadInitialState() {
  if (typeof window === 'undefined') {
    return buildDefaultState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return parseStatePayload(raw);
  } catch {
    return buildDefaultState();
  }
}

export function KorteProvider({ children }) {
  const [state, setState] = useState(loadInitialState);
  const stateRef = useRef(state);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignora errores de cuota en modos privados restrictivos
    }
  }, [state]);

  useEffect(() => {
    function handleStorageSync(event) {
      if (event.storageArea && event.storageArea !== window.localStorage) {
        return;
      }
      if (event.key !== STORAGE_KEY && event.key !== null) {
        return;
      }
      try {
        const nextState = parseStatePayload(event.newValue);
        stateRef.current = nextState;
        setState(nextState);
      } catch {
        // Ignora payload malformado
      }
    }
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  const commitNextState = useCallback((updater) => {
    const nextState = typeof updater === 'function' ? updater(stateRef.current) : updater;
    stateRef.current = nextState;
    setState(nextState);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // Ignora errores de almacenamiento restringido
    }
    return nextState;
  }, []);

  const actions = useMemo(() => {
    function updateShopInfo(patch) {
      commitNextState((prev) => ({
        ...prev,
        shop: { ...prev.shop, ...patch },
      }));
    }

    function createService(formData) {
      commitNextState((prev) => ({
        ...prev,
        services: [{ id: crypto.randomUUID(), ...formData }, ...prev.services],
      }));
    }

    function updateService(serviceId, formData) {
      commitNextState((prev) => ({
        ...prev,
        services: prev.services.map((item) =>
          item.id === serviceId ? { ...item, ...formData } : item
        ),
      }));
    }

    function toggleServiceActive(serviceId) {
      commitNextState((prev) => ({
        ...prev,
        services: prev.services.map((item) =>
          item.id === serviceId ? { ...item, isActive: !item.isActive } : item
        ),
      }));
    }

    function deleteService(serviceId) {
      commitNextState((prev) => ({
        ...prev,
        services: prev.services.filter((item) => item.id !== serviceId),
      }));
    }

    function updateScheduleDay(dayKey, patch) {
      const current = stateRef.current;
      const targetDay = current.schedule.find((day) => day.key === dayKey);
      if (!targetDay) {
        return { ok: false, reason: 'Día no encontrado.' };
      }

      const candidateDay = {
        ...targetDay,
        ...patch,
        breaks: patch.breaks !== undefined ? normalizeDayBreaks({ ...targetDay, ...patch }) : targetDay.breaks,
      };

      const conflicts = findConflictingAppointmentsForDaySchedule({
        daySchedule: candidateDay,
        appointments: current.appointments,
      });

      if (conflicts.length > 0) {
        const first = conflicts[0];
        return {
          ok: false,
          reason: `No se puede guardar este cambio porque entra en conflicto con ${conflicts.length} cita(s) confirmada(s) (ej. ${first.clientName || 'Cliente'} el ${first.date} a las ${first.startTime}). Resuélvelas primero con el cliente.`,
          conflicts,
        };
      }

      commitNextState((prev) => ({
        ...prev,
        schedule: prev.schedule.map((day) => (day.key === dayKey ? candidateDay : day)),
      }));

      return { ok: true };
    }

    function copyScheduleDayToActive(sourceDayKey) {
      const current = stateRef.current;
      const sourceDay = current.schedule.find((day) => day.key === sourceDayKey);
      if (!sourceDay || !sourceDay.isOpen) {
        return { ok: false, reason: 'El día origen debe estar abierto.' };
      }

      const sourceError = getDayScheduleValidationError(sourceDay);
      if (sourceError) {
        return { ok: false, reason: sourceError };
      }

      const sourceBreaks = normalizeDayBreaks(sourceDay);
      const nextSchedule = current.schedule.map((day) => {
        if (day.key === sourceDayKey || !day.isOpen) {
          return day;
        }
        return {
          ...day,
          openTime: sourceDay.openTime,
          closeTime: sourceDay.closeTime,
          breaks: sourceBreaks.map((brk, idx) => ({
            ...brk,
            id: `${day.key}-break-${idx + 1}-${crypto.randomUUID().slice(0, 6)}`,
          })),
        };
      });

      for (const candidateDay of nextSchedule) {
        if (candidateDay.key === sourceDayKey || !candidateDay.isOpen) continue;
        const conflicts = findConflictingAppointmentsForDaySchedule({
          daySchedule: candidateDay,
          appointments: current.appointments,
        });
        if (conflicts.length > 0) {
          const first = conflicts[0];
          return {
            ok: false,
            reason: `No se puede copiar a ${candidateDay.label} porque afectaría la cita confirmada de ${first.clientName || 'Cliente'} (${first.date} ${first.startTime}).`,
            conflicts,
          };
        }
      }

      commitNextState((prev) => ({
        ...prev,
        schedule: nextSchedule,
      }));
      return { ok: true };
    }

    function updateBookingRules(patch) {
      commitNextState((prev) => ({
        ...prev,
        rules: sanitizeRules({ ...prev.rules, ...patch }),
      }));
    }

    function toggleEmergencyPause() {
      commitNextState((prev) => ({
        ...prev,
        rules: {
          ...prev.rules,
          isEmergencyPaused: !prev.rules.isEmergencyPaused,
        },
      }));
    }

    function addBlockedDate(newBlock) {
      const current = stateRef.current;
      const validation = validateNewBlock(newBlock, current.blockedDates, getTodayISO());
      if (!validation.valid) {
        return { ok: false, reason: validation.reason };
      }

      const conflicts = findConflictingAppointmentsForBlock({
        block: validation.block,
        appointments: current.appointments,
      });

      if (conflicts.length > 0) {
        const first = conflicts[0];
        return {
          ok: false,
          reason: `Este bloqueo coincide con ${conflicts.length} cita(s) confirmada(s) (ej. ${first.clientName || 'Cliente'} el ${first.date} a las ${first.startTime}). Reprograma o cancela esas citas primero.`,
          conflicts,
        };
      }

      const blockWithId = {
        ...validation.block,
        id: crypto.randomUUID(),
      };

      commitNextState((prev) => ({
        ...prev,
        blockedDates: [blockWithId, ...prev.blockedDates],
      }));

      return { ok: true, block: blockWithId };
    }

    function removeBlockedDate(blockId) {
      commitNextState((prev) => ({
        ...prev,
        blockedDates: prev.blockedDates.filter((item) => item.id !== blockId),
      }));
    }

    function createClient(formData) {
      commitNextState((prev) => ({
        ...prev,
        clients: [{ id: crypto.randomUUID(), ...formData }, ...prev.clients],
      }));
    }

    function updateClient(clientId, formData) {
      commitNextState((prev) => ({
        ...prev,
        clients: prev.clients.map((item) =>
          item.id === clientId ? { ...item, ...formData } : item
        ),
      }));
    }

    function deleteClient(clientId) {
      commitNextState((prev) => ({
        ...prev,
        clients: prev.clients.filter((item) => item.id !== clientId),
      }));
    }

    function createAppointment(payload) {
      let current = stateRef.current;
      try {
        const freshRaw = window.localStorage.getItem(STORAGE_KEY);
        if (freshRaw) {
          current = parseStatePayload(freshRaw);
          stateRef.current = current;
        }
      } catch {
        // Usa el estado en memoria si localStorage falla
      }

      const duration = Number(payload?.durationMinutes);
      const price = Number(payload?.price);

      if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(price) || price < 0) {
        return {
          ok: false,
          error: 'Los datos de precio o duración del servicio son inválidos.',
        };
      }

      const slotValidation = validateAppointmentSlot({
        dateISO: payload?.date,
        startTime: payload?.startTime,
        durationMinutes: duration,
        schedule: current.schedule,
        rules: current.rules,
        blockedDates: current.blockedDates,
        appointments: current.appointments,
      });

      if (!slotValidation.valid) {
        return {
          ok: false,
          error: slotValidation.reason,
        };
      }

      const normalizedPhone = payload?.clientPhone
        ? normalizePhoneToE164(payload.clientPhone) || String(payload.clientPhone).trim()
        : '';

      const created = {
        serviceId: payload.serviceId || '',
        serviceName: String(payload.serviceName || '').trim(),
        price,
        durationMinutes: duration,
        bufferMinutes: Number(current.rules?.bufferMinutes ?? 0),
        date: payload.date,
        startTime: payload.startTime,
        clientName: String(payload.clientName || '').trim(),
        clientPhone: normalizedPhone,
        notes: typeof payload.notes === 'string' ? payload.notes.trim() : '',
        source: payload.source || 'panel',
        id: crypto.randomUUID(),
        status: 'confirmed',
        createdAt: new Date().toISOString(),
      };

      const existingClientIndex = normalizedPhone
        ? current.clients.findIndex((cli) => cli.phone === normalizedPhone)
        : -1;

      const nextClients =
        normalizedPhone && existingClientIndex === -1
          ? [
              {
                id: crypto.randomUUID(),
                name: created.clientName,
                phone: normalizedPhone,
                visitsCount: 0,
                lastVisit: '',
                notes: created.notes || '',
              },
              ...current.clients,
            ]
          : current.clients;

      commitNextState({
        ...current,
        clients: nextClients,
        appointments: [created, ...current.appointments],
      });

      return { ok: true, appointment: created };
    }

    function updateAppointment(appointmentId, payload) {
      let current = stateRef.current;
      try {
        const freshRaw = window.localStorage.getItem(STORAGE_KEY);
        if (freshRaw) {
          current = parseStatePayload(freshRaw);
          stateRef.current = current;
        }
      } catch {
        // Usa el estado en memoria si localStorage falla
      }

      const target = current.appointments.find((item) => item.id === appointmentId);
      if (!target) {
        return { ok: false, error: 'No se encontró la cita solicitada.' };
      }

      if (target.status === 'completed') {
        return {
          ok: false,
          error: 'No se puede modificar una cita que ya fue completada.',
        };
      }

      const nextDate = payload?.date ?? target.date;
      const nextStartTime = payload?.startTime ?? target.startTime;
      const nextDuration = Number(target.durationMinutes);

      if (!Number.isFinite(nextDuration) || nextDuration <= 0) {
        return { ok: false, error: 'La duración de la cita es inválida.' };
      }

      const slotValidation = validateAppointmentSlot({
        dateISO: nextDate,
        startTime: nextStartTime,
        durationMinutes: nextDuration,
        schedule: current.schedule,
        rules: current.rules,
        blockedDates: current.blockedDates,
        appointments: current.appointments,
        ignoreAppointmentId: appointmentId,
      });

      if (!slotValidation.valid) {
        return {
          ok: false,
          error: slotValidation.reason,
        };
      }

      const normalizedPhone = payload?.clientPhone
        ? normalizePhoneToE164(payload.clientPhone) || String(payload.clientPhone).trim()
        : target.clientPhone;

      const updatedAppointment = {
        ...target,
        clientName:
          payload?.clientName !== undefined
            ? String(payload.clientName).trim()
            : target.clientName,
        clientPhone: normalizedPhone,
        date: nextDate,
        startTime: nextStartTime,
        notes:
          payload?.notes !== undefined
            ? String(payload.notes).trim()
            : target.notes,
        // Conserva snapshots históricos de servicio/tarifa/duración y vuelve a confirmed al reagendar
        serviceId: target.serviceId,
        serviceName: target.serviceName,
        price: target.price,
        durationMinutes: target.durationMinutes,
        status: 'confirmed',
      };

      commitNextState({
        ...current,
        appointments: current.appointments.map((item) =>
          item.id === appointmentId ? updatedAppointment : item
        ),
      });

      return { ok: true, appointment: updatedAppointment };
    }

    function changeAppointmentStatus(appointmentId, nextStatus) {
      if (!VALID_APPOINTMENT_STATUSES.has(nextStatus) || nextStatus === 'confirmed') {
        return { ok: false, error: 'Estado de cita no permitido.' };
      }

      const current = stateRef.current;
      const target = current.appointments.find((item) => item.id === appointmentId);
      if (!target) {
        return { ok: false, error: 'Cita no encontrada.' };
      }

      if (target.status !== 'confirmed') {
        return {
          ok: false,
          error:
            target.status === 'completed'
              ? 'Una cita completada no puede cambiar de estado.'
              : target.status === 'cancelled'
                ? 'Una cita cancelada no puede cambiar de estado.'
                : 'Solo se puede cambiar el estado de una cita confirmada.',
        };
      }

      let nextClients = current.clients;
      if (nextStatus === 'completed' && target.status !== 'completed' && target.clientPhone) {
        nextClients = current.clients.map((cli) => {
          if (cli.phone !== target.clientPhone) return cli;
          const nextLastVisit =
            !cli.lastVisit || target.date > cli.lastVisit ? target.date : cli.lastVisit;
          return {
            ...cli,
            visitsCount: Number(cli.visitsCount || 0) + 1,
            lastVisit: nextLastVisit,
          };
        });
      }

      commitNextState({
        ...current,
        clients: nextClients,
        appointments: current.appointments.map((item) =>
          item.id === appointmentId ? { ...item, status: nextStatus } : item
        ),
      });

      return { ok: true };
    }

    return {
      updateShopInfo,
      createService,
      updateService,
      toggleServiceActive,
      deleteService,
      updateScheduleDay,
      copyScheduleDayToActive,
      updateBookingRules,
      toggleEmergencyPause,
      addBlockedDate,
      removeBlockedDate,
      createClient,
      updateClient,
      deleteClient,
      createAppointment,
      updateAppointment,
      changeAppointmentStatus,
    };
  }, [commitNextState]);

  const activeServices = useMemo(
    () => state.services.filter((srv) => srv.isActive),
    [state.services]
  );

  const getSlotsForDate = useCallback(
    (dateISO, durationMinutes, ignoreAppointmentId = null) =>
      getAvailableSlots({
        dateISO,
        durationMinutes,
        schedule: state.schedule,
        rules: state.rules,
        blockedDates: state.blockedDates,
        appointments: state.appointments,
        ignoreAppointmentId,
      }),
    [state.schedule, state.rules, state.blockedDates, state.appointments]
  );

  const value = {
    ...state,
    activeServices,
    getSlotsForDate,
    ...actions,
  };

  return <KorteContext.Provider value={value}>{children}</KorteContext.Provider>;
}
