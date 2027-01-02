import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOOKING_CHANNELS,
  DEFAULT_BUFFER_MINUTES,
  FAMILY_BUFFER_MODES,
  BOOKING_SLOT_STEP_MINUTES,
  MAX_GROUP_BOOKING_SIZE,
  findConflictingAppointmentsForBlock,
  findConflictingAppointmentsForDaySchedule,
  getAvailableGroupSlots,
  getAvailableSlots,
  getDayScheduleValidationError,
  getDayKeyFromISO,
  getStoredAppointmentBuffer,
  isGroupAppointment,
  isValidBufferMinutes,
  resolveConfiguredBufferMinutes,
  timeToMinutes,
  normalizeBlock,
  normalizeDayBreaks,
  validateAppointmentSlot,
  validateGroupAppointmentSlots,
  validateNewBlock,
  validateWeeklySchedule,
} from '../utils/availability';
import { getBusinessStartInstant, getTodayISO } from '../utils/businessTime';
import {
  DEFAULT_BOOKING_MANAGEMENT_POLICY, isManagementToken, isValidManagementLead, managementWindowError,
} from '../utils/bookingManagement';
import { normalizePhoneToE164, validatePhoneInput } from '../utils/phone';
import {
  cleanPersonName, findClientsByPhone, findUniqueRecordById,
  validateClientDetails, validateClientHistory, validateContactName,
} from '../utils/clientIdentity';
import { getBookableActiveServices, validateServiceDetails } from '../utils/serviceCatalog';
import {
  checkTransferAvailability,
  DEFAULT_PAYMENT_SETTINGS,
  getNewBookingPaymentSettings,
  inspectBankAccountReferences,
  inspectPaymentSettings,
  isDuplicateBankAccount,
  PAYMENT_MODES,
  validateBankAccount,
  validatePaymentPolicy,
} from '../utils/paymentSettings';
import {
  BOOKING_PAYMENT_METHODS, bookingPaymentAmounts, effectivePaymentMethod, getBookingPaymentQuote,
  makeBookingPayment, paymentTermsKey, PAYMENT_STATUSES, PAYMENT_STATUS_LABELS, snapshotAccount,
} from '../utils/bookingPayment';
import { canExpirePayment, effectiveMovementTime, inspectFinance, needsRejectedPaymentDecision, publicPaymentReceipt, REFUND_STATUSES } from '../utils/paymentLifecycle';
import {
  buildPublicBusinessProfile,
  DEFAULT_SHOP_PROFILE,
  sanitizeStoredShop,
  validateShopProfile,
} from '../utils/shopProfile';
import { buildBookingCalendar } from '../utils/bookingCalendar';
import {
  sumPricesExact,
  validatePublicGroupBookingInput,
} from '../utils/groupBooking';
import {
  combineSelectedServicesTerms,
  getAppointmentServiceTerms,
  matchesAppointmentServiceTerms,
  SERVICE_TERMS_CHANGED_MESSAGE,
  SERVICE_UNAVAILABLE_MESSAGE,
} from '../utils/appointmentService';
import {
  addScheduleBlockInDb,
  createClientInDb,
  createServiceInDb,
  createStaffInDb,
  deleteClientInDb,
  deleteServiceInDb,
  linkAppointmentClientInDb,
  loadBusinessWorkspace,
  recordPaymentInDb,
  reloadAppointmentsInDb,
  removeScheduleBlockInDb,
  replaceScheduleInDb,
  replaceStaffServicesInDb,
  saveAppointmentInDb,
  toggleServiceActiveInDb,
  updateAppointmentInDb,
  updateAppointmentStatusInDb,
  updateBusinessInDb,
  updateClientInDb,
  updateServiceInDb,
  updateStaffCommissionInDb,
  updateStaffInDb,
  uploadStaffAvatarInDb,
} from '../lib/supabase/adminApi';
import { calculateAppointmentBalance, PAYMENT_TYPES } from '../utils/financeUtils';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client';
import { useAppointmentsRealtime } from '../hooks/useAppointmentsRealtime';
import { KorteContext } from './korteContextStore';
import {
  hasAppointmentStarted, hasValidVisitCount, historyAvailabilityError, inspectAppointmentHistory, isHistoricalPrice, isHistoryRecord,
} from '../utils/appointmentHistory';

const isRemoteMode = isSupabaseConfigured && import.meta.env.MODE !== 'test';
const STORAGE_KEY = 'korte_app_state_v1';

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
  ...DEFAULT_BOOKING_MANAGEMENT_POLICY,
  isEmergencyPaused: false,
  emergencyNote: '',
  minLeadMinutes: 30,
  bufferMinutes: DEFAULT_BUFFER_MINUTES,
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

const DEFAULT_SHOP = DEFAULT_SHOP_PROFILE;

function sanitizeSchedule(rawSchedule) {
  const result = validateWeeklySchedule(rawSchedule);
  return result.valid ? result.schedule : null;
}

function sanitizeRules(rawRules) {
  const merged = { ...DEFAULT_RULES, ...(rawRules || {}) };
  return {
    isEmergencyPaused: Boolean(merged.isEmergencyPaused),
    emergencyNote: typeof merged.emergencyNote === 'string' ? merged.emergencyNote : '',
    cancelLeadMinutes: isValidManagementLead(merged.cancelLeadMinutes) ? merged.cancelLeadMinutes : 0,
    rescheduleLeadMinutes: isValidManagementLead(merged.rescheduleLeadMinutes) ? merged.rescheduleLeadMinutes : 0,
    bufferMinutes: resolveConfiguredBufferMinutes(merged),
    minLeadMinutes:
      Number.isFinite(Number(merged.minLeadMinutes)) && Number(merged.minLeadMinutes) >= 0
        ? Number(merged.minLeadMinutes)
        : DEFAULT_RULES.minLeadMinutes,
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

function buildDefaultState() {
  return {
    shop: isRemoteMode ? { ...DEFAULT_SHOP, name: '', slug: '', photos: [] } : DEFAULT_SHOP,
    paymentSettings: DEFAULT_PAYMENT_SETTINGS,
    services: isRemoteMode ? [] : DEFAULT_SERVICES,
    schedule: DEFAULT_SCHEDULE,
    rules: DEFAULT_RULES,
    blockedDates: [],
    clients: isRemoteMode ? [] : DEFAULT_CLIENTS,
    appointments: [],
  };
}

function newClientRecord(details, { visitsCount = 0, lastVisit = '', notes = '' } = {}) {
  return { id: crypto.randomUUID(), ...details, visitsCount, lastVisit, notes };
}

function creditClientVisit(clients, client, date) {
  return clients.map((item) => item === client ? {
    ...item,
    visitsCount: Number(item.visitsCount || 0) + 1,
    lastVisit: !item.lastVisit || date > item.lastVisit ? date : item.lastVisit,
  } : item);
}

function parseStatePayload(raw) {
  if (raw === null) {
    const history = inspectAppointmentHistory([], DEFAULT_CLIENTS);
    return {
      state: buildDefaultState(), history, finance: inspectFinance([], [], history),
      managementLinks: [],
      bankAccountReferences: inspectBankAccountReferences(),
      integrity: { status: 'healthy', recoverable: true, scheduleValid: true, reason: '' },
    };
  }
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('El estado persistido no es un objeto.');
  const scheduleMissing = !Object.prototype.hasOwnProperty.call(parsed, 'schedule');
  const schedule = scheduleMissing ? DEFAULT_SCHEDULE : sanitizeSchedule(parsed.schedule);
  const clients = Array.isArray(parsed.clients) ? parsed.clients : [];
  const history = inspectAppointmentHistory(parsed.appointments === undefined ? [] : parsed.appointments, clients,
    { migrateClients: Array.isArray(parsed.clients) });
  const blocksSafe = parsed.blockedDates === undefined || (Array.isArray(parsed.blockedDates) && parsed.blockedDates.every((block) => normalizeBlock(block)));
  const requiredCollectionsValid =
    (parsed.services === undefined || Array.isArray(parsed.services)) &&
    (parsed.blockedDates === undefined || Array.isArray(parsed.blockedDates)) &&
    (parsed.clients === undefined || Array.isArray(parsed.clients)) &&
    (parsed.shop === undefined || (parsed.shop && typeof parsed.shop === 'object' && !Array.isArray(parsed.shop))) &&
    (parsed.rules === undefined || (parsed.rules && typeof parsed.rules === 'object' && !Array.isArray(parsed.rules)));
  const recoverable = requiredCollectionsValid && !history.unavailable && blocksSafe;
  const state = {
    shop: sanitizeStoredShop(parsed.shop, {
      isShopPresent: Object.prototype.hasOwnProperty.call(parsed, 'shop'),
    }),
    paymentSettings: parsed.paymentSettings === undefined ? DEFAULT_PAYMENT_SETTINGS : parsed.paymentSettings,
    services: parsed.services === undefined ? DEFAULT_SERVICES : Array.isArray(parsed.services) ? parsed.services : [],
    schedule: schedule || DEFAULT_SCHEDULE,
    rules: sanitizeRules(parsed.rules),
    blockedDates: parsed.blockedDates === undefined ? [] : sanitizeBlockedDates(parsed.blockedDates),
    clients,
    appointments: history.appointments,
  };
  const scheduleValid = Boolean(schedule);
  const healthy = recoverable && scheduleValid;
  return {
    state,
    history,
    managementLinks: parsed.bookingManagementLinks === undefined ? [] : parsed.bookingManagementLinks,
    bankAccountReferences: inspectBankAccountReferences(parsed.payments),
    finance: inspectFinance(parsed.payments === undefined ? [] : parsed.payments, parsed.refunds === undefined ? [] : parsed.refunds, history),
    integrity: {
      status: healthy ? 'healthy' : recoverable ? 'schedule-corrupt' : 'corrupt',
      recoverable,
      scheduleValid,
      reason: !recoverable
        ? 'El estado contiene datos que no se pueden interpretar o guardar de forma segura.'
        : !scheduleValid ? 'El horario semanal está corrupto y requiere reparación.' : '',
    },
  };
}

function failedState(raw, status, reason) {
  const history = inspectAppointmentHistory(null, []);
  return { state: buildDefaultState(), raw, history, finance: inspectFinance([], [], history),
    bankAccountReferences: inspectBankAccountReferences(null),
    integrity: { status, recoverable: false, scheduleValid: false, reason } };
}

function changedScheduleDays(previous, proposed) {
  const hours = (day) => day?.isOpen ? [day.openTime, day.closeTime, day.breaks.map((item) => [item.startTime, item.endTime])] : null;
  return previous ? proposed.filter((day) => JSON.stringify(hours(day)) !== JSON.stringify(hours(previous.find((item) => item.key === day.key)))) : proposed;
}

function scheduleHistoryError(history, days) {
  if (days.length === 0) return '';
  const today = getTodayISO();
  return historyAvailabilityError(history, (date) => date >= today && days.some((day) => day.key === getDayKeyFromISO(date)));
}

export function KorteProvider({ children }) {
  const [initial] = useState(() => {
    let raw;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return failedState('__READ_FAILED__', 'storage-error', error?.message || 'No se pudo leer el almacenamiento.');
    }
    try {
      return { ...parseStatePayload(raw), raw };
    } catch (error) {
      return failedState(raw, 'corrupt', error?.message || 'El estado persistido no se pudo interpretar.');
    }
  });
  const [state, setState] = useState(initial.state);
  const [integrity, setIntegrity] = useState(initial.integrity);
  const [appointmentHistory, setAppointmentHistory] = useState(initial.history);
  const [finance, setFinance] = useState(initial.finance);
  const [payments, setPayments] = useState(() => initial.finance?.payments ?? []);
  const [staff, setStaff] = useState(() => [
    { id: '__default__', displayName: 'Barbero principal', isActive: true, commissionRate: 50, avatarUrl: null },
  ]);
  const [staffServices, setStaffServices] = useState([]);
  const [paymentDeadlineError, setPaymentDeadlineError] = useState('');
  const [businessId, setBusinessId] = useState(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(isRemoteMode);
  const [workspaceError, setWorkspaceError] = useState('');
  const businessIdRef = useRef(null);
  const defaultStaffIdRef = useRef(null);
  const timeZoneRef = useRef('America/Santo_Domingo');
  const storageSnapshotRef = useRef(initial.raw);
  const stateRef = useRef(state);
  const historyRef = useRef(initial.history);
  const bankAccountReferencesRef = useRef(initial.bankAccountReferences);
  const financeRef = useRef(initial.finance);
  const managementLinksRef = useRef(initial.managementLinks);
  const publicReceiptPaymentsRef = useRef(new Set());
  const integrityRef = useRef(initial.integrity);
  const recentGroupSubmissionsRef = useRef(new Set());
  const completedIdempotencyKeysRef = useRef(new Map());

  const updateIntegrity = useCallback((next) => {
    integrityRef.current = next;
    setIntegrity(next);
  }, []);

  const adoptState = useCallback((parsed, raw) => {
    storageSnapshotRef.current = raw;
    stateRef.current = parsed.state;
    historyRef.current = parsed.history;
    bankAccountReferencesRef.current = parsed.bankAccountReferences;
    financeRef.current = parsed.finance;
    managementLinksRef.current = parsed.managementLinks;
    setState(parsed.state);
    setAppointmentHistory(parsed.history);
    setFinance(parsed.finance);
    setPayments(parsed.finance?.payments ?? []);
    updateIntegrity(parsed.integrity);
  }, [updateIntegrity]);

  const applyRemoteState = useCallback((nextState, paymentsOverride) => {
    const paymentsList = paymentsOverride ?? financeRef.current.payments ?? [];
    const history = inspectAppointmentHistory(nextState.appointments, nextState.clients, { migrateClients: false });
    const legacyPayments = paymentsList.filter(
      (item) => (!item?.paymentType || item.paymentType === 'full') && item?.method !== 'card',
    );
    const nextFinance = {
      ...inspectFinance(legacyPayments, [], history),
      payments: paymentsList,
    };
    const nextIntegrity = { status: 'healthy', recoverable: true, scheduleValid: true, reason: '' };
    stateRef.current = nextState;
    historyRef.current = history;
    bankAccountReferencesRef.current = inspectBankAccountReferences(legacyPayments);
    financeRef.current = nextFinance;
    setState(nextState);
    setAppointmentHistory(history);
    setFinance(nextFinance);
    setPayments(paymentsList);
    updateIntegrity(nextIntegrity);
  }, [updateIntegrity]);

  useEffect(() => {
    if (!isRemoteMode) return undefined;
    let active = true;

    async function loadForSession(session) {
      const userId = session?.user?.id;
      if (!userId) {
        if (!active) return;
        businessIdRef.current = null;
        setBusinessId(null);
        setIsLoadingWorkspace(false);
        return;
      }

      setIsLoadingWorkspace(true);
      setWorkspaceError('');
      const result = await loadBusinessWorkspace(userId);
      if (!active) return;

      if (!result.ok) {
        setWorkspaceError(result.error || 'No se pudo cargar el espacio de trabajo.');
        setIsLoadingWorkspace(false);
        return;
      }

      businessIdRef.current = result.businessId;
      defaultStaffIdRef.current = result.defaultStaffId;
      timeZoneRef.current = result.timeZone;
      setBusinessId(result.businessId);
      setStaff(
        Array.isArray(result.staff) && result.staff.length > 0
          ? result.staff
          : [{ id: '__default__', displayName: 'Barbero principal', isActive: true, commissionRate: 50, avatarUrl: null }],
      );
      setStaffServices(Array.isArray(result.staffServices) ? result.staffServices : []);
      applyRemoteState(result.state, result.payments);
      setIsLoadingWorkspace(false);
    }

    let subscription = null;
    try {
      const supabase = getSupabaseClient();
      supabase.auth.getSession().then(({ data }) => {
        if (active) loadForSession(data?.session ?? null);
      });
      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (active) loadForSession(nextSession ?? null);
      });
      subscription = data?.subscription ?? null;
    } catch (err) {
      Promise.resolve().then(() => {
        if (!active) return;
        setWorkspaceError(err?.message || 'Error al inicializar la sesión.');
        setIsLoadingWorkspace(false);
      });
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [applyRemoteState]);

  const handleRealtimeRefresh = useCallback(async () => {
    const activeBusinessId = businessIdRef.current;
    if (!isRemoteMode || !activeBusinessId) return;
    const res = await reloadAppointmentsInDb(activeBusinessId, timeZoneRef.current);
    if (!res.ok) return;
    applyRemoteState({
      ...stateRef.current,
      appointments: res.appointments,
    });
  }, [applyRemoteState]);

  useAppointmentsRealtime({
    businessId: isRemoteMode ? businessId : null,
    onRefresh: handleRealtimeRefresh,
    enableSound: isRemoteMode,
  });

  useEffect(() => {
    if (isRemoteMode) return undefined;
    function handleStorageSync(event) {
      if (event.storageArea && event.storageArea !== window.localStorage) {
        return;
      }
      if (event.key !== STORAGE_KEY && event.key !== null) {
        return;
      }
      try {
        if (event.newValue === null) {
          updateIntegrity({ status: 'stale', recoverable: false, scheduleValid: false, reason: 'El almacenamiento fue eliminado desde otra pestaña.' });
          return;
        }
        const parsed = parseStatePayload(event.newValue);
        adoptState(parsed, event.newValue);
      } catch (error) {
        updateIntegrity({ status: 'corrupt', recoverable: false, scheduleValid: false, reason: error?.message || 'El almacenamiento externo está corrupto.' });
      }
    }
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, [adoptState, updateIntegrity]);

  const commitNextState = useCallback((updater, {
    repair = false, persistedPayload = null, storedChanges, newPublicAppointments, preserveAppointmentRows = false,
    checkedPaymentIds = [], checkRefunds = false,
  } = {}) => {
    const integrity = integrityRef.current;
    if (integrity.status !== 'healthy' && !(repair && integrity.status === 'schedule-corrupt' && integrity.recoverable)) {
      return { ok: false, code: integrity.status === 'storage-error' ? 'STORAGE_READ_FAILED' : 'CORRUPT_STATE', error: integrity.reason || 'El estado requiere reparación.' };
    }
    let currentRaw;
    try {
      currentRaw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return { ok: false, code: 'STORAGE_READ_FAILED', error: error?.message || 'No se pudo leer el almacenamiento.' };
    }
    if (currentRaw !== storageSnapshotRef.current) {
      updateIntegrity({ status: 'stale', recoverable: false, scheduleValid: integrity.scheduleValid, reason: 'Los datos cambiaron desde otra pestaña. Recarga antes de guardar.' });
      return { ok: false, code: 'STALE_STATE', error: 'Los datos cambiaron desde otra pestaña. Recarga antes de guardar.' };
    }
    const nextState = typeof updater === 'function' ? updater(stateRef.current) : updater;
    let serialized;
    let parsed;
    try {
      const previousPayload = JSON.parse(currentRaw);
      // Payment-only updates and new public bookings preserve the stored history as-is.
      const payload = persistedPayload ?? (storedChanges && !newPublicAppointments && !preserveAppointmentRows && previousPayload
        ? { ...previousPayload, ...storedChanges }
        : {
          ...previousPayload,
          ...nextState,
          ...storedChanges,
          appointments: newPublicAppointments && Array.isArray(previousPayload?.appointments)
            ? [...newPublicAppointments, ...previousPayload.appointments]
            : nextState.appointments.map((item, index) =>
              preserveAppointmentRows && index < (previousPayload?.appointments?.length ?? 0) && item === stateRef.current.appointments[index]
                ? previousPayload.appointments[index]
                : historyRef.current.originals.get(item) ?? item),
        });
      serialized = JSON.stringify(payload, (_key, value) => {
        if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('La copia contiene un número fuera de rango y no se puede guardar sin alterar los datos originales.');
        return value;
      });
      parsed = parseStatePayload(serialized);
      if (parsed.integrity.status !== 'healthy') return { ok: false, code: 'CORRUPT_STATE', error: parsed.integrity.reason };
      if (checkedPaymentIds.some((id) => !parsed.finance.entries.has(id)) || (checkRefunds && !parsed.finance.refundsVerifiable)) {
        return { ok: false, code: 'UNVERIFIED_PAYMENT_HISTORY', error: 'No se pudo comprobar la integridad del movimiento financiero.' };
      }
    } catch (error) {
      return { ok: false, code: 'CORRUPT_STATE', error: error?.message || 'No se pudo validar el estado antes de guardar.' };
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch (error) {
      return { ok: false, code: 'STORAGE_WRITE_FAILED', error: error?.message || 'No se pudo guardar el estado.' };
    }
    adoptState(parsed, serialized);
    return { ok: true, state: parsed.state };
  }, [adoptState, updateIntegrity]);

  const actions = useMemo(() => {
    const bankAccountNotFound = { ok: false, code: 'BANK_ACCOUNT_NOT_FOUND', error: 'No se encontró una cuenta bancaria única.' };

    function changePaymentSettings(update) {
      const current = inspectPaymentSettings(stateRef.current.paymentSettings);
      if (!current.ok) return current;
      const result = update(current.settings);
      if (!result.ok) return result;
      const { policy, bankAccounts } = result.settings;
      const availability = checkTransferAvailability(getNewBookingPaymentSettings({ policy }).policy, bankAccounts);
      if (!availability.ok) return availability;
      if (isRemoteMode && businessIdRef.current) {
        return updateBusinessInDb(businessIdRef.current, {
          paymentPolicy: result.settings.policy,
          bankAccounts: result.settings.bankAccounts,
        }).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({ ...stateRef.current, paymentSettings: result.settings });
          return { ok: true };
        });
      }
      const committed = commitNextState(
        (prev) => ({ ...prev, paymentSettings: result.settings }),
        { storedChanges: { paymentSettings: result.settings } },
      );
      return committed.ok ? { ok: true } : committed;
    }

    function updatePaymentPolicy(patch) {
      if (!isHistoryRecord(patch)) {
        return { ok: false, code: 'INVALID_PAYMENT_POLICY', error: 'Ingresa una política de pago válida.' };
      }
      return changePaymentSettings((settings) => {
        const next = { ...settings.policy, ...patch };
        if (next.mode === PAYMENT_MODES.REQUIRED_TRANSFER) {
          return { ok: false, code: 'PAYMENT_POLICY_RETIRED', error: 'La transferencia obligatoria solo se conserva en reservas históricas.' };
        }
        const result = validatePaymentPolicy(next);
        return result.ok ? { ok: true, settings: { ...settings, policy: result.policy } } : result;
      });
    }

    function saveBankAccount(details, accountId = null) {
      return changePaymentSettings((settings) => {
        const { bankAccounts } = settings;
        const target = accountId === null ? null : bankAccounts.find(({ id }) => id === accountId);
        if (accountId !== null && !target) return bankAccountNotFound;
        const result = validateBankAccount(details);
        if (!result.ok) return result;
        if (isDuplicateBankAccount(result.account, bankAccounts, target?.id)) {
          const error = 'Ya existe una cuenta con ese número en el mismo banco.';
          return { ok: false, code: 'DUPLICATE_BANK_ACCOUNT', errors: { accountNumber: error }, error };
        }

        const id = target?.id ?? crypto.randomUUID();
        if (!target && (bankAccounts.some((account) => account.id === id) || bankAccountReferencesRef.current.ids.has(id))) {
          return { ok: false, code: 'AMBIGUOUS_BANK_ACCOUNT_ID', error: 'No se pudo asignar un identificador único a la cuenta. Inténtalo de nuevo.' };
        }
        const account = { ...result.account, id, isActive: target?.isActive ?? true };
        return {
          ok: true,
          settings: {
            ...settings,
            bankAccounts: target ? bankAccounts.map((item) => item === target ? account : item) : [...bankAccounts, account],
          },
        };
      });
    }

    function createBankAccount(details) {
      return saveBankAccount(details);
    }

    function updateBankAccount(accountId, details) {
      return typeof accountId === 'string' ? saveBankAccount(details, accountId) : bankAccountNotFound;
    }

    function setBankAccountActive(accountId, isActive) {
      if (typeof isActive !== 'boolean') return { ok: false, code: 'INVALID_BANK_ACCOUNT_STATUS', error: 'Indica si la cuenta está activa o inactiva.' };
      return changePaymentSettings((settings) => {
        if (!settings.bankAccounts.some(({ id }) => id === accountId)) return bankAccountNotFound;
        return {
          ok: true,
          settings: {
            ...settings,
            bankAccounts: settings.bankAccounts.map((account) => account.id === accountId ? { ...account, isActive } : account),
          },
        };
      });
    }

    function deleteBankAccount(accountId) {
      return changePaymentSettings((settings) => {
        if (!settings.bankAccounts.some(({ id }) => id === accountId)) return bankAccountNotFound;
        const history = bankAccountReferencesRef.current;
        if (history.ids.has(accountId)) {
          return { ok: false, code: 'BANK_ACCOUNT_REFERENCED', error: 'La cuenta tiene pagos vinculados y debe conservarse. Puedes desactivarla.' };
        }
        if (!history.verifiable) {
          return { ok: false, code: 'UNVERIFIED_PAYMENT_HISTORY', error: 'No se puede verificar si el historial de pagos hace referencia a esta cuenta.' };
        }
        return {
          ok: true,
          settings: { ...settings, bankAccounts: settings.bankAccounts.filter(({ id }) => id !== accountId) },
        };
      });
    }

    function updateShopInfo(patch) {
      const validation = validateShopProfile(patch, {
        existingShop: stateRef.current.shop,
      });
      if (!validation.valid) {
        return {
          ok: false,
          code: validation.code,
          errors: validation.errors,
          error: validation.error,
        };
      }
      if (isRemoteMode && businessIdRef.current) {
        return updateBusinessInDb(businessIdRef.current, validation.profile).then((res) => {
          if (!res.ok) return res;
          const nextShop = { ...stateRef.current.shop, ...validation.profile };
          applyRemoteState({ ...stateRef.current, shop: nextShop });
          return { ok: true, shop: nextShop };
        });
      }
      const committed = commitNextState((prev) => ({
        ...prev,
        shop: {
          ...prev.shop,
          ...validation.profile,
        },
      }));
      return committed.ok
        ? { ok: true, shop: committed.state.shop }
        : { ok: false, code: committed.code, error: committed.error };
    }

    function createService(formData) {
      const validation = validateServiceDetails(formData, stateRef.current.services);
      if (!validation.valid) {
        return {
          ok: false,
          code: validation.code,
          errors: validation.errors,
          error: Object.values(validation.errors)[0],
        };
      }
      if (isRemoteMode && businessIdRef.current) {
        return createServiceInDb(businessIdRef.current, validation.service).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({ ...stateRef.current, services: [res.service, ...stateRef.current.services] });
          return { ok: true, service: res.service };
        });
      }
      const existingIds = new Set(
        stateRef.current.services
          .filter((item) => typeof item?.id === 'string' && item.id.trim())
          .map((item) => item.id)
      );
      let id = crypto.randomUUID();
      while (existingIds.has(id)) {
        id = crypto.randomUUID();
      }
      const created = { id, ...validation.service };
      return commitNextState((prev) => ({
        ...prev,
        services: [created, ...prev.services],
      }));
    }

    function updateService(serviceId, formData) {
      const target = findUniqueRecordById(stateRef.current.services, serviceId);
      if (!target || !isHistoryRecord(target)) {
        return {
          ok: false,
          code: 'SERVICE_NOT_FOUND',
          error: 'No se encontró un servicio único para editar.',
        };
      }
      if (!isHistoryRecord(formData)) {
        return {
          ok: false,
          code: 'INVALID_SERVICE_DETAILS',
          errors: { submit: 'Los datos del servicio no tienen un formato válido.' },
          error: 'Los datos del servicio no tienen un formato válido.',
        };
      }
      const candidate = {
        name: Object.hasOwn(formData, 'name') ? formData.name : target.name,
        description: Object.hasOwn(formData, 'description') ? formData.description : target.description,
        price: Object.hasOwn(formData, 'price') ? formData.price : target.price,
        durationMinutes: Object.hasOwn(formData, 'durationMinutes') ? formData.durationMinutes : target.durationMinutes,
        isActive: Object.hasOwn(formData, 'isActive') ? formData.isActive : target.isActive,
      };
      const validation = validateServiceDetails(candidate, stateRef.current.services, target.id);
      if (!validation.valid) {
        return {
          ok: false,
          code: validation.code,
          errors: validation.errors,
          error: Object.values(validation.errors)[0],
        };
      }
      if (isRemoteMode && businessIdRef.current) {
        return updateServiceInDb(businessIdRef.current, target.id, validation.service).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            services: stateRef.current.services.map((item) => (item.id === target.id ? res.service : item)),
          });
          return { ok: true, service: res.service };
        });
      }
      return commitNextState((prev) => ({
        ...prev,
        services: prev.services.map((item) =>
          item === target ? { ...target, ...validation.service, id: target.id } : item
        ),
      }));
    }

    function toggleServiceActive(serviceId) {
      const target = findUniqueRecordById(stateRef.current.services, serviceId);
      if (!target || !isHistoryRecord(target)) {
        return {
          ok: false,
          code: 'SERVICE_NOT_FOUND',
          error: 'No se encontró un servicio único para actualizar.',
        };
      }
      const nextIsActive = target.isActive !== true;
      if (nextIsActive) {
        const terms = getAppointmentServiceTerms(target);
        if (!terms || !isHistoricalPrice(terms.price)) {
          return {
            ok: false,
            code: 'INVALID_SERVICE_DETAILS',
            error: 'No se puede activar un servicio con datos inválidos. Edítalo primero.',
          };
        }
      }
      if (isRemoteMode && businessIdRef.current) {
        return toggleServiceActiveInDb(businessIdRef.current, target.id, nextIsActive).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            services: stateRef.current.services.map((item) =>
              item.id === target.id ? { ...item, isActive: nextIsActive } : item
            ),
          });
          return { ok: true };
        });
      }
      return commitNextState((prev) => ({
        ...prev,
        services: prev.services.map((item) =>
          item === target ? { ...target, isActive: nextIsActive } : item
        ),
      }));
    }

    function deleteService(serviceId) {
      const history = historyRef.current;
      if (
        history.unavailable ||
        history.issues.some((issue) => issue.unreadable) ||
        stateRef.current.appointments.some(
          (appointment) =>
            !isHistoryRecord(appointment) ||
            typeof appointment.serviceId !== 'string' ||
            !appointment.serviceId.trim()
        )
      ) {
        return {
          ok: false,
          code: 'CORRUPT_STATE',
          error: 'No se puede eliminar el servicio mientras el historial de citas no pueda verificarse con seguridad.',
        };
      }
      const target = findUniqueRecordById(stateRef.current.services, serviceId);
      if (!target || !isHistoryRecord(target)) {
        return {
          ok: false,
          code: 'SERVICE_NOT_FOUND',
          error: 'No se encontró un servicio único para eliminar.',
        };
      }
      if (
        stateRef.current.appointments.some(
          (appointment) =>
            appointment.serviceId === target.id ||
            (Array.isArray(appointment.serviceIds) && appointment.serviceIds.includes(target.id))
        )
      ) {
        return {
          ok: false,
          code: 'SERVICE_HAS_APPOINTMENTS',
          error: 'Este servicio tiene citas en el historial; desactívalo en lugar de eliminarlo.',
        };
      }
      if (isRemoteMode && businessIdRef.current) {
        return deleteServiceInDb(businessIdRef.current, target.id).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            services: stateRef.current.services.filter((item) => item.id !== target.id),
          });
          return { ok: true };
        });
      }
      return commitNextState((prev) => ({
        ...prev,
        services: prev.services.filter((item) => item !== target),
      }));
    }

    function updateScheduleDay(dayKey, patch) {
      if (integrity.status !== 'healthy') return { ok: false, code: 'CORRUPT_STATE', reason: integrity.reason };
      const current = stateRef.current;
      const targetDay = current.schedule.find((day) => day.key === dayKey);
      if (!targetDay) {
        return { ok: false, reason: 'Día no encontrado.' };
      }

      const candidateDay = { ...targetDay, ...patch };
      const candidateDayError = getDayScheduleValidationError(candidateDay);
      if (candidateDayError) return { ok: false, code: 'INVALID_SCHEDULE', reason: candidateDayError };
      candidateDay.breaks = normalizeDayBreaks(candidateDay);
      const nextScheduleResult = validateWeeklySchedule(current.schedule.map((day) => day.key === dayKey ? candidateDay : day));
      if (!nextScheduleResult.valid) return { ok: false, code: 'INVALID_SCHEDULE', reason: nextScheduleResult.reason };
      const history = historyRef.current;
      const historyError = scheduleHistoryError(history, changedScheduleDays(current.schedule, nextScheduleResult.schedule));
      if (historyError) return { ok: false, code: 'CORRUPT_STATE', reason: historyError };

      const conflicts = findConflictingAppointmentsForDaySchedule({
        daySchedule: candidateDay,
        appointments: history.blockingAppointments,
      });

      if (conflicts.length > 0) {
        const first = conflicts[0];
        return {
          ok: false,
          code: 'APPOINTMENT_CONFLICT',
          reason: `No se puede guardar este cambio porque entra en conflicto con ${conflicts.length} cita(s) confirmada(s) (ej. ${first.clientName || 'Cliente'} el ${first.date} a las ${first.startTime}). Resuélvelas primero con el cliente.`,
          conflicts,
        };
      }

      const committed = commitNextState((prev) => ({
        ...prev,
        schedule: nextScheduleResult.schedule,
      }));
      return committed.ok ? { ok: true } : { ok: false, code: committed.code, reason: committed.error };
    }

    function copyScheduleDayToActive(sourceDayKey) {
      if (integrity.status !== 'healthy') return { ok: false, code: 'CORRUPT_STATE', reason: integrity.reason };
      const current = stateRef.current;
      const currentValidation = validateWeeklySchedule(current.schedule);
      if (!currentValidation.valid) return { ok: false, code: 'INVALID_SCHEDULE', reason: currentValidation.reason };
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

      const changedDays = changedScheduleDays(current.schedule, nextSchedule);
      const history = historyRef.current;
      const historyError = scheduleHistoryError(history, changedDays);
      if (historyError) return { ok: false, code: 'CORRUPT_STATE', reason: historyError };
      const allConflicts = [];
      for (const candidateDay of changedDays) {
        const dayConflicts = findConflictingAppointmentsForDaySchedule({
          daySchedule: candidateDay,
          appointments: history.blockingAppointments,
        });
        if (dayConflicts.length > 0) allConflicts.push(...dayConflicts.map((appointment) => ({ ...appointment, dayKey: candidateDay.key })));
      }

      if (allConflicts.length > 0) return { ok: false, code: 'APPOINTMENT_CONFLICT', reason: `La copia afectaría ${allConflicts.length} cita(s) confirmada(s).`, conflicts: allConflicts };
      const validated = validateWeeklySchedule(nextSchedule);
      if (!validated.valid) return { ok: false, code: 'INVALID_SCHEDULE', reason: validated.reason };

      const committed = commitNextState((prev) => ({
        ...prev,
        schedule: validated.schedule,
      }));
      return committed.ok ? { ok: true } : { ok: false, code: committed.code, reason: committed.error };
    }

    function replaceSchedule(candidateSchedule) {
      const validated = validateWeeklySchedule(candidateSchedule);
      if (!validated.valid) return { ok: false, code: 'INVALID_SCHEDULE', reason: validated.reason };
      const current = stateRef.current;
      const history = historyRef.current;
      const changedDays = changedScheduleDays(integrityRef.current.scheduleValid ? current.schedule : null, validated.schedule);
      const historyError = scheduleHistoryError(history, changedDays);
      if (historyError) return { ok: false, code: 'CORRUPT_STATE', reason: historyError };
      const conflicts = [];
      for (const daySchedule of changedDays) {
        conflicts.push(...findConflictingAppointmentsForDaySchedule({ daySchedule, appointments: history.blockingAppointments })
          .map((appointment) => ({ ...appointment, dayKey: getDayKeyFromISO(appointment.date) })));
      }
      if (conflicts.length > 0) return { ok: false, code: 'APPOINTMENT_CONFLICT', reason: `El horario reparado afectaría ${conflicts.length} cita(s) confirmada(s).`, conflicts };
      if (isRemoteMode && businessIdRef.current) {
        return replaceScheduleInDb(businessIdRef.current, defaultStaffIdRef.current, validated.schedule).then((res) => {
          if (!res.ok) return { ok: false, code: res.code, reason: res.error };
          applyRemoteState({ ...stateRef.current, schedule: validated.schedule });
          return { ok: true, schedule: validated.schedule };
        });
      }
      let persistedPayload;
      try {
        persistedPayload = JSON.parse(storageSnapshotRef.current) ?? {};
      } catch {
        return { ok: false, code: 'CORRUPT_STATE', reason: 'El estado persistido no se puede recuperar de forma segura.' };
      }
      if (!persistedPayload || typeof persistedPayload !== 'object' || Array.isArray(persistedPayload)) {
        return { ok: false, code: 'CORRUPT_STATE', reason: 'El estado persistido no se puede recuperar de forma segura.' };
      }
      const committed = commitNextState((prev) => ({ ...prev, schedule: validated.schedule }), { repair: true, persistedPayload: { ...persistedPayload, schedule: validated.schedule } });
      return committed.ok ? { ok: true, schedule: validated.schedule } : { ok: false, code: committed.code, reason: committed.error };
    }

    function updateBookingRules(patch) {
      if (Object.keys(DEFAULT_BOOKING_MANAGEMENT_POLICY).some((key) =>
        Object.hasOwn(patch ?? {}, key) && !isValidManagementLead(patch[key]))) {
        return { ok: false, code: 'INVALID_MANAGEMENT_POLICY', error: 'Indica una anticipación entera y no negativa en minutos.' };
      }
      if (Object.hasOwn(patch ?? {}, 'bufferMinutes') && !isValidBufferMinutes(patch.bufferMinutes)) {
        return { ok: false, code: 'INVALID_BUFFER_MINUTES', error: 'Indica un margen de limpieza entero entre 0 y 60 minutos.' };
      }
      if (isRemoteMode && businessIdRef.current) {
        const nextRules = sanitizeRules({ ...stateRef.current.rules, ...patch });
        return updateBusinessInDb(businessIdRef.current, nextRules).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({ ...stateRef.current, rules: nextRules });
          return { ok: true };
        });
      }
      return commitNextState((prev) => ({
        ...prev,
        rules: sanitizeRules({ ...prev.rules, ...patch }),
      }));
    }

    function toggleEmergencyPause() {
      if (isRemoteMode && businessIdRef.current) {
        const nextPaused = !stateRef.current.rules.isEmergencyPaused;
        return updateBusinessInDb(businessIdRef.current, { isEmergencyPaused: nextPaused }).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            rules: { ...stateRef.current.rules, isEmergencyPaused: nextPaused },
          });
          return { ok: true };
        });
      }
      return commitNextState((prev) => ({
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
      const history = historyRef.current;
      const historyError = historyAvailabilityError(history, (date) => date >= validation.block.startDate && date <= validation.block.endDate);
      if (historyError) return { ok: false, code: 'CORRUPT_STATE', reason: historyError };

      const conflicts = findConflictingAppointmentsForBlock({
        block: validation.block,
        appointments: history.blockingAppointments,
      });

      if (conflicts.length > 0) {
        const first = conflicts[0];
        return {
          ok: false,
          reason: `Este bloqueo coincide con ${conflicts.length} cita(s) confirmada(s) (ej. ${first.clientName || 'Cliente'} el ${first.date} a las ${first.startTime}). Reprograma o cancela esas citas primero.`,
          conflicts,
        };
      }

      if (isRemoteMode && businessIdRef.current) {
        return addScheduleBlockInDb(
          businessIdRef.current,
          defaultStaffIdRef.current,
          validation.block,
          current.shop?.timeZone,
        ).then((res) => {
          if (!res.ok) return { ok: false, code: res.code, reason: res.error };
          applyRemoteState({ ...stateRef.current, blockedDates: [res.block, ...stateRef.current.blockedDates] });
          return { ok: true, block: res.block };
        });
      }

      const blockWithId = {
        ...validation.block,
        id: crypto.randomUUID(),
      };

      const committed = commitNextState((prev) => ({
        ...prev,
        blockedDates: [blockWithId, ...prev.blockedDates],
      }));

      return committed.ok ? { ok: true, block: blockWithId } : { ok: false, code: committed.code, reason: committed.error };
    }

    function removeBlockedDate(blockId) {
      if (isRemoteMode && businessIdRef.current) {
        return removeScheduleBlockInDb(businessIdRef.current, blockId).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            blockedDates: stateRef.current.blockedDates.filter((item) => item.id !== blockId),
          });
          return { ok: true };
        });
      }
      return commitNextState((prev) => ({
        ...prev,
        blockedDates: prev.blockedDates.filter((item) => item.id !== blockId),
      }));
    }

    function createClient(formData) {
      if (!isHistoryRecord(formData)) {
        const errors = { submit: 'Los datos del cliente no tienen un formato válido.' };
        return { ok: false, code: 'INVALID_CLIENT_DETAILS', errors, error: errors.submit };
      }
      const { client, valid, errors: identityErrors } = validateClientDetails(formData);
      const { history, valid: historyValid, errors: historyErrors } = validateClientHistory({
        visitsCount: Object.hasOwn(formData, 'visitsCount') ? formData.visitsCount : 0,
        lastVisit: Object.hasOwn(formData, 'lastVisit') ? formData.lastVisit : '',
        notes: Object.hasOwn(formData, 'notes') ? formData.notes : '',
      }, getTodayISO());
      const errors = { ...identityErrors, ...historyErrors };
      if (!valid || !historyValid) {
        return { ok: false, code: 'INVALID_CLIENT_DETAILS', errors, error: Object.values(errors)[0] };
      }
      if (isRemoteMode && businessIdRef.current) {
        return createClientInDb(businessIdRef.current, { ...client, ...history }).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({ ...stateRef.current, clients: [res.client, ...stateRef.current.clients] });
          return { ok: true, client: res.client };
        });
      }
      const created = newClientRecord(client, history);
      return commitNextState((prev) => ({
        ...prev,
        clients: [created, ...prev.clients],
      }));
    }

    function updateClient(clientId, formData) {
      const target = findUniqueRecordById(stateRef.current.clients, clientId);
      if (!target) return { ok: false, code: 'CLIENT_NOT_FOUND', error: 'No se encontró una ficha de cliente única.' };
      if (!isHistoryRecord(formData)) {
        const errors = { submit: 'Los datos del cliente no tienen un formato válido.' };
        return { ok: false, code: 'INVALID_CLIENT_DETAILS', errors, error: errors.submit };
      }
      const { client, valid, errors: identityErrors } = validateClientDetails({
        name: Object.hasOwn(formData, 'name') ? formData.name : target.name,
        phone: Object.hasOwn(formData, 'phone') ? formData.phone : target.phone,
        contactName: Object.hasOwn(formData, 'contactName') ? formData.contactName : target.contactName,
      });
      const touchesVisitHistory = Object.hasOwn(formData, 'visitsCount') || Object.hasOwn(formData, 'lastVisit');
      const touchesNotes = Object.hasOwn(formData, 'notes');
      const errors = { ...identityErrors };
      let nextVisitsCount = target.visitsCount;
      let nextLastVisit = target.lastVisit;
      let nextNotes = target.notes;

      if (touchesVisitHistory) {
        const historyCheck = validateClientHistory({
          visitsCount: Object.hasOwn(formData, 'visitsCount') ? formData.visitsCount : target.visitsCount ?? 0,
          lastVisit: Object.hasOwn(formData, 'lastVisit') ? formData.lastVisit : target.lastVisit ?? '',
          notes: touchesNotes ? formData.notes : '',
        }, getTodayISO());
        Object.assign(errors, historyCheck.errors);
        nextVisitsCount = historyCheck.history.visitsCount;
        nextLastVisit = historyCheck.history.lastVisit;
        if (touchesNotes) nextNotes = historyCheck.history.notes;
      } else if (touchesNotes) {
        if (formData.notes !== undefined && formData.notes !== null && typeof formData.notes !== 'string') {
          errors.notes = 'Las notas deben ser texto.';
        } else {
          nextNotes = typeof formData.notes === 'string' ? formData.notes.trim() : '';
        }
      }

      if (!valid || Object.keys(errors).length > 0) {
        return { ok: false, code: 'INVALID_CLIENT_DETAILS', errors, error: Object.values(errors)[0] };
      }
      if (isRemoteMode && businessIdRef.current) {
        return updateClientInDb(businessIdRef.current, target.id, {
          ...client,
          visitsCount: nextVisitsCount,
          lastVisit: nextLastVisit,
          notes: nextNotes,
        }).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            clients: stateRef.current.clients.map((item) => (item.id === target.id ? res.client : item)),
          });
          return { ok: true, client: res.client };
        });
      }
      return commitNextState((prev) => ({
        ...prev,
        clients: prev.clients.map((item) =>
          item === target
            ? {
              ...target,
              ...client,
              id: target.id,
              visitsCount: nextVisitsCount,
              lastVisit: nextLastVisit,
              notes: nextNotes,
            }
            : item
        ),
      }));
    }

    function deleteClient(clientId) {
      if (historyRef.current.unknownAvailability) {
        return { ok: false, code: 'CORRUPT_STATE', error: 'No se puede verificar si el historial dañado hace referencia a esta ficha.' };
      }
      if (stateRef.current.appointments.some((appointment) => appointment?.clientId === clientId)) {
        return { ok: false, code: 'CLIENT_HAS_APPOINTMENTS', error: 'La ficha tiene citas vinculadas y debe conservarse para mantener su historial.' };
      }
      if (isRemoteMode && businessIdRef.current) {
        return deleteClientInDb(businessIdRef.current, clientId).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            clients: stateRef.current.clients.filter((item) => item?.id !== clientId),
          });
          return { ok: true };
        });
      }
      return commitNextState((prev) => ({
        ...prev,
        clients: prev.clients.filter((item) => item?.id !== clientId),
      }));
    }

    function createAppointment(payload) {
      const source =
        payload?.channel === BOOKING_CHANNELS.WALK_IN || payload?.isWalkIn === true || payload?.source === 'walk_in'
          ? 'walk_in'
          : payload?.source === 'calendar'
            ? 'calendar'
            : 'panel';
      return saveNewAppointment(payload, source);
    }

    function createPublicAppointment(payload) {
      const result = saveNewAppointment(payload, 'whatsapp_link');
      if (result.ok || result.code?.startsWith('PAYMENT_') ||
          ['DUPLICATE_SUBMISSION', 'SERVICE_UNAVAILABLE', 'SERVICE_TERMS_CHANGED', 'INVALID_CLIENT_DETAILS',
            'MANAGEMENT_TERMS_CHANGED', 'MANAGEMENT_LINK_UNAVAILABLE'].includes(result.code)) return result;
      return { ok: false, code: 'BOOKING_UNAVAILABLE', error: 'No pudimos confirmar tu reserva. Verifica la hora o inténtalo más tarde.' };
    }

    function hasPublicSubmission(key, appointments) {
      return key && (recentGroupSubmissionsRef.current.has(key) || appointments.some((appt) => appt?.submissionKey === key));
    }

    const duplicatePublicSubmission = {
      ok: false, code: 'DUPLICATE_SUBMISSION', error: 'Esta solicitud de reserva ya fue procesada.',
    };

    function preparePublicPayment(payload, items, now, current) {
      const settings = inspectPaymentSettings(current.paymentSettings);
      const accepted = payload.paymentTerms;
      if (payload.bookingSlug && payload.bookingSlug !== current.shop.slug) {
        return { ok: false, code: 'PAYMENT_UNAVAILABLE', error: 'El enlace de esta barbería cambió. Vuelve a abrir su página de reservas.' };
      }
      const quote = getBookingPaymentQuote(settings.ok ? getNewBookingPaymentSettings(settings.settings) : null, {
        date: payload.date,
        startTime: payload.startTime,
        method: accepted?.method ?? BOOKING_PAYMENT_METHODS.IN_PERSON,
        accountId: accepted?.bankAccount?.id,
        items,
        now,
      });
      if (!quote.ok) return quote;
      if (accepted ? paymentTermsKey(accepted) !== paymentTermsKey(quote.terms)
        : quote.terms.policy.mode !== PAYMENT_MODES.IN_PERSON) {
        return { ok: false, code: 'PAYMENT_TERMS_CHANGED', error: 'Las condiciones de pago cambiaron. Revísalas y vuelve a aceptarlas.' };
      }
      return { ...quote, recordPolicy: Boolean(accepted) };
    }

    function commitPublicBooking(current, appointments, bookingGroupId, quote, submissionKey, acceptedManagementPolicy) {
      const { cancelLeadMinutes, rescheduleLeadMinutes } = current.rules;
      const policy = { cancelLeadMinutes, rescheduleLeadMinutes };
      const accepted = acceptedManagementPolicy ?? DEFAULT_BOOKING_MANAGEMENT_POLICY;
      if (accepted.cancelLeadMinutes !== cancelLeadMinutes || accepted.rescheduleLeadMinutes !== rescheduleLeadMinutes) {
        return { ok: false, code: 'MANAGEMENT_TERMS_CHANGED', error: 'Cambiaron las condiciones de gestión. Revísalas antes de confirmar.' };
      }
      const links = managementLinksRef.current;
      let managementToken;
      try {
        managementToken = crypto.randomUUID();
      } catch {
        return { ok: false, code: 'MANAGEMENT_LINK_UNAVAILABLE', error: 'No pudimos generar el enlace de gestión. Inténtalo de nuevo.' };
      }
      const previousPayments = financeRef.current.payments;
      if (!Array.isArray(links) || !isManagementToken(managementToken) ||
          links.some((link) => link?.token === managementToken) ||
          current.appointments.some((item) => item?.id === managementToken || item?.bookingGroupId === managementToken) ||
          (Array.isArray(previousPayments) && previousPayments.some((item) => item?.id === managementToken)) ||
          appointments.some(({ id }) => id === managementToken) || bookingGroupId === managementToken) {
        return { ok: false, code: 'MANAGEMENT_LINK_UNAVAILABLE', error: 'No pudimos generar el enlace de gestión. Inténtalo de nuevo.' };
      }
      const link = { token: managementToken, policy, bookingGroupId,
        appointmentIds: appointments.map(({ id }) => id), createdAt: appointments[0].createdAt };
      const isTransfer = quote.terms.method === BOOKING_PAYMENT_METHODS.TRANSFER;
      const paymentId = isTransfer ? crypto.randomUUID() : null;
      if (isTransfer && (paymentId === managementToken || !Array.isArray(previousPayments) || previousPayments.some((item) => item?.id === paymentId))) {
        return { ok: false, code: 'PAYMENT_UNAVAILABLE', error: 'No pudimos iniciar el pago. No se guardó ningún turno.' };
      }
      const savedAppointments = appointments.map((appointment) => ({
        ...appointment,
        ...(quote.recordPolicy ? { paymentPolicy: quote.terms.policy } : {}),
        ...(paymentId ? { paymentId } : {}),
        ...(submissionKey ? { submissionKey } : {}),
      }));
      const payment = isTransfer ? makeBookingPayment({
        id: paymentId, bookingGroupId, appointments: savedAppointments, quote, createdAt: savedAppointments[0].createdAt,
      }) : null;
      const committed = commitNextState(
        { ...current, appointments: [...savedAppointments, ...current.appointments] },
        {
          newPublicAppointments: savedAppointments,
          storedChanges: { bookingManagementLinks: [...links, link], ...(payment ? { payments: [...previousPayments, payment] } : {}) },
          checkedPaymentIds: payment ? [payment.id] : [],
        },
      );
      if (!committed.ok) return committed;
      if (payment) publicReceiptPaymentsRef.current.add(payment.id);
      if (submissionKey) recentGroupSubmissionsRef.current.add(submissionKey);
      return { ok: true, appointments: savedAppointments, payment, managementToken };
    }

    const unsafePayment = { ok: false, code: 'UNVERIFIED_PAYMENT_HISTORY', error: 'No se puede verificar el historial financiero de esta reserva.' };
    const invalidPaymentTransition = { ok: false, code: 'INVALID_PAYMENT_TRANSITION', error: 'El estado actual del pago no permite esta operación.' };

    function savePaymentTransitions(changes, appointmentChanges = new Map(), clients = stateRef.current.clients) {
      const current = stateRef.current;
      const payments = financeRef.current.payments.map((item) => changes.get(item?.id) ?? item);
      const appointments = current.appointments.map((item) => appointmentChanges.get(item) ?? item);
      return commitNextState({ ...current, appointments, clients }, {
        storedChanges: { payments },
        preserveAppointmentRows: appointmentChanges.size > 0,
        checkedPaymentIds: [...changes.keys()],
      });
    }

    function changeRetainedAppointments(entry, changes, status, at, reason) {
      for (const { appointment } of entry.participants) {
        if (appointment.status !== 'held') continue;
        changes.set(appointment, {
          ...appointment, status,
          ...(status === 'cancelled' ? { cancelledAt: at, cancellationReason: reason } : {}),
        });
      }
    }

    function getPublicPaymentReceipt(paymentId) {
      const entry = financeRef.current.entries.get(paymentId);
      if (!publicReceiptPaymentsRef.current.has(paymentId) || !entry) return null;
      return {
        ...publicPaymentReceipt(entry.payment),
        ...(entry.participants.some(({ appointment }) => appointment.status === 'cancelled') ? { reservationChanged: true } : {}),
        reservationAppointments: entry.participants.map(({ appointment }) => ({
          id: appointment.id, date: appointment.date, startTime: appointment.startTime, status: appointment.status,
        })),
      };
    }

    function submitDemoPaymentProof(paymentId, expectedAttempts = 0) {
      const unavailable = { ok: false, code: 'PAYMENT_UNAVAILABLE', error: 'Este comprobante solo se puede presentar desde el resumen de la reserva en esta sesión.' };
      const entry = financeRef.current.entries.get(paymentId);
      if (!publicReceiptPaymentsRef.current.has(paymentId) || !entry) return unavailable;
      const { payment, participants } = entry;
      const attempts = payment.proofHistory ?? [];
      if (expectedAttempts !== attempts.length) {
        return { ok: false, code: 'PAYMENT_CHANGED', error: 'El estado del comprobante cambió. Revisa el resumen e inténtalo de nuevo.' };
      }
      if (payment.status === PAYMENT_STATUSES.PENDING_VERIFICATION) return { ok: true, payment: publicPaymentReceipt(payment) };
      const now = new Date();
      const deadline = Date.parse(payment.deadlineAt);
      if (payment.deadlineAt !== null && (now.getTime() > deadline || payment.resolution || payment.status === PAYMENT_STATUSES.EXPIRED ||
          (payment.status === PAYMENT_STATUSES.REJECTED && now.getTime() === deadline))) {
        return { ok: false, code: 'PAYMENT_DEADLINE_PASSED', error: 'El plazo de presentación terminó. Contacta directamente al barbero.' };
      }
      if (![PAYMENT_STATUSES.PENDING_PAYMENT, PAYMENT_STATUSES.REJECTED].includes(payment.status)) return unavailable;
      if (participants.some(({ appointment }) => appointment.status === 'cancelled')) {
        return { ok: false, code: 'PAYMENT_RECONCILIATION_REQUIRED', error: 'La reserva cambió. Contacta al barbero para revisar el pago.' };
      }
      if (now.getTime() < Date.parse(attempts.at(-1)?.rejectedAt ?? payment.createdAt)) return unavailable;
      const updated = { ...payment, status: PAYMENT_STATUSES.PENDING_VERIFICATION, proof: { kind: 'demo', submittedAt: now.toISOString() } };
      const committed = savePaymentTransitions(new Map([[payment.id, updated]]));
      return committed.ok ? { ok: true, payment: publicPaymentReceipt(updated) }
        : { ok: false, code: committed.code, error: 'No se pudo guardar el comprobante simulado. Inténtalo de nuevo.' };
    }

    function prepareCollectedPayment(entry, input, method, now) {
      const { payment, participants } = entry;
      if (input?.confirmedManually !== true || input?.amountCents !== payment.totalCents) {
        return { ok: false, code: 'PAYMENT_AMOUNT_MISMATCH', error: 'Confirma que recibiste exactamente el importe total esperado.' };
      }
      if (payment.proof && (input.proofSubmittedAt !== payment.proof.submittedAt || input.proofAttempt !== (payment.proofHistory?.length ?? 0))) {
        return { ok: false, code: 'PAYMENT_PROOF_CHANGED', error: 'El comprobante cambió. Revisa el intento actual antes de verificar.' };
      }
      if (participants.some(({ appointment }) => appointment.status === 'cancelled') && input.confirmCancelledAllocations !== true) {
        return { ok: false, code: 'PAYMENT_RECONCILIATION_REQUIRED', error: 'Verifica manualmente el importe original y la asignación a las citas canceladas antes de continuar.' };
      }
      const receivedAt = effectiveMovementTime(input, now);
      if (!receivedAt) return { ok: false, code: 'PAYMENT_EFFECTIVE_TIME_REQUIRED', error: 'Indica cuándo se recibió el dinero. La fecha efectiva no puede ser futura.' };
      const exceptionReason = typeof input.exceptionReason === 'string' ? input.exceptionReason.trim() : '';
      if (method === BOOKING_PAYMENT_METHODS.TRANSFER && !exceptionReason &&
          participants.some(({ appointment }) => appointment.status !== 'cancelled' && hasAppointmentStarted(appointment, now))) {
        return { ok: false, code: 'LATE_TRANSFER_REQUIRES_REASON', error: 'La transferencia debe verificarse antes del servicio. Describe qué ocurrió para registrar esta excepción.' };
      }
      return {
        ok: true,
        payment: {
          ...payment, status: PAYMENT_STATUSES.VERIFIED,
          verification: { kind: 'demo', method, receivedAt, verifiedAt: now.toISOString(), amountCents: payment.totalCents,
            ...(exceptionReason ? { exceptionReason } : {}) },
        },
      };
    }

    function verifyBookingPayment(paymentId, input) {
      const entry = financeRef.current.entries.get(paymentId);
      if (!entry) return unsafePayment;
      const { payment } = entry;
      if (payment.status === PAYMENT_STATUSES.VERIFIED && effectivePaymentMethod(payment) === BOOKING_PAYMENT_METHODS.TRANSFER &&
          input?.confirmedManually === true && input.amountCents === payment.totalCents &&
          (input.effectiveNow === true || input.effectiveAt === payment.verification.receivedAt)) return { ok: true };
      if (payment.status !== PAYMENT_STATUSES.PENDING_VERIFICATION) return invalidPaymentTransition;
      const verification = prepareCollectedPayment(entry, input, BOOKING_PAYMENT_METHODS.TRANSFER, new Date());
      if (!verification.ok) return verification;
      const changes = new Map();
      changeRetainedAppointments(entry, changes, 'confirmed');
      const committed = savePaymentTransitions(new Map([[payment.id, verification.payment]]), changes);
      return committed.ok ? { ok: true } : committed;
    }

    function switchTransferToCash(paymentId, input) {
      const entry = financeRef.current.entries.get(paymentId);
      if (!entry) return unsafePayment;
      const { payment, participants } = entry;
      if (input?.reconciled !== true) {
        return { ok: false, code: 'TRANSFER_RECONCILIATION_REQUIRED', error: 'Confirma que no hay una transferencia en curso ni dinero recibido sin conciliar.' };
      }
      if (payment.status === PAYMENT_STATUSES.CASH_SELECTED) return { ok: true };
      if (payment.policy?.mode !== PAYMENT_MODES.OPTIONAL_TRANSFER || payment.method !== BOOKING_PAYMENT_METHODS.TRANSFER ||
          ![PAYMENT_STATUSES.PENDING_PAYMENT, PAYMENT_STATUSES.REJECTED].includes(payment.status) ||
          participants.every(({ appointment }) => appointment.status === 'cancelled')) {
        return { ok: false, code: 'PAYMENT_CANNOT_SWITCH', error: 'Primero resuelve cualquier comprobante pendiente. Un pago recibido no puede cambiarse a efectivo.' };
      }
      const updated = {
        ...payment, status: PAYMENT_STATUSES.CASH_SELECTED,
        cashSwitch: { reconciled: true, at: new Date().toISOString() },
      };
      const committed = savePaymentTransitions(new Map([[payment.id, updated]]));
      return committed.ok ? { ok: true } : committed;
    }

    function completionChanges(target, now) {
      if (!hasAppointmentStarted(target, now)) {
        return { ok: false, code: 'APPOINTMENT_NOT_STARTED', error: 'No puedes completar la cita antes de su hora de inicio.' };
      }
      const clients = stateRef.current.clients;
      const linkedClient = findUniqueRecordById(clients, target.clientId);
      if (linkedClient && !hasValidVisitCount(linkedClient)) return { ok: false, code: 'INVALID_CLIENT_HISTORY', error: 'El historial de visitas de la ficha necesita revisión.' };
      return {
        ok: true,
        appointment: { ...target, status: 'completed', ...(target.clientId === null ? { visitCreditPending: true } : {}) },
        clients: linkedClient ? creditClientVisit(clients, linkedClient, target.date) : clients,
      };
    }

    function collectAppointmentPayment(appointmentId, input) {
      const idempotencyKey = typeof input?.idempotencyKey === 'string' && input.idempotencyKey.trim()
        ? `collect:${input.idempotencyKey.trim()}`
        : '';
      if (idempotencyKey && completedIdempotencyKeysRef.current.has(idempotencyKey)) {
        return completedIdempotencyKeysRef.current.get(idempotencyKey);
      }

      const resolved = resolveAppointment(appointmentId);
      if (!resolved.ok) return resolved;
      const { target, entry: historyEntry } = resolved;
      if (historyEntry.messages.length) return invalidHistoryEntry(historyEntry);
      if (!['confirmed', 'completed'].includes(target.status)) return invalidPaymentTransition;
      const method = input?.method;
      if (!Object.values(BOOKING_PAYMENT_METHODS).includes(method)) return invalidPaymentTransition;
      const current = stateRef.current;
      const now = new Date();
      const completion = input?.complete === true && target.status !== 'completed' ? completionChanges(target, now) : null;
      if (completion && !completion.ok) return completion;
      const clients = completion?.clients ?? current.clients;
      const existing = financeRef.current.entries.get(target.paymentId);
      if (target.paymentId && !existing) return unsafePayment;

      if (existing) {
        const { payment } = existing;
        if (payment.status === PAYMENT_STATUSES.VERIFIED) {
          return { ok: false, code: 'PAYMENT_ALREADY_COLLECTED', error: 'Esta reserva ya tiene un cobro registrado. Puedes completar la cita por separado.' };
        }
        if (effectivePaymentMethod(payment) !== method ||
            ![PAYMENT_STATUSES.PENDING_PAYMENT, PAYMENT_STATUSES.PENDING_VERIFICATION, PAYMENT_STATUSES.REJECTED, PAYMENT_STATUSES.CASH_SELECTED].includes(payment.status) ||
            payment.policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER) return invalidPaymentTransition;
        const verification = prepareCollectedPayment(existing, input, method, now);
        if (!verification.ok) return verification;
        const changes = completion ? new Map([[target, completion.appointment]]) : new Map();
        const committed = savePaymentTransitions(new Map([[payment.id, verification.payment]]), changes, clients);
        if (!committed.ok) return committed;
        const okResult = { ok: true };
        if (idempotencyKey) completedIdempotencyKeysRef.current.set(idempotencyKey, okResult);
        return okResult;
      }

      const groupId = isGroupAppointment(target) ? target.bookingGroupId : null;
      const appointments = groupId ? current.appointments.filter((item) => item?.bookingGroupId === groupId)
        .sort((a, b) => a.bookingGroupIndex - b.bookingGroupIndex) : [target];
      const pricing = bookingPaymentAmounts(appointments);
      const payments = financeRef.current.payments;
      if (!pricing || !Array.isArray(payments) || appointments.some((item) => item.paymentId || historyRef.current.entries.get(item)?.messages.length !== 0) ||
          (groupId && (appointments.length !== target.bookingGroupSize || appointments.some((item, index) => item.bookingGroupIndex !== index + 1)))) return unsafePayment;
      const policy = target.paymentPolicy ?? null;
      if (policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER) return invalidPaymentTransition;
      const settings = method === BOOKING_PAYMENT_METHODS.TRANSFER ? inspectPaymentSettings(current.paymentSettings) : null;
      const account = settings?.settings?.bankAccounts.find((item) => item.id === input.accountId && item.isActive);
      if (method === BOOKING_PAYMENT_METHODS.TRANSFER && !account) {
        return { ok: false, code: 'PAYMENT_ACCOUNT_UNAVAILABLE', error: 'Selecciona la cuenta activa donde se recibió el importe.' };
      }
      if (account && paymentTermsKey({ bankAccount: input.accountSnapshot }) !== paymentTermsKey({ bankAccount: snapshotAccount(account) })) {
        return { ok: false, code: 'PAYMENT_ACCOUNT_CHANGED', error: 'La cuenta cambió. Vuelve a seleccionar el destino y comprueba dónde se recibió el dinero.' };
      }
      const id = crypto.randomUUID();
      if (payments.some((payment) => payment?.id === id)) return unsafePayment;
      const quote = {
        amounts: pricing.amounts,
        terms: { method, policy, bankAccount: account ? snapshotAccount(account) : null, totalCents: pricing.totalCents, deadlineAt: null, deadlineKind: null },
      };
      const payment = makeBookingPayment({ id, appointments, bookingGroupId: groupId, quote, createdAt: now.toISOString() });
      const verification = prepareCollectedPayment({ payment, participants: appointments.map((appointment) => ({ appointment })) }, input, method, now);
      if (!verification.ok) return verification;
      const matched = new Set(appointments);
      const nextAppointments = current.appointments.map((item) => matched.has(item)
        ? { ...(item === target && completion ? completion.appointment : item), paymentId: id } : item);
      if (isRemoteMode && businessIdRef.current) {
        return (async () => {
          const remotePaymentRes = await recordPaymentInDb(
            businessIdRef.current,
            {
              ...verification.payment,
              idempotencyKey: input?.idempotencyKey,
            },
            appointments.map((item) => item.id),
          );
          if (!remotePaymentRes.ok) return remotePaymentRes;

          if (completion) {
            const statusRes = await updateAppointmentStatusInDb(businessIdRef.current, target.id, 'completed');
            if (!statusRes.ok) return statusRes;
          }

          const updatedAppts = stateRef.current.appointments.map((item) =>
            matched.has(item)
              ? { ...(item === target && completion ? completion.appointment : item), paymentId: remotePaymentRes.payment.id }
              : item
          );
          applyRemoteState(
            { ...stateRef.current, clients, appointments: updatedAppts },
            [remotePaymentRes.payment, ...(financeRef.current.payments || [])],
          );
          const okResult = { ok: true };
          if (idempotencyKey) completedIdempotencyKeysRef.current.set(idempotencyKey, okResult);
          return okResult;
        })();
      }
      const committed = commitNextState({ ...current, clients, appointments: nextAppointments }, {
        storedChanges: { payments: [...payments, verification.payment] }, preserveAppointmentRows: true, checkedPaymentIds: [id],
      });
      if (!committed.ok) return committed;
      const okResult = { ok: true };
      if (idempotencyKey) completedIdempotencyKeysRef.current.set(idempotencyKey, okResult);
      return okResult;
    }

    function updateStaffCommission(staffId, commissionRate) {
      const rate = Number(commissionRate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        return { ok: false, code: 'INVALID_COMMISSION', error: 'La comisión debe estar entre 0% y 100%.' };
      }
      const normalizedRate = Math.round(rate * 100) / 100;

      if (isRemoteMode && businessIdRef.current) {
        return updateStaffCommissionInDb(businessIdRef.current, staffId, normalizedRate).then((res) => {
          if (!res.ok) return res;
          setStaff((prev) => prev.map((member) => (member.id === staffId ? res.staff : member)));
          return { ok: true, staff: res.staff };
        });
      }

      setStaff((prev) => prev.map((member) => (
        member.id === staffId ? { ...member, commissionRate: normalizedRate } : member
      )));
      return { ok: true };
    }

    async function createStaffMember(payload, serviceIds = []) {
      const displayName = String(payload?.displayName || '').trim();
      if (!displayName) {
        return { ok: false, code: 'INVALID_STAFF_NAME', error: 'Ingresa el nombre del barbero.' };
      }

      if (isRemoteMode && businessIdRef.current) {
        const res = await createStaffInDb(businessIdRef.current, { ...payload, displayName });
        if (!res.ok) return res;
        let assignedRows = [];
        if (Array.isArray(serviceIds) && serviceIds.length > 0) {
          const srvRes = await replaceStaffServicesInDb(res.staff.id, serviceIds);
          if (!srvRes.ok) return srvRes;
          assignedRows = srvRes.serviceIds.map((serviceId) => ({
            staff_id: res.staff.id,
            service_id: serviceId,
          }));
        }
        setStaff((prev) => [...prev.filter((m) => m.id !== '__default__'), res.staff]);
        if (assignedRows.length > 0) {
          setStaffServices((prev) => [...prev, ...assignedRows]);
        }
        return { ok: true, staff: res.staff };
      }

      const localStaff = {
        id: crypto.randomUUID(),
        displayName,
        commissionRate: Number.isFinite(Number(payload?.commissionRate)) ? Number(payload.commissionRate) : 50,
        isActive: payload?.isActive !== false,
        avatarUrl: payload?.avatarUrl || null,
      };
      setStaff((prev) => [...prev, localStaff]);
      if (Array.isArray(serviceIds) && serviceIds.length > 0) {
        setStaffServices((prev) => [
          ...prev,
          ...serviceIds.map((serviceId) => ({ staff_id: localStaff.id, service_id: serviceId })),
        ]);
      }
      return { ok: true, staff: localStaff };
    }

    async function updateStaffMember(staffId, patch, serviceIds = null) {
      if (patch?.displayName !== undefined && !String(patch.displayName).trim()) {
        return { ok: false, code: 'INVALID_STAFF_NAME', error: 'Ingresa el nombre del barbero.' };
      }

      if (isRemoteMode && businessIdRef.current) {
        const res = await updateStaffInDb(businessIdRef.current, staffId, patch);
        if (!res.ok) return res;
        if (Array.isArray(serviceIds)) {
          const srvRes = await replaceStaffServicesInDb(staffId, serviceIds);
          if (!srvRes.ok) return srvRes;
          setStaffServices((prev) => [
            ...prev.filter((row) => row.staff_id !== staffId),
            ...srvRes.serviceIds.map((serviceId) => ({ staff_id: staffId, service_id: serviceId })),
          ]);
        }
        setStaff((prev) => prev.map((member) => (member.id === staffId ? res.staff : member)));
        return { ok: true, staff: res.staff };
      }

      setStaff((prev) => prev.map((member) => (member.id === staffId ? { ...member, ...patch } : member)));
      if (Array.isArray(serviceIds)) {
        setStaffServices((prev) => [
          ...prev.filter((row) => row.staff_id !== staffId),
          ...serviceIds.map((serviceId) => ({ staff_id: staffId, service_id: serviceId })),
        ]);
      }
      return { ok: true };
    }

    async function toggleStaffActive(staffId, isActive) {
      return updateStaffMember(staffId, { isActive });
    }

    async function uploadStaffAvatar(staffId, fileOrBlob) {
      if (!isRemoteMode || !businessIdRef.current) {
        return { ok: false, code: 'STORAGE_UNAVAILABLE' };
      }
      return uploadStaffAvatarInDb(businessIdRef.current, staffId, fileOrBlob);
    }

    function recordFlexiblePayment(appointmentId, input) {
      const idempotencyKey = typeof input?.idempotencyKey === 'string' && input.idempotencyKey.trim()
        ? `flex-collect:${input.idempotencyKey.trim()}`
        : '';
      if (idempotencyKey && completedIdempotencyKeysRef.current.has(idempotencyKey)) {
        return completedIdempotencyKeysRef.current.get(idempotencyKey);
      }

      const resolved = resolveAppointment(appointmentId);
      if (!resolved.ok) return resolved;
      const { target, entry: historyEntry } = resolved;
      if (historyEntry.messages.length) return invalidHistoryEntry(historyEntry);
      if (!['confirmed', 'completed'].includes(target.status)) return invalidPaymentTransition;

      const paymentType = Object.values(PAYMENT_TYPES).includes(input?.paymentType)
        ? input.paymentType
        : PAYMENT_TYPES.FULL;
      const method = input?.method;
      if (!['in-person', 'bank-transfer', 'card'].includes(method)) {
        return { ok: false, code: 'INVALID_PAYMENT_METHOD', error: 'Selecciona un método de pago válido.' };
      }

      const amountCents = Number(input?.amountCents);
      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        return { ok: false, code: 'INVALID_AMOUNT', error: 'Ingresa un monto válido mayor que cero.' };
      }
      const tipCents = paymentType === PAYMENT_TYPES.REFUND
        ? 0
        : Math.max(0, Math.round(Number(input?.tipCents ?? 0)));

      const currentPayments = financeRef.current.payments ?? [];
      const balance = calculateAppointmentBalance(target, currentPayments);

      if (paymentType === PAYMENT_TYPES.REFUND) {
        const netPaid = Math.max(0, balance.paidCents - balance.refundedCents);
        if (amountCents > netPaid) {
          return { ok: false, code: 'REFUND_EXCEEDS_PAID', error: 'La devolución no puede superar el monto abonado.' };
        }
      } else if (balance.remainingCents > 0 && amountCents > balance.remainingCents) {
        return { ok: false, code: 'AMOUNT_EXCEEDS_REMAINING', error: 'El monto supera el saldo pendiente de la cita.' };
      }

      const current = stateRef.current;
      const now = new Date();
      const completion = input?.complete === true && target.status !== 'completed' ? completionChanges(target, now) : null;
      if (completion && !completion.ok) return completion;
      const clients = completion?.clients ?? current.clients;

      const settings = method === BOOKING_PAYMENT_METHODS.TRANSFER ? inspectPaymentSettings(current.paymentSettings) : null;
      const account = settings?.settings?.bankAccounts.find((item) => item.id === input.accountId && item.isActive);
      if (method === BOOKING_PAYMENT_METHODS.TRANSFER && !account) {
        return { ok: false, code: 'PAYMENT_ACCOUNT_UNAVAILABLE', error: 'Selecciona la cuenta activa donde se recibió el importe.' };
      }

      const paymentPayload = {
        id: crypto.randomUUID(),
        appointmentId: target.id,
        bookingGroupId: target.bookingGroupId ?? null,
        bankAccountId: account?.id ?? null,
        bankAccount: account ? snapshotAccount(account) : null,
        policy: target.paymentPolicy ?? null,
        method,
        paymentType,
        tipCents,
        currency: 'DOP',
        totalCents: amountCents,
        allocations: [{ appointmentId: target.id, amountCents }],
        status: PAYMENT_STATUSES.VERIFIED,
        verification: {
          method,
          receivedAt: input?.receivedAt || now.toISOString(),
        },
        createdAt: now.toISOString(),
      };

      if (isRemoteMode && businessIdRef.current) {
        return (async () => {
          const remotePaymentRes = await recordPaymentInDb(
            businessIdRef.current,
            {
              ...paymentPayload,
              idempotencyKey: input?.idempotencyKey,
            },
            [target.id],
          );
          if (!remotePaymentRes.ok) return remotePaymentRes;

          if (completion) {
            const statusRes = await updateAppointmentStatusInDb(businessIdRef.current, target.id, 'completed');
            if (!statusRes.ok) return statusRes;
          }

          const updatedAppts = stateRef.current.appointments.map((item) =>
            item.id === target.id
              ? { ...(completion ? completion.appointment : item), paymentId: remotePaymentRes.payment.id }
              : item
          );
          applyRemoteState(
            { ...stateRef.current, clients, appointments: updatedAppts },
            [remotePaymentRes.payment, ...(financeRef.current.payments || [])],
          );
          const okResult = { ok: true, payment: remotePaymentRes.payment };
          if (idempotencyKey) completedIdempotencyKeysRef.current.set(idempotencyKey, okResult);
          return okResult;
        })();
      }

      const updatedAppts = current.appointments.map((item) =>
        item.id === target.id
          ? { ...(completion ? completion.appointment : item), paymentId: paymentPayload.id }
          : item
      );
      applyRemoteState(
        { ...current, clients, appointments: updatedAppts },
        [paymentPayload, ...currentPayments],
      );
      const okResult = { ok: true, payment: paymentPayload };
      if (idempotencyKey) completedIdempotencyKeysRef.current.set(idempotencyKey, okResult);
      return okResult;
    }

    function rejectBookingProof(paymentId, input) {
      const { payment } = financeRef.current.entries.get(paymentId) ?? {};
      if (!payment) return unsafePayment;
      if (payment.status !== PAYMENT_STATUSES.PENDING_VERIFICATION) return invalidPaymentTransition;
      if (input?.proofSubmittedAt !== payment.proof.submittedAt || input?.proofAttempt !== (payment.proofHistory?.length ?? 0)) {
        return { ok: false, code: 'PAYMENT_PROOF_CHANGED', error: 'El comprobante cambió. Revisa el intento actual antes de rechazar.' };
      }
      const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
      if (!reason) return { ok: false, code: 'PAYMENT_REASON_REQUIRED', error: 'Escribe el motivo del rechazo.' };
      const now = new Date();
      if (now.getTime() < Date.parse(payment.proof.submittedAt)) return invalidPaymentTransition;
      const updated = {
        ...payment, status: PAYMENT_STATUSES.REJECTED, proof: null,
        proofHistory: [...(payment.proofHistory ?? []), { ...payment.proof, rejectedAt: now.toISOString(), reason }],
      };
      const committed = savePaymentTransitions(new Map([[payment.id, updated]]));
      return committed.ok ? { ok: true } : committed;
    }

    function decideRejectedPayment(paymentId, input) {
      const entry = financeRef.current.entries.get(paymentId);
      if (!entry) return unsafePayment;
      const { payment } = entry;
      const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
      if (!reason || !['keep', 'cancel'].includes(input?.action) || input?.confirmed !== true) {
        return { ok: false, code: 'PAYMENT_DECISION_REQUIRED', error: 'Elige una decisión, escribe el motivo y confírmala.' };
      }
      if (payment.resolution?.action === input.action && payment.resolution.reason === reason) return { ok: true };
      const now = new Date();
      if (!needsRejectedPaymentDecision(payment, now) || now.getTime() < Date.parse(payment.proofHistory.at(-1).rejectedAt)) return invalidPaymentTransition;
      const at = now.toISOString();
      const updated = { ...payment, resolution: { action: input.action, reason, decidedAt: at } };
      const changes = new Map();
      changeRetainedAppointments(entry, changes, input.action === 'keep' ? 'confirmed' : 'cancelled', at, 'payment-rejected');
      const committed = savePaymentTransitions(new Map([[payment.id, updated]]), changes);
      return committed.ok ? { ok: true } : committed;
    }

    function reconcilePaymentDeadlines() {
      const now = new Date();
      let nextDeadline = Infinity;
      const payments = new Map();
      const appointments = new Map();
      for (const entry of financeRef.current.entries.values()) {
        const { payment } = entry;
        if (!canExpirePayment(payment)) continue;
        const deadline = Date.parse(payment.deadlineAt);
        if (deadline > now.getTime()) {
          nextDeadline = Math.min(nextDeadline, deadline);
          continue;
        }
        const at = now.toISOString();
        payments.set(payment.id, { ...payment, status: PAYMENT_STATUSES.EXPIRED, expiredAt: at });
        changeRetainedAppointments(entry, appointments, 'cancelled', at, 'payment-expired');
      }
      if (!payments.size) return { ok: true, nextDeadline };
      const committed = savePaymentTransitions(payments, appointments);
      return { ...committed, nextDeadline, retry: !committed.ok };
    }

    function saveRefund(refunds) {
      const committed = commitNextState(stateRef.current, { storedChanges: { refunds }, checkRefunds: true });
      return committed.ok ? { ok: true } : committed;
    }

    function recordBookingRefund(paymentId, appointmentId, input) {
      const { entries, refunds, refundsVerifiable, refundEntries } = financeRef.current;
      const entry = entries.get(paymentId);
      if (!entry || !refundsVerifiable) return unsafePayment;
      const participant = entry.participants.find(({ appointment }) => appointment.id === appointmentId);
      if (entry.payment.status !== PAYMENT_STATUSES.VERIFIED || participant?.appointment.status !== 'cancelled') {
        return { ok: false, code: 'REFUND_NOT_ELIGIBLE', error: 'La cita debe estar cancelada y tener un pago verificado atribuible.' };
      }
      const { requestId, status, amountCents } = input ?? {};
      const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
      if (typeof requestId !== 'string' || !requestId || requestId !== requestId.trim() || !reason ||
          !Object.values(REFUND_STATUSES).includes(status) || !Number.isSafeInteger(amountCents) ||
          (status === REFUND_STATUSES.WAIVED ? amountCents !== 0 : amountCents <= 0)) {
        return { ok: false, code: 'INVALID_REFUND', error: 'Indica una decisión, un motivo y un importe válido en centavos.' };
      }
      if (status === REFUND_STATUSES.RECORDED && input.confirmedManually !== true) {
        return { ok: false, code: 'REFUND_CONFIRMATION_REQUIRED', error: 'Confirma explícitamente que ya realizaste la devolución manual.' };
      }
      const prior = refundEntries.get(requestId);
      if (prior) {
        return prior.appointmentId === appointmentId && prior.paymentId === paymentId && prior.requestedStatus === status &&
          prior.amountCents === amountCents && prior.reason === reason &&
          (status !== REFUND_STATUSES.RECORDED || input.effectiveNow === true || input.effectiveAt === prior.refundedAt)
          ? { ok: true }
          : { ok: false, code: 'DUPLICATE_REFUND_ID', error: 'Esta solicitud ya se utilizó para otra devolución.' };
      }
      const previous = refunds.filter((item) => item.appointmentId === appointmentId);
      const remaining = participant.amountCents - previous.reduce((sum, refund) => sum + refund.amountCents, 0);
      if (previous.some((refund) => refund.status !== REFUND_STATUSES.RECORDED)) {
        return { ok: false, code: 'REFUND_ALREADY_RESOLVED', error: 'Resuelve primero la devolución pendiente o revisa la decisión ya registrada.' };
      }
      if (amountCents > remaining || (status === REFUND_STATUSES.WAIVED && remaining === 0)) {
        return { ok: false, code: 'REFUND_EXCEEDS_BALANCE', error: 'El importe supera el saldo atribuible a esta cita.' };
      }
      const now = new Date();
      if (now.getTime() < Date.parse(entry.payment.verification.verifiedAt)) return invalidPaymentTransition;
      const at = now.toISOString();
      const refundedAt = status === REFUND_STATUSES.RECORDED ? effectiveMovementTime(input, now) : null;
      if (status === REFUND_STATUSES.RECORDED &&
          (!refundedAt || Date.parse(refundedAt) < Date.parse(entry.payment.verification.receivedAt))) {
        return { ok: false, code: 'REFUND_EFFECTIVE_TIME_REQUIRED', error: 'Registra cuándo se realizó la devolución. Debe quedar entre el cobro y el momento actual.' };
      }
      const refund = {
        id: requestId, appointmentId, paymentId, kind: 'demo', status, requestedStatus: status, amountCents, reason, createdAt: at,
        ...(status === REFUND_STATUSES.RECORDED ? { recordedAt: at, refundedAt } : {}),
      };
      return saveRefund([...refunds, refund]);
    }

    function completeBookingRefund(refundId, input) {
      const { refundsVerifiable, refundEntries, refunds, entries } = financeRef.current;
      const refund = refundEntries.get(refundId);
      if (!refundsVerifiable || !refund) return unsafePayment;
      if (input?.confirmedManually !== true) {
        return { ok: false, code: 'REFUND_CONFIRMATION_REQUIRED', error: 'Confirma explícitamente que ya realizaste la devolución manual.' };
      }
      if (refund.status === REFUND_STATUSES.RECORDED) {
        return input.effectiveNow === true || input.effectiveAt === refund.refundedAt
          ? { ok: true }
          : invalidPaymentTransition;
      }
      const now = new Date();
      if (refund.status !== REFUND_STATUSES.PENDING || now.getTime() < Date.parse(refund.createdAt)) return invalidPaymentTransition;
      const refundedAt = effectiveMovementTime(input, now);
      if (!refundedAt || Date.parse(refundedAt) < Date.parse(entries.get(refund.paymentId)?.payment.verification.receivedAt)) {
        return { ok: false, code: 'REFUND_EFFECTIVE_TIME_REQUIRED', error: 'Registra cuándo se realizó la devolución. Debe quedar entre el cobro y el momento actual.' };
      }
      return saveRefund(refunds.map((item) => item === refund
        ? { ...refund, status: REFUND_STATUSES.RECORDED, recordedAt: now.toISOString(), refundedAt }
        : item));
    }

    function createPublicBookingGroup(payload) {
      const current = stateRef.current;
      const currentIntegrity = integrityRef.current;
      if (currentIntegrity.status !== 'healthy') {
        return {
          ok: false,
          code: 'BOOKING_UNAVAILABLE',
          error: 'Las reservas no están disponibles temporalmente. Escríbenos por WhatsApp para consultar.',
        };
      }

      const submissionKey = typeof payload?.submissionId === 'string' && payload.submissionId.trim()
        ? payload.submissionId.trim()
        : '';
      if (hasPublicSubmission(submissionKey, current.appointments)) return duplicatePublicSubmission;

      const inputCheck = validatePublicGroupBookingInput(payload);
      if (!inputCheck.valid) {
        return {
          ok: false,
          code: inputCheck.code,
          errors: inputCheck.errors,
          memberErrors: inputCheck.memberErrors,
          error: inputCheck.error,
        };
      }

      const resolvedMembers = [];
      for (let i = 0; i < inputCheck.members.length; i += 1) {
        const member = inputCheck.members[i];
        const service = findUniqueRecordById(current.services, member.acceptedTerms.serviceId);
        const terms = service?.isActive === true ? getAppointmentServiceTerms(service) : null;
        if (!terms || !isHistoricalPrice(terms.price)) {
          return {
            ok: false,
            code: 'SERVICE_UNAVAILABLE',
            memberIndex: i,
            error: SERVICE_UNAVAILABLE_MESSAGE,
          };
        }
        if (!matchesAppointmentServiceTerms(member.acceptedTerms, terms)) {
          return {
            ok: false,
            code: 'SERVICE_TERMS_CHANGED',
            memberIndex: i,
            serviceTerms: terms,
            error: SERVICE_TERMS_CHANGED_MESSAGE,
          };
        }
        resolvedMembers.push({
          clientName: member.clientName,
          terms,
        });
      }

      const nowInstant = new Date();
      const groupValidation = validateGroupAppointmentSlots({
        dateISO: payload?.date,
        startTime: payload?.startTime,
        durations: resolvedMembers.map((member) => member.terms.durationMinutes),
        schedule: current.schedule,
        rules: current.rules,
        blockedDates: current.blockedDates,
        appointmentHistory: historyRef.current,
        now: nowInstant,
      });

      if (!groupValidation.valid || groupValidation.items.length !== resolvedMembers.length) {
        return {
          ok: false,
          code: groupValidation.code ?? 'SLOT_UNAVAILABLE',
          error: 'El horario seleccionado ya no está disponible para todo el grupo.',
        };
      }
      if ((payload.memberStartTimes || (payload.paymentTerms && resolvedMembers.length > 1)) && (
        !Array.isArray(payload.memberStartTimes) ||
        payload.memberStartTimes.length !== groupValidation.items.length ||
        groupValidation.items.some((item, index) => item.startTime !== payload.memberStartTimes[index])
      )) {
        return { ok: false, code: 'SLOT_TERMS_CHANGED', error: 'Cambió la secuencia de horarios. Revisa y vuelve a seleccionar el inicio.' };
      }
      const quote = preparePublicPayment(payload, resolvedMembers.map((member) => member.terms), nowInstant, current);
      if (!quote.ok) return quote;

      const isGroup = resolvedMembers.length >= 2;
      const bookingGroupId = isGroup ? crypto.randomUUID() : null;
      const appointmentIds = resolvedMembers.map(() => crypto.randomUUID());
      const newIds = new Set(appointmentIds);
      if (bookingGroupId) newIds.add(bookingGroupId);
      if (
        newIds.size !== appointmentIds.length + Number(isGroup) ||
        [...newIds].some((id) => historyRef.current.ids.has(id)) ||
        current.appointments.some((appt) => newIds.has(appt?.bookingGroupId))
      ) {
        return {
          ok: false,
          code: 'BOOKING_UNAVAILABLE',
          error: 'No pudimos asignar los identificadores de la reserva. Inténtalo de nuevo.',
        };
      }

      const configuredBuffer = resolveConfiguredBufferMinutes(current.rules);
      const createdAt = nowInstant.toISOString();
      const createdAppointments = resolvedMembers.map((member, index) => {
        const slotItem = groupValidation.items[index];
        return {
          ...member.terms,
          bufferMinutes: configuredBuffer,
          date: payload.date,
          startTime: slotItem.startTime,
          clientId: null,
          clientName: member.clientName,
          clientPhone: inputCheck.clientPhone,
          contactName: inputCheck.contactName,
          notes: inputCheck.notes,
          source: 'whatsapp_link',
          id: appointmentIds[index],
          status: 'confirmed',
          createdAt,
          ...(isGroup
            ? {
              bookingGroupId,
              bookingGroupIndex: index + 1,
              bookingGroupSize: resolvedMembers.length,
              bookingGroupBufferMode: FAMILY_BUFFER_MODES.AFTER_GROUP,
              bookingGroupOriginalSlot: { date: payload.date, startTime: slotItem.startTime },
            }
            : {}),
        };
      });

      const committed = commitPublicBooking(current, createdAppointments, bookingGroupId, quote, submissionKey, payload.managementPolicy);

      if (!committed.ok) {
        if (committed.code?.startsWith('PAYMENT_')) return committed;
        return {
          ok: false,
          code: committed.code === 'STORAGE_WRITE_FAILED' ? 'STORAGE_WRITE_FAILED' : 'BOOKING_UNAVAILABLE',
          error: 'No pudimos confirmar tu reserva. No se guardó ningún turno; inténtalo de nuevo.',
        };
      }

      return {
        ok: true,
        bookingGroupId,
        appointments: committed.appointments,
        payment: committed.payment,
        managementToken: committed.managementToken,
        totalPrice: sumPricesExact(createdAppointments),
      };
    }

    function saveNewAppointment(payload, source) {
      const current = stateRef.current;
      const integrity = integrityRef.current;
      if (integrity.status !== 'healthy') {
        return { ok: false, code: 'CORRUPT_STATE', error: integrity.reason };
      }
      const isPublic = source === 'whatsapp_link';
      const isWalkIn =
        !isPublic &&
        (source === 'walk_in' || payload?.channel === BOOKING_CHANNELS.WALK_IN || payload?.isWalkIn === true);
      const channel = isPublic
        ? BOOKING_CHANNELS.PUBLIC
        : isWalkIn
          ? BOOKING_CHANNELS.WALK_IN
          : source === 'calendar'
            ? BOOKING_CHANNELS.CALENDAR
            : BOOKING_CHANNELS.PANEL;

      const submissionKey = isPublic && typeof payload?.submissionId === 'string' ? payload.submissionId.trim() : '';
      if (hasPublicSubmission(submissionKey, current.appointments)) return duplicatePublicSubmission;
      const internalIdempotencyKey = !isPublic && typeof payload?.idempotencyKey === 'string' && payload.idempotencyKey.trim()
        ? `appt:${payload.idempotencyKey.trim()}`
        : '';
      if (internalIdempotencyKey && completedIdempotencyKeysRef.current.has(internalIdempotencyKey)) {
        return completedIdempotencyKeysRef.current.get(internalIdempotencyKey);
      }

      const requestedServiceIds = Array.isArray(payload?.serviceIds) && payload.serviceIds.length > 0
        ? payload.serviceIds
        : null;
      let terms = null;
      if (requestedServiceIds) {
        if (new Set(requestedServiceIds).size !== requestedServiceIds.length) {
          return { ok: false, code: 'SERVICE_UNAVAILABLE', error: SERVICE_UNAVAILABLE_MESSAGE };
        }
        const catalogMatches = requestedServiceIds.map((srvId) => findUniqueRecordById(current.services, srvId));
        if (catalogMatches.some((srv) => !srv || srv.isActive !== true)) {
          return { ok: false, code: 'SERVICE_UNAVAILABLE', error: SERVICE_UNAVAILABLE_MESSAGE };
        }
        terms = combineSelectedServicesTerms(catalogMatches);
      } else {
        const service = findUniqueRecordById(current.services, payload?.serviceId);
        terms = service?.isActive === true ? getAppointmentServiceTerms(service) : null;
      }

      if (!terms || !isHistoricalPrice(terms.price)) {
        return { ok: false, code: 'SERVICE_UNAVAILABLE', error: SERVICE_UNAVAILABLE_MESSAGE };
      }
      if (!matchesAppointmentServiceTerms(payload, terms)) {
        return { ok: false, code: 'SERVICE_TERMS_CHANGED', error: SERVICE_TERMS_CHANGED_MESSAGE, serviceTerms: terms };
      }

      const now = new Date();
      const slotValidation = validateAppointmentSlot({
        dateISO: payload?.date,
        startTime: payload?.startTime,
        durationMinutes: terms.durationMinutes,
        schedule: current.schedule,
        rules: current.rules,
        blockedDates: current.blockedDates,
        appointmentHistory: historyRef.current,
        now,
        channel,
      });

      if (!slotValidation.valid) {
        return {
          ok: false,
          code: slotValidation.code ?? 'SLOT_UNAVAILABLE',
          error: slotValidation.reason,
        };
      }

      const { client: details, valid, errors } = validateClientDetails(
        {
          name: payload.clientName,
          phone: payload.clientPhone,
          contactName: payload.contactName,
        },
        { phoneOptional: isWalkIn },
      );
      if (!valid) return { ok: false, code: 'INVALID_CLIENT_DETAILS', errors, error: Object.values(errors)[0] };

      let linkedClient = null;
      let nextClients = current.clients;
      if (!isPublic) {
        if (payload.clientId != null) {
          linkedClient = findUniqueRecordById(historyRef.current.visibleClients, payload.clientId);
          if (!linkedClient) {
            return { ok: false, code: 'CLIENT_SELECTION_REQUIRED', error: 'La ficha seleccionada ya no está disponible. Vuelve a elegir el cliente.' };
          }
        } else if (details.phone) {
          if (payload.createNewClient !== true && findClientsByPhone(current.clients, details.phone).length > 0) {
            return { ok: false, code: 'CLIENT_SELECTION_REQUIRED', error: 'Selecciona una ficha o confirma que es otra persona con ese teléfono.' };
          }
          linkedClient = newClientRecord(details);
          nextClients = [linkedClient, ...current.clients];
        }
      }

      const id = crypto.randomUUID();
      if (historyRef.current.ids.has(id)) return { ok: false, code: 'AMBIGUOUS_APPOINTMENT_ID', error: 'No se pudo asignar un identificador único a la cita.' };
      const { serviceIds: combinedIds, ...persistedTerms } = terms;
      const configuredBuffer = resolveConfiguredBufferMinutes(current.rules);
      const created = {
        ...persistedTerms,
        ...(Array.isArray(combinedIds) && combinedIds.length > 1 ? { serviceIds: combinedIds } : {}),
        bufferMinutes: configuredBuffer,
        date: payload.date,
        startTime: payload.startTime,
        clientId: linkedClient?.id ?? null,
        clientName: linkedClient ? cleanPersonName(linkedClient.name) : details.name,
        clientPhone: details.phone,
        contactName: details.contactName,
        notes: typeof payload.notes === 'string' ? payload.notes.trim() : '',
        source,
        id,
        status: 'confirmed',
        createdAt: now.toISOString(),
      };

      if (isPublic) {
        const quote = preparePublicPayment(payload, [terms], now, current);
        if (!quote.ok) return quote;
        const committed = commitPublicBooking(current, [created], null, quote, submissionKey, payload.managementPolicy);
        return committed.ok ? { ok: true, appointment: committed.appointments[0], payment: committed.payment, managementToken: committed.managementToken } : committed;
      }

      if (isRemoteMode && !isPublic && businessIdRef.current) {
        return (async () => {
          let remoteLinkedClient = linkedClient;
          let updatedClients = current.clients;
          if (!remoteLinkedClient && details.phone) {
            const createdClientRes = await createClientInDb(businessIdRef.current, { ...details, visitsCount: 0, lastVisit: null, notes: '' });
            if (!createdClientRes.ok) return createdClientRes;
            remoteLinkedClient = createdClientRes.client;
            updatedClients = [remoteLinkedClient, ...updatedClients];
          }

          const serviceItems = requestedServiceIds
            ? requestedServiceIds
                .map((srvId) => findUniqueRecordById(current.services, srvId))
                .map((srv) => getAppointmentServiceTerms(srv))
                .filter(Boolean)
            : [terms];

          const dbRes = await saveAppointmentInDb(businessIdRef.current, {
            staffId: payload?.staffId || defaultStaffIdRef.current,
            clientId: remoteLinkedClient?.id ?? null,
            clientName: remoteLinkedClient ? cleanPersonName(remoteLinkedClient.name) : details.name,
            clientPhone: details.phone,
            contactName: details.contactName,
            serviceId: persistedTerms.serviceId,
            serviceIds: combinedIds || [persistedTerms.serviceId],
            serviceItems,
            serviceName: persistedTerms.serviceName,
            price: persistedTerms.price,
            durationMinutes: persistedTerms.durationMinutes,
            bufferMinutes: configuredBuffer,
            date: payload.date,
            startTime: payload.startTime,
            status: 'confirmed',
            source,
            notes: typeof payload.notes === 'string' ? payload.notes.trim() : '',
            idempotencyKey: payload?.idempotencyKey,
            timeZone: timeZoneRef.current,
          });
          if (!dbRes.ok) return dbRes;

          applyRemoteState({
            ...stateRef.current,
            clients: updatedClients,
            appointments: [dbRes.appointment, ...stateRef.current.appointments],
          });
          const successResult = { ok: true, appointment: dbRes.appointment };
          if (internalIdempotencyKey) {
            completedIdempotencyKeysRef.current.set(internalIdempotencyKey, successResult);
          }
          return successResult;
        })();
      }

      const committed = commitNextState({
        ...current,
        clients: nextClients,
        appointments: [created, ...current.appointments],
      });

      if (!committed.ok) {
        return { ok: false, code: committed.code, error: committed.error };
      }
      const successResult = { ok: true, appointment: created };
      if (internalIdempotencyKey) {
        completedIdempotencyKeysRef.current.set(internalIdempotencyKey, successResult);
      }
      return successResult;
    }

    function resolveAppointment(id) {
      const history = historyRef.current;
      if (typeof id === 'string' && history.ids.get(id.trim()) > 1) {
        return { ok: false, code: 'AMBIGUOUS_APPOINTMENT_ID', error: 'Varias citas tienen el mismo identificador. Revisa el historial antes de modificarlas.' };
      }
      const target = findUniqueRecordById(stateRef.current.appointments, id);
      return target ? { ok: true, target, entry: history.entries.get(target) }
        : { ok: false, code: 'APPOINTMENT_NOT_FOUND', error: 'No se encontró una cita con ese identificador.' };
    }

    function invalidHistoryEntry(entry) {
      return { ok: false, code: 'INVALID_APPOINTMENT_HISTORY', error: entry.messages.join(' ') };
    }

    const invalidManagementLink = {
      ok: false, code: 'MANAGEMENT_LINK_INVALID', error: 'El enlace de gestión no está disponible en este navegador.',
    };
    const unavailableManagementSlot = {
      ok: false, code: 'SLOT_UNAVAILABLE', error: 'Ese horario ya no está disponible. La cita conserva su horario original.',
    };

    function resolveManagedBooking(token) {
      const links = managementLinksRef.current;
      if (!isManagementToken(token) || !Array.isArray(links)) return null;
      const matches = links.filter((link) => link?.token === token);
      const [link] = matches;
      if (matches.length !== 1 || !Array.isArray(link.appointmentIds) ||
          typeof link.createdAt !== 'string' || !Number.isFinite(Date.parse(link.createdAt)) ||
          !isValidManagementLead(link.policy?.cancelLeadMinutes) || !isValidManagementLead(link.policy?.rescheduleLeadMinutes)) return null;
      const ids = link.appointmentIds;
      const hasGroup = link.bookingGroupId !== null;
      if (new Set(ids).size !== ids.length ||
          (hasGroup ? ids.length < 2 || ids.length > MAX_GROUP_BOOKING_SIZE : ids.length !== 1)) return null;
      const members = ids.map(resolveAppointment);
      const valid = members.every(({ ok, target, entry }, index) =>
        ok && entry?.messages.length === 0 && target.source === 'whatsapp_link' && target.createdAt === link.createdAt &&
        (hasGroup
          ? isGroupAppointment(target) && target.bookingGroupId === link.bookingGroupId &&
            target.bookingGroupSize === ids.length && target.bookingGroupIndex === index + 1
          : target.bookingGroupId == null));
      return valid ? { policy: link.policy, appointments: members.map(({ target }) => target) } : null;
    }

    function managedPayment(appointment) {
      const { payments, entries, refundsVerifiable } = financeRef.current;
      const payment = entries.get(appointment.paymentId)?.payment;
      const mentionsAppointment = (row) => row?.appointmentId === appointment.id ||
        (appointment.bookingGroupId && row?.bookingGroupId === appointment.bookingGroupId) ||
        (Array.isArray(row?.allocations) && row.allocations.some((item) => item?.appointmentId === appointment.id));
      const unverifiable = !Array.isArray(payments) ||
        (appointment.paymentId != null ? !payment || !refundsVerifiable : payments.some(mentionsAppointment));
      const pendingReview = payment?.status === PAYMENT_STATUSES.PENDING_VERIFICATION ||
        payment?.status === PAYMENT_STATUSES.REJECTED || payment?.status === PAYMENT_STATUSES.EXPIRED ||
        (payment?.deadlineAt && !payment.resolution && payment.status !== PAYMENT_STATUSES.VERIFIED);
      return {
        label: unverifiable ? 'Pago sin verificar' : PAYMENT_STATUS_LABELS[payment?.status] ?? 'Pago presencial',
        verified: payment?.status === PAYMENT_STATUSES.VERIFIED && !unverifiable,
        issue: unverifiable || pendingReview ? 'El estado del pago requiere revisión de la barbería.' : '',
      };
    }

    function managedAppointmentView(target, policy, now) {
      const payment = managedPayment(target);
      const history = target.publicManagementHistory;
      const issue = (integrityRef.current.status !== 'healthy' ? 'Los datos locales cambiaron o no se pueden verificar.' : '') ||
        (history !== undefined && !Array.isArray(history) ? 'El historial de gestión requiere revisión.' : '') || payment.issue;
      return {
        name: target.clientName,
        service: target.serviceName,
        price: target.price,
        durationMinutes: target.durationMinutes,
        date: target.date,
        startTime: target.startTime,
        status: target.status,
        paymentLabel: payment.label,
        manualRefund: payment.verified,
        cancelReason: managementWindowError(target, policy.cancelLeadMinutes, now) || issue,
        rescheduleReason: managementWindowError(target, policy.rescheduleLeadMinutes, now) || issue ||
          (stateRef.current.rules.isEmergencyPaused ? 'La agenda está pausada temporalmente.' : ''),
        revision: JSON.stringify([target.date, target.startTime, target.status, target.price, target.durationMinutes,
          payment.label, history?.length ?? 0]),
      };
    }

    function getPublicBookingManagement(token, now = new Date()) {
      const booking = resolveManagedBooking(token);
      if (!booking) return invalidManagementLink;
      return {
        ok: true,
        shopName: stateRef.current.shop.name,
        policy: { cancelLeadMinutes: booking.policy.cancelLeadMinutes, rescheduleLeadMinutes: booking.policy.rescheduleLeadMinutes },
        members: booking.appointments.map((target) => managedAppointmentView(target, booking.policy, now)),
      };
    }

    function exportPublicBookingCalendar(token) {
      const booking = resolveManagedBooking(token);
      if (!booking || integrityRef.current.status !== 'healthy') return null;
      const { name, address } = buildPublicBusinessProfile({ shop: stateRef.current.shop });
      return buildBookingCalendar({ shopName: name, address, appointments: booking.appointments });
    }

    function managedAvailability(target, dateISO, now) {
      const { schedule, rules, blockedDates } = stateRef.current;
      return {
        dateISO, durationMinutes: target.durationMinutes, schedule, rules, blockedDates,
        appointmentHistory: historyRef.current, ignoreAppointmentId: target.id, now,
      };
    }

    function getPublicRescheduleSlots(token, index, dateISO, now = new Date()) {
      const booking = resolveManagedBooking(token);
      const target = Number.isInteger(index) && index >= 0 && booking?.appointments[index];
      if (!target) return { slots: [], reason: invalidManagementLink.error };
      const { rescheduleReason } = managedAppointmentView(target, booking.policy, now);
      if (rescheduleReason) return { slots: [], reason: rescheduleReason };
      const { slots } = getAvailableSlots(managedAvailability(target, dateISO, now));
      const alternatives = slots.filter((time) => (dateISO !== target.date || time !== target.startTime) &&
        getBusinessStartInstant(dateISO, timeToMinutes(time)) > now);
      return { slots: alternatives, reason: alternatives.length ? '' : 'No hay otros horarios disponibles en esa fecha.' };
    }

    function changePublicBooking(token, index, input) {
      const booking = resolveManagedBooking(token);
      const target = Number.isInteger(index) && index >= 0 && booking?.appointments[index];
      if (!target) return invalidManagementLink;
      const action = input?.action;
      const cancel = action === 'cancel';
      if (!cancel && action !== 'reschedule') return { ok: false, error: 'Acción de gestión inválida.' };
      if (input.confirm !== true) return { ok: false, code: 'CONFIRMATION_REQUIRED', error: 'Confirma el cambio antes de continuar.' };
      const now = new Date();
      const view = managedAppointmentView(target, booking.policy, now);
      if (input.revision !== view.revision) {
        return { ok: false, code: 'MANAGEMENT_STALE', error: 'La cita cambió. Revisa su estado antes de volver a intentarlo.' };
      }
      const reason = cancel ? view.cancelReason : view.rescheduleReason;
      if (reason) return { ok: false, code: 'MANAGEMENT_NOT_ALLOWED', error: reason };
      const before = { date: target.date, startTime: target.startTime };
      const after = cancel ? null : { date: input.date, startTime: input.startTime };
      if (after) {
        const starts = timeToMinutes(after.startTime);
        const startInstant = getBusinessStartInstant(after.date, starts);
        if (starts === null || starts % BOOKING_SLOT_STEP_MINUTES !== 0 || !startInstant ||
            startInstant <= now || (before.date === after.date && before.startTime === after.startTime) ||
            !validateAppointmentSlot({ ...managedAvailability(target, after.date, now), startTime: after.startTime }).valid) {
          return unavailableManagementSlot;
        }
      }
      const at = now.toISOString();
      const updated = {
        ...target,
        ...(cancel ? { status: 'cancelled', cancelledAt: at, cancellationReason: 'public-self-service' } : after),
        ...(after && isGroupAppointment(target) ? { rescheduledBufferMinutes: getStoredAppointmentBuffer(target) } : {}),
        publicManagementHistory: [...(target.publicManagementHistory ?? []), { action, at, before, after }],
      };
      const current = stateRef.current;
      const committed = commitNextState({
        ...current, appointments: current.appointments.map((item) => item === target ? updated : item),
      }, { preserveAppointmentRows: true, checkedPaymentIds: target.paymentId ? [target.paymentId] : [] });
      if (!committed.ok) {
        return {
          ok: false, code: committed.code,
          error: committed.code === 'STALE_STATE' ? 'Los datos cambiaron en otra pestaña. Recarga antes de intentarlo.'
            : 'No se pudo guardar el cambio. La cita conserva su estado y horario anteriores.',
        };
      }
      return { ok: true, manualRefund: cancel && view.manualRefund };
    }

    function updateAppointment(appointmentId, payload) {
      const current = stateRef.current;
      const resolved = resolveAppointment(appointmentId);
      if (!resolved.ok) return resolved;
      const { target, entry } = resolved;

      if (target.status !== 'confirmed' && target.status !== 'held') {
        return {
          ok: false,
          error:
            target.status === 'completed'
              ? 'No se puede modificar una cita que ya fue completada.'
              : target.status === 'cancelled'
                ? 'No se puede modificar una cita cancelada.'
                : target.status === 'no_show'
                  ? 'No se puede modificar una cita marcada como inasistencia.'
                  : 'Solo se puede reprogramar una cita confirmada.',
        };
      }
      if (entry.messages.length) return invalidHistoryEntry(entry);

      const nextDate = payload?.date ?? target.date;
      const nextStartTime = payload?.startTime ?? target.startTime;
      const scheduleChanged = nextDate !== target.date || nextStartTime !== target.startTime;

      if (scheduleChanged && (target.paymentId || target.status === 'held')) {
        const payment = financeRef.current.entries.get(target.paymentId)?.payment;
        if (!payment) return unsafePayment;
        const unresolved = payment.deadlineAt && !payment.resolution &&
          ![PAYMENT_STATUSES.EXPIRED, PAYMENT_STATUSES.VERIFIED].includes(payment.status);
        const start = unresolved ? getBusinessStartInstant(nextDate, timeToMinutes(nextStartTime)) : null;
        if (start && start.getTime() < Date.parse(payment.deadlineAt)) {
          return { ok: false, code: 'PAYMENT_DEADLINE_CONFLICT', error: 'La cita retenida debe empezar a partir del vencimiento de pago ya acordado.' };
        }
      }

      const movesFamilyMember = isGroupAppointment(target) && scheduleChanged;

      if (scheduleChanged) {
        const slotValidation = validateAppointmentSlot({
          dateISO: nextDate,
          startTime: nextStartTime,
          durationMinutes: target.durationMinutes,
          schedule: current.schedule,
          rules: current.rules,
          blockedDates: current.blockedDates,
          appointmentHistory: historyRef.current,
          ignoreAppointmentId: appointmentId,
        });

        if (!slotValidation.valid) {
          return {
            ok: false,
            code: slotValidation.code ?? 'SLOT_UNAVAILABLE',
            error: slotValidation.reason,
          };
        }
      } else if (target.paymentId || target.status === 'held') {
        const payment = financeRef.current.entries.get(target.paymentId)?.payment;
        if (!payment) return unsafePayment;
      }

      const nameChanged = target.clientId === null && payload?.clientName !== undefined && payload.clientName !== target.clientName;
      const cleanedName = nameChanged ? cleanPersonName(payload.clientName) : target.clientName;
      if (nameChanged && (cleanedName.length < 2 || !/\p{L}/u.test(cleanedName))) {
        return {
          ok: false,
          code: 'INVALID_CLIENT_DETAILS',
          error: 'Escribe el nombre de quien recibe el servicio (mínimo 2 caracteres).',
        };
      }

      const phoneChanged = payload?.clientPhone !== undefined && payload.clientPhone !== target.clientPhone;
      const allowEmptyWalkInPhone =
        target.source === 'walk_in' &&
        typeof payload?.clientPhone === 'string' &&
        payload.clientPhone.trim() === '';
      const normalizedPhone = phoneChanged
        ? (allowEmptyWalkInPhone ? '' : normalizePhoneToE164(payload.clientPhone))
        : target.clientPhone;
      if (phoneChanged && !allowEmptyWalkInPhone && !normalizedPhone) {
        return { ok: false, code: 'INVALID_CLIENT_DETAILS', error: validatePhoneInput(payload.clientPhone) || 'Ingresa un teléfono de contacto válido.' };
      }
      const contactChanged = payload?.contactName !== undefined && payload.contactName !== target.contactName;
      const contactError = contactChanged && validateContactName(payload.contactName);
      if (contactError) return { ok: false, code: 'INVALID_CLIENT_DETAILS', error: contactError };

      const updatedAppointment = {
        ...target,
        clientName: cleanedName,
        clientPhone: normalizedPhone,
        ...(contactChanged ? { contactName: cleanPersonName(payload.contactName) } : {}),
        date: nextDate,
        startTime: nextStartTime,
        ...(movesFamilyMember ? { rescheduledBufferMinutes: getStoredAppointmentBuffer(target) } : {}),
        notes:
          payload?.notes !== undefined
            ? String(payload.notes).trim()
            : target.notes,
        // A schedule change preserves the original service and payment conditions.
        serviceId: target.serviceId,
        serviceName: target.serviceName,
        price: target.price,
        durationMinutes: target.durationMinutes,
      };

      if (isRemoteMode && businessIdRef.current) {
        return updateAppointmentInDb(
          businessIdRef.current,
          target.id,
          {
            clientName: updatedAppointment.clientName,
            clientPhone: updatedAppointment.clientPhone,
            contactName: updatedAppointment.contactName,
            notes: updatedAppointment.notes,
            date: nextDate,
            startTime: nextStartTime,
            durationMinutes: target.durationMinutes,
            bufferMinutes: getStoredAppointmentBuffer(target),
            scheduleChanged,
            ...(movesFamilyMember ? { rescheduledBufferMinutes: getStoredAppointmentBuffer(target) } : {}),
          },
          timeZoneRef.current,
        ).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            appointments: stateRef.current.appointments.map((item) => (item.id === target.id ? res.appointment : item)),
          });
          return { ok: true, appointment: res.appointment };
        });
      }

      const committed = commitNextState({
        ...current,
        appointments: current.appointments.map((item) =>
          item === target ? updatedAppointment : item
        ),
      }, target.paymentId ? { preserveAppointmentRows: true } : undefined);

      return committed.ok ? { ok: true, appointment: updatedAppointment } : { ok: false, code: committed.code, error: committed.error };
    }

    function linkAppointmentClient(appointmentId, { clientId, createNewClient } = {}) {
      const current = stateRef.current;
      const resolved = resolveAppointment(appointmentId);
      if (!resolved.ok) return resolved;
      const { target, entry } = resolved;
      const repair = entry.canRepairReference;
      if (entry.messages.length && !repair) return invalidHistoryEntry(entry);
      if (!repair && target.clientId !== null) {
        return { ok: false, code: 'CLIENT_LINK_NOT_PENDING', error: 'La cita no tiene una vinculación pendiente.' };
      }

      let linkedClient = findUniqueRecordById(historyRef.current.visibleClients, clientId);
      let clients = current.clients;
      if (!repair && !linkedClient && clientId == null && createNewClient === true) {
        const { client, valid, errors } = validateClientDetails({
          name: target.clientName, phone: target.clientPhone, contactName: target.contactName,
        });
        if (!valid) return { ok: false, code: 'INVALID_CLIENT_DETAILS', error: Object.values(errors)[0] };
        linkedClient = newClientRecord(client);
        clients = [linkedClient, ...clients];
      }
      if (!linkedClient) return { ok: false, code: 'CLIENT_SELECTION_REQUIRED', error: 'Selecciona una ficha de cliente para vincular.' };

      const appointment = repair
        ? { ...historyRef.current.originals.get(target), clientId: linkedClient.id, clientReferenceBeforeRepair: target.clientId }
        : { ...target, clientId: linkedClient.id };
      // Solo las visitas que quedaron pendientes tras una finalización con el nuevo flujo se acreditan aquí.
      if (target.status === 'completed' && target.visitCreditPending === true) {
        if (!hasValidVisitCount(linkedClient)) return { ok: false, code: 'INVALID_CLIENT_HISTORY', error: 'El historial de visitas de la ficha necesita revisión.' };
        clients = creditClientVisit(clients, linkedClient, target.date);
        appointment.visitCreditPending = false;
      }
      if (isRemoteMode && businessIdRef.current) {
        return linkAppointmentClientInDb(businessIdRef.current, target.id, linkedClient.id).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            clients,
            appointments: stateRef.current.appointments.map((item) => (item.id === target.id ? appointment : item)),
          });
          return { ok: true };
        });
      }
      return commitNextState({
        ...current,
        clients,
        appointments: current.appointments.map((item) => item === target ? appointment : item),
      });
    }

    function changeAppointmentStatus(appointmentId, nextStatus) {
      if (nextStatus !== 'completed' && nextStatus !== 'cancelled' && nextStatus !== 'no_show') {
        return { ok: false, error: 'Estado de cita no permitido.' };
      }

      const current = stateRef.current;
      const resolved = resolveAppointment(appointmentId);
      if (!resolved.ok) return resolved;
      const { target, entry } = resolved;

      const cancellingHold = target.status === 'held' && nextStatus === 'cancelled';
      if (target.status !== 'confirmed' && !cancellingHold) {
        return {
          ok: false,
          error:
            target.status === 'completed'
              ? 'Una cita completada no puede cambiar de estado.'
              : target.status === 'cancelled'
                ? 'Una cita cancelada no puede cambiar de estado.'
                : target.status === 'no_show'
                  ? 'Una cita marcada como inasistencia no puede cambiar de estado.'
                  : nextStatus === 'no_show'
                    ? 'Una cita retenida por un pago pendiente no puede marcarse como inasistencia.'
                    : 'Una cita retenida por un pago pendiente todavía no puede completarse.',
        };
      }
      if (entry.messages.length) return invalidHistoryEntry(entry);
      if (cancellingHold && !financeRef.current.entries.has(target.paymentId)) return unsafePayment;

      const now = new Date();
      if (nextStatus === 'no_show') {
        if (!hasAppointmentStarted(target, now)) {
          return {
            ok: false,
            code: 'APPOINTMENT_NOT_STARTED',
            error: 'No puedes marcar inasistencia antes de la hora de inicio.',
          };
        }
        const noShowAt = now.toISOString();
        if (isRemoteMode && businessIdRef.current) {
          return updateAppointmentStatusInDb(businessIdRef.current, target.id, 'no_show', { noShowAt }).then((res) => {
            if (!res.ok) return res;
            applyRemoteState({
              ...stateRef.current,
              appointments: stateRef.current.appointments.map((item) =>
                item.id === target.id ? { ...item, status: 'no_show', noShowAt } : item
              ),
            });
            return { ok: true };
          });
        }
        const updatedNoShow = {
          ...target,
          status: 'no_show',
          noShowAt,
        };
        const committedNoShow = commitNextState({
          ...current,
          appointments: current.appointments.map((item) => (item === target ? updatedNoShow : item)),
        }, target.paymentId ? { preserveAppointmentRows: true } : undefined);
        return committedNoShow.ok ? { ok: true } : { ok: false, code: committedNoShow.code, error: committedNoShow.error };
      }

      const completion = nextStatus === 'completed' ? completionChanges(target, now) : null;
      if (completion && !completion.ok) return completion;
      const updated = completion?.appointment ?? { ...target, status: nextStatus };
      const cancelledAt = nextStatus === 'cancelled' ? now.toISOString() : undefined;
      if (nextStatus === 'cancelled' && target.paymentId) {
        updated.cancelledAt = cancelledAt;
        updated.cancellationReason = 'manual';
      }
      if (isRemoteMode && businessIdRef.current) {
        return updateAppointmentStatusInDb(businessIdRef.current, target.id, nextStatus, {
          cancelledAt,
          cancellationReason: updated.cancellationReason,
        }).then((res) => {
          if (!res.ok) return res;
          applyRemoteState({
            ...stateRef.current,
            clients: completion?.clients ?? stateRef.current.clients,
            appointments: stateRef.current.appointments.map((item) => (item.id === target.id ? updated : item)),
          });
          return { ok: true };
        });
      }
      const committed = commitNextState({
        ...current,
        clients: completion?.clients ?? current.clients,
        appointments: current.appointments.map((item) =>
          item === target ? updated : item
        ),
      }, target.paymentId ? { preserveAppointmentRows: true } : undefined);

      return committed.ok ? { ok: true } : { ok: false, code: committed.code, error: committed.error };
    }

    function readHistoryBackup() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        return raw === null ? { ok: false, error: 'No se encontró una copia guardada en este navegador.' } : { ok: true, raw };
      } catch {
        return { ok: false, error: 'No se pudo leer la copia original del almacenamiento.' };
      }
    }

    return {
      updateShopInfo,
      updatePaymentPolicy,
      createBankAccount,
      updateBankAccount,
      setBankAccountActive,
      deleteBankAccount,
      createService,
      updateService,
      toggleServiceActive,
      deleteService,
      updateScheduleDay,
      copyScheduleDayToActive,
      replaceSchedule,
      updateBookingRules,
      toggleEmergencyPause,
      addBlockedDate,
      removeBlockedDate,
      createClient,
      updateClient,
      deleteClient,
      createAppointment,
      createPublicAppointment,
      createPublicBookingGroup,
      getPublicPaymentReceipt,
      submitDemoPaymentProof,
      verifyBookingPayment,
      collectAppointmentPayment,
      recordFlexiblePayment,
      updateStaffCommission,
      createStaffMember,
      updateStaffMember,
      toggleStaffActive,
      uploadStaffAvatar,
      switchTransferToCash,
      rejectBookingProof,
      decideRejectedPayment,
      reconcilePaymentDeadlines,
      recordBookingRefund,
      completeBookingRefund,
      updateAppointment,
      linkAppointmentClient,
      changeAppointmentStatus,
      getPublicBookingManagement,
      exportPublicBookingCalendar,
      getPublicRescheduleSlots,
      changePublicBooking,
      readHistoryBackup,
    };
  }, [applyRemoteState, commitNextState, integrity]);

  useEffect(() => {
    if (integrity.status !== 'healthy') return;
    let timer;
    function check() {
      window.clearTimeout(timer);
      const { nextDeadline, retry } = actions.reconcilePaymentDeadlines();
      setPaymentDeadlineError(retry ? 'No se pudieron guardar los vencimientos. Los horarios continúan retenidos y se volverá a intentar.' : '');
      if (retry || Number.isFinite(nextDeadline)) {
        const delay = retry ? 15_000 : Math.max(1, Math.min(15_000, nextDeadline - Date.now()));
        timer = window.setTimeout(check, delay);
      }
    }
    function handleVisibilityChange() {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        check();
      }
    }
    check();
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [actions, integrity.status]);

  const activeServices = useMemo(
    () => getBookableActiveServices(state.services),
    [state.services]
  );
  const paymentSettings = useMemo(() => inspectPaymentSettings(state.paymentSettings), [state.paymentSettings]);

  const getSlotsForDate = useCallback(
    (dateISO, durationMinutes, ignoreAppointmentId = null, now = new Date(), channel = BOOKING_CHANNELS.PUBLIC) => {
      if (integrity.status !== 'healthy') return { slots: [], reason: integrity.reason || 'El estado requiere reparación.', code: integrity.status === 'schedule-corrupt' ? 'INVALID_SCHEDULE' : 'CORRUPT_STATE' };
      return getAvailableSlots({
        dateISO,
        durationMinutes,
        schedule: state.schedule,
        rules: state.rules,
        blockedDates: state.blockedDates,
        appointmentHistory,
        ignoreAppointmentId,
        now,
        channel,
      });
    },
    [state.schedule, state.rules, state.blockedDates, appointmentHistory, integrity]
  );

  const getGroupSlotsForDate = useCallback(
    (dateISO, durations, now = new Date()) => {
      if (integrity.status !== 'healthy') return { slots: [], reason: integrity.reason || 'El estado requiere reparación.', code: integrity.status === 'schedule-corrupt' ? 'INVALID_SCHEDULE' : 'CORRUPT_STATE' };
      return getAvailableGroupSlots({
        dateISO,
        durations,
        schedule: state.schedule,
        rules: state.rules,
        blockedDates: state.blockedDates,
        appointmentHistory,
        now,
      });
    },
    [state.schedule, state.rules, state.blockedDates, appointmentHistory, integrity]
  );

  const value = {
    ...state,
    businessId,
    refreshAppointments: handleRealtimeRefresh,
    isLoadingWorkspace,
    workspaceError,
    paymentSettings: paymentSettings.ok ? paymentSettings.settings : null,
    paymentSettingsError: paymentSettings.error ?? '',
    managedPayments: [...finance.entries.values()],
    payments,
    staff,
    staffServices,
    managedRefunds: finance.refundsVerifiable ? [...finance.refundEntries.values()] : [],
    paymentHistoryIssues: finance.paymentIssues,
    paymentDeadlineError,
    refundsVerifiable: finance.refundsVerifiable,
    clients: appointmentHistory.visibleClients,
    services: state.services.filter(isHistoryRecord),
    appointmentHistory,
    integrity,
    activeServices,
    getSlotsForDate,
    getGroupSlotsForDate,
    ...actions,
  };

  return <KorteContext.Provider value={value}>{children}</KorteContext.Provider>;
}
