import {
  DEFAULT_BUFFER_MINUTES,
  minutesToTime,
  normalizeDayBreaks,
  timeToMinutes,
  WEEKDAY_KEYS,
} from '../../utils/availability';
import {
  addCivilDays,
  BUSINESS_TIME_ZONE,
  civilDateToEpochDay,
  getBusinessStartInstant,
  getBusinessTime,
  MILLISECONDS_PER_MINUTE,
} from '../../utils/businessTime';
import { DEFAULT_PAYMENT_SETTINGS } from '../../utils/paymentSettings';
import { getSupabaseClient } from './client';

const WEEKDAY_LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

function mapPgError(error, fallbackMessage) {
  const code = error?.code || '';
  const msg = String(error?.message || '').toLowerCase();

  if (code === '23P01' || msg.includes('exclusion') || msg.includes('overlap') || msg.includes('solap')) {
    return {
      ok: false,
      code: 'SLOT_UNAVAILABLE',
      error: 'El horario seleccionado choca con otra cita o margen existente en la agenda.',
    };
  }
  if (code === '23505' || msg.includes('duplicate') || msg.includes('idempotency')) {
    return {
      ok: false,
      code: 'DUPLICATE_SUBMISSION',
      error: 'Esta operación ya fue registrada anteriormente.',
    };
  }
  if (code === '23503') {
    return {
      ok: false,
      code: 'REFERENCED_RECORD',
      error: 'No se puede completar la operación porque el registro tiene dependencias.',
    };
  }
  return {
    ok: false,
    code: 'SUPABASE_ERROR',
    error: error?.message || fallbackMessage,
  };
}

function toCivilDateAndTime(isoInstant, timeZone = BUSINESS_TIME_ZONE) {
  if (!isoInstant) return { date: '', startTime: '' };
  const parsed = new Date(isoInstant);
  if (!Number.isFinite(parsed.getTime())) return { date: '', startTime: '' };
  const bt = getBusinessTime(parsed, timeZone);
  const minutes = Math.floor(bt.millisecondsOfDay / MILLISECONDS_PER_MINUTE);
  return {
    date: bt.dateISO,
    startTime: minutesToTime(minutes),
  };
}

function toUtcTimestamps({ date, startTime, durationMinutes, bufferMinutes = 0 }) {
  const startMin = timeToMinutes(startTime);
  const startInstant = getBusinessStartInstant(date, startMin);
  if (!startInstant) return null;
  const duration = Number(durationMinutes);
  const buffer = Number.isFinite(Number(bufferMinutes)) && Number(bufferMinutes) >= 0 ? Number(bufferMinutes) : 0;
  const endsAt = new Date(startInstant.getTime() + duration * MILLISECONDS_PER_MINUTE);
  const effectiveEndsAt = new Date(endsAt.getTime() + buffer * MILLISECONDS_PER_MINUTE);
  return {
    startsAt: startInstant.toISOString(),
    endsAt: endsAt.toISOString(),
    effectiveEndsAt: effectiveEndsAt.toISOString(),
  };
}

function toZonedUtcInstant(dateISO, startMinutes, timeZone = BUSINESS_TIME_ZONE) {
  const day = civilDateToEpochDay(dateISO);
  if (day === null || !Number.isInteger(startMinutes) || startMinutes < 0 || startMinutes >= 1440) return null;
  const MILLISECONDS_PER_DAY = 86_400_000;
  const wallTime = day * MILLISECONDS_PER_DAY + startMinutes * MILLISECONDS_PER_MINUTE;
  const clockAtUTC = getBusinessTime(new Date(wallTime), timeZone);
  const localDay = civilDateToEpochDay(clockAtUTC.dateISO);
  if (localDay === null) return null;
  const localTime = localDay * MILLISECONDS_PER_DAY + clockAtUTC.millisecondsOfDay;
  const instant = new Date(wallTime + (wallTime - localTime));
  const check = getBusinessTime(instant, timeZone);
  return check.dateISO === dateISO && Math.floor(check.millisecondsOfDay / MILLISECONDS_PER_MINUTE) === startMinutes
    ? instant
    : null;
}

function mapBusinessRow(row) {
  const timeZone = typeof row.time_zone === 'string' && row.time_zone.trim()
    ? row.time_zone.trim()
    : BUSINESS_TIME_ZONE;

  const shop = {
    id: row.id,
    name: row.name || 'Korte Barbería',
    slug: row.slug || '',
    description: row.description || '',
    logoUrl: row.logo_url || '',
    photos: Array.isArray(row.photos) ? row.photos : [],
    whatsappPhone: row.public_phone || row.whatsapp_phone || '',
    address: row.address || '',
    timeZone,
  };

  const rules = {
    isEmergencyPaused: Boolean(row.is_emergency_paused),
    emergencyNote: typeof row.emergency_note === 'string' ? row.emergency_note : '',
    minLeadMinutes: Number.isFinite(Number(row.min_lead_minutes)) ? Number(row.min_lead_minutes) : 30,
    bufferMinutes: Number.isFinite(Number(row.default_buffer_minutes ?? row.buffer_minutes))
      ? Number(row.default_buffer_minutes ?? row.buffer_minutes)
      : DEFAULT_BUFFER_MINUTES,
    cancelLeadMinutes: Number.isFinite(Number(row.cancel_lead_minutes)) ? Number(row.cancel_lead_minutes) : 0,
    rescheduleLeadMinutes: Number.isFinite(Number(row.reschedule_lead_minutes)) ? Number(row.reschedule_lead_minutes) : 0,
  };

  const rawPolicy = row.payment_policy && typeof row.payment_policy === 'object'
    ? row.payment_policy
    : DEFAULT_PAYMENT_SETTINGS.policy;
  const rawAccounts = Array.isArray(row.bank_accounts) ? row.bank_accounts : [];
  const paymentSettings = {
    policy: {
      mode: rawPolicy.mode || DEFAULT_PAYMENT_SETTINGS.policy.mode,
      proofLeadMinutes: rawPolicy.proofLeadMinutes ?? null,
      lastMinuteWindowMinutes: rawPolicy.lastMinuteWindowMinutes ?? 15,
    },
    bankAccounts: rawAccounts,
  };

  return { timeZone, shop, rules, paymentSettings };
}

function mapStaffRow(row) {
  return {
    id: row.id,
    businessId: row.business_id,
    userId: row.user_id ?? null,
    displayName: row.display_name || 'Barbero',
    isActive: row.is_active !== false,
    commissionRate: Number.isFinite(Number(row.commission_rate)) ? Number(row.commission_rate) : 50,
    avatarUrl: row.avatar_url ?? row.avatarUrl ?? null,
  };
}

function mapServiceRow(row) {
  return {
    id: row.id,
    name: row.name || '',
    description: row.description || '',
    price: Number.isFinite(Number(row.price_cents)) ? Number(row.price_cents) / 100 : Number(row.price ?? 0),
    durationMinutes: Number(row.duration_minutes ?? 30),
    isActive: row.is_active !== false,
    ...(row.is_combo !== undefined ? { isCombo: Boolean(row.is_combo) } : {}),
    ...(Array.isArray(row.includes_service_ids) ? { includesServiceIds: row.includes_service_ids } : {}),
    ...(Array.isArray(row.conflicts_with) ? { conflictsWith: row.conflicts_with } : {}),
  };
}

function mapScheduleRows(rows) {
  const byKey = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const key = row.day_key || row.key;
    if (!WEEKDAY_KEYS.includes(key) || byKey.has(key)) continue;
    const rawDay = {
      key,
      label: row.label || WEEKDAY_LABELS[WEEKDAY_KEYS.indexOf(key)],
      isOpen: Boolean(row.is_open),
      openTime: typeof row.open_time === 'string' ? row.open_time.slice(0, 5) : '09:00',
      closeTime: typeof row.close_time === 'string' ? row.close_time.slice(0, 5) : '20:00',
      breaks: Array.isArray(row.breaks) ? row.breaks : [],
    };
    byKey.set(key, {
      ...rawDay,
      breaks: normalizeDayBreaks(rawDay),
    });
  }

  return WEEKDAY_KEYS.map((key, index) => byKey.get(key) ?? {
    key,
    label: WEEKDAY_LABELS[index],
    isOpen: key !== 'sunday',
    openTime: '09:00',
    closeTime: '20:00',
    breaks: [],
  });
}

function mapBlockRow(row, timeZone = BUSINESS_TIME_ZONE) {
  if (row.starts_at && row.ends_at) {
    const start = toCivilDateAndTime(row.starts_at, timeZone);
    const end = toCivilDateAndTime(row.ends_at, timeZone);
    const isMidnightToNextMidnight =
      start.startTime === '00:00' && end.startTime === '00:00' && end.date > start.date;
    const isMidnightToEndOfDay =
      start.startTime === '00:00' && end.startTime === '23:59' && end.date >= start.date;

    if (isMidnightToNextMidnight) {
      return {
        id: row.id,
        mode: 'full-day',
        startDate: start.date,
        endDate: addCivilDays(end.date, -1) || start.date,
        startTime: null,
        endTime: null,
        reason: row.reason || '',
      };
    }

    if (isMidnightToEndOfDay) {
      return {
        id: row.id,
        mode: 'full-day',
        startDate: start.date,
        endDate: end.date,
        startTime: null,
        endTime: null,
        reason: row.reason || '',
      };
    }

    return {
      id: row.id,
      mode: 'hours',
      startDate: start.date,
      endDate: end.date || start.date,
      startTime: start.startTime || null,
      endTime: end.startTime || null,
      reason: row.reason || '',
    };
  }

  return {
    id: row.id,
    mode: row.mode === 'hours' ? 'hours' : 'full-day',
    startDate: row.start_date,
    endDate: row.end_date || row.start_date,
    startTime: typeof row.start_time === 'string' ? row.start_time.slice(0, 5) : null,
    endTime: typeof row.end_time === 'string' ? row.end_time.slice(0, 5) : null,
    reason: row.reason || '',
  };
}

function mapClientRow(row) {
  return {
    id: row.id,
    name: row.name || '',
    phone: row.phone || '',
    contactName: row.contact_name || '',
    visitsCount: Number(row.visits_count ?? 0),
    lastVisit: row.last_visit || '',
    notes: row.notes || '',
  };
}

function mapAppointmentRow(row, timeZone) {
  const { date, startTime } = row.starts_at
    ? toCivilDateAndTime(row.starts_at, timeZone)
    : { date: row.date || '', startTime: typeof row.start_time === 'string' ? row.start_time.slice(0, 5) : '' };

  const detailRows = Array.isArray(row.appointment_services) ? row.appointment_services : [];
  const serviceIds = detailRows.length > 0
    ? detailRows.map((item) => item.service_id).filter(Boolean)
    : Array.isArray(row.service_ids)
      ? row.service_ids
      : row.service_id
        ? [row.service_id]
        : [];
  const serviceName = detailRows.length > 0
    ? detailRows.map((item) => item.service_name).filter(Boolean).join(' + ')
    : row.service_name || 'Servicio';
  const durationMinutes = detailRows.length > 0 && !row.duration_minutes
    ? detailRows.reduce((sum, item) => sum + Number(item.duration_minutes || 0), 0)
    : Number(row.duration_minutes ?? 30);
  const rawPriceCents = row.total_price_cents ?? row.price_cents;
  const priceCents = rawPriceCents !== null && rawPriceCents !== undefined && Number.isFinite(Number(rawPriceCents))
    ? Number(rawPriceCents)
    : detailRows.reduce((sum, item) => sum + Number(item.price_cents || 0), 0);

  return {
    id: row.id,
    staffId: row.staff_id ?? null,
    clientId: row.client_id ?? null,
    clientName: row.client_name || '',
    clientPhone: row.client_phone || '',
    contactName: row.contact_name || '',
    serviceId: row.service_id || (serviceIds.length === 1 ? serviceIds[0] : serviceIds.join('+')),
    ...(serviceIds.length > 1 ? { serviceIds } : {}),
    serviceName,
    serviceDescription: row.service_description || '',
    price: priceCents / 100,
    durationMinutes,
    bufferMinutes: Number.isFinite(Number(row.buffer_minutes)) ? Number(row.buffer_minutes) : 0,
    date,
    startTime,
    status: row.status || 'confirmed',
    source: row.source || 'panel',
    notes: row.notes || '',
    paymentId: row.payment_id ?? null,
    bookingGroupId: row.booking_group_id ?? null,
    bookingGroupIndex: row.booking_group_index ?? undefined,
    bookingGroupSize: row.booking_group_size ?? undefined,
    bookingCode: row.booking_code ?? null,
    createdAt: row.created_at || new Date().toISOString(),
    ...(row.no_show_at ? { noShowAt: row.no_show_at } : {}),
    ...(row.cancelled_at ? { cancelledAt: row.cancelled_at } : {}),
  };
}

function mapPaymentRow(row) {
  return {
    id: row.id,
    bookingGroupId: row.booking_group_id ?? null,
    appointmentId: row.appointment_id ?? null,
    bankAccountId: row.bank_account_id ?? null,
    bankAccount: row.bank_account ?? null,
    policy: row.policy ?? null,
    method: row.method,
    paymentType: row.payment_type || 'full',
    tipCents: Number.isFinite(Number(row.tip_cents)) ? Math.max(0, Number(row.tip_cents)) : 0,
    currency: row.currency || 'DOP',
    totalCents: Number(row.total_cents ?? 0),
    allocations: Array.isArray(row.allocations) ? row.allocations : [],
    deadlineAt: row.deadline_at ?? null,
    deadlineKind: row.deadline_kind ?? null,
    status: row.status,
    proof: row.proof ?? null,
    proofHistory: Array.isArray(row.proof_history) ? row.proof_history : undefined,
    verification: row.verification ?? undefined,
    cashSwitch: row.cash_switch ?? undefined,
    resolution: row.resolution ?? undefined,
    expiredAt: row.expired_at ?? undefined,
    createdAt: row.created_at,
  };
}

/**
 * Carga todo el espacio de trabajo del negocio autenticado desde Supabase
 * usando consultas en paralelo protegidas por RLS.
 */
export async function loadBusinessWorkspace(userId) {
  if (!userId) {
    return { ok: false, code: 'UNAUTHENTICATED', error: 'Sesión no válida.' };
  }

  try {
    const supabase = getSupabaseClient();
    const { data: businessRow, error: businessError } = await supabase
      .from('businesses')
      .select('*')
      .eq('owner_user_id', userId)
      .maybeSingle();

    if (businessError) {
      return mapPgError(businessError, 'No pudimos cargar el perfil de tu barbería.');
    }
    if (!businessRow) {
      return {
        ok: false,
        code: 'BUSINESS_NOT_FOUND',
        error: 'No encontramos un negocio asociado a tu cuenta.',
      };
    }

    const businessId = businessRow.id;
    const { timeZone, shop, rules, paymentSettings } = mapBusinessRow(businessRow);

    const [
      staffRes,
      servicesRes,
      schedulesRes,
      blocksRes,
      clientsRes,
      appointmentsRes,
      paymentsRes,
    ] = await Promise.all([
      supabase.from('staff').select('*').eq('business_id', businessId).order('created_at', { ascending: true }),
      supabase.from('services').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
      supabase.from('staff_schedules').select('*').eq('business_id', businessId),
      supabase.from('schedule_blocks').select('*').eq('business_id', businessId).order('starts_at', { ascending: false }),
      supabase.from('clients').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
      supabase
        .from('appointments')
        .select('*, appointment_services(*)')
        .eq('business_id', businessId)
        .order('starts_at', { ascending: false }),
      supabase.from('payments').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
    ]);

    const firstError = [
      staffRes.error,
      servicesRes.error,
      schedulesRes.error,
      blocksRes.error,
      clientsRes.error,
      appointmentsRes.error,
      paymentsRes.error,
    ].find(Boolean);

    if (firstError) {
      return mapPgError(firstError, 'Error al cargar los datos operativos del negocio.');
    }

    const staff = (staffRes.data || []).map(mapStaffRow);
    const staffIds = staff.map((member) => member.id).filter(Boolean);
    let staffServices = [];
    if (staffIds.length > 0) {
      const staffServicesRes = await supabase
        .from('staff_services')
        .select('*')
        .in('staff_id', staffIds);
      if (staffServicesRes.error) {
        return mapPgError(staffServicesRes.error, 'Error al cargar los datos operativos del negocio.');
      }
      staffServices = staffServicesRes.data || [];
    }

    const activeStaff = staff.find((member) => member.isActive) || staff[0] || null;

    return {
      ok: true,
      businessId,
      timeZone,
      staff,
      defaultStaffId: activeStaff?.id ?? null,
      staffServices,
      state: {
        shop,
        paymentSettings,
        services: (servicesRes.data || []).map(mapServiceRow),
        schedule: mapScheduleRows(schedulesRes.data),
        rules,
        blockedDates: (blocksRes.data || []).map((row) => mapBlockRow(row, timeZone)),
        clients: (clientsRes.data || []).map(mapClientRow),
        appointments: (appointmentsRes.data || []).map((row) => mapAppointmentRow(row, timeZone)),
      },
      payments: (paymentsRes.data || []).map(mapPaymentRow),
    };
  } catch (err) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: err?.message || 'No pudimos conectar con Supabase.',
    };
  }
}

export async function reloadAppointmentsInDb(businessId, timeZone = BUSINESS_TIME_ZONE) {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('appointments')
      .select('*, appointment_services(*)')
      .eq('business_id', businessId)
      .order('starts_at', { ascending: false });

    if (error) return mapPgError(error, 'No se pudieron actualizar las citas.');
    return {
      ok: true,
      appointments: (data || []).map((row) => mapAppointmentRow(row, timeZone)),
    };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function verifyAppointmentInDb(businessId, identifier, timeZone = BUSINESS_TIME_ZONE) {
  const cleanId = typeof identifier === 'string' ? identifier.trim() : '';
  if (!businessId || !cleanId) {
    return { ok: false, code: 'NOT_FOUND', appointment: null };
  }

  try {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('appointments')
      .select('*, appointment_services(*)')
      .eq('business_id', businessId);

    if (UUID_PATTERN.test(cleanId)) {
      query = query.eq('id', cleanId);
    } else {
      query = query.eq('booking_code', cleanId.toUpperCase());
    }

    const { data, error } = await query.maybeSingle();
    if (error) return mapPgError(error, 'No se pudo verificar la cita.');
    if (!data) return { ok: false, code: 'NOT_FOUND', appointment: null };

    return {
      ok: true,
      appointment: mapAppointmentRow(data, timeZone),
    };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function saveAppointmentInDb(businessId, payload) {
  try {
    const supabase = getSupabaseClient();
    const timestamps = toUtcTimestamps({
      date: payload.date,
      startTime: payload.startTime,
      durationMinutes: payload.durationMinutes,
      bufferMinutes: payload.bufferMinutes ?? 0,
    });
    if (!timestamps) {
      return { ok: false, code: 'INVALID_TIME', error: 'La fecha u hora de la cita no es válida.' };
    }

    const rowToInsert = {
      business_id: businessId,
      staff_id: payload.staffId,
      client_id: payload.clientId ?? null,
      client_name: payload.clientName,
      client_phone: payload.clientPhone || null,
      contact_name: payload.contactName || null,
      service_id: payload.serviceId,
      service_name: payload.serviceName,
      total_price_cents: Math.round(Number(payload.price) * 100),
      duration_minutes: Number(payload.durationMinutes),
      buffer_minutes: Number(payload.bufferMinutes ?? 0),
      starts_at: timestamps.startsAt,
      ends_at: timestamps.endsAt,
      effective_ends_at: timestamps.effectiveEndsAt,
      status: payload.status || 'confirmed',
      source: payload.source || 'panel',
      notes: payload.notes || '',
      ...(payload.idempotencyKey ? { idempotency_key: payload.idempotencyKey } : {}),
    };

    const { data: inserted, error } = await supabase
      .from('appointments')
      .insert(rowToInsert)
      .select()
      .single();

    if (error) {
      return mapPgError(error, 'No se pudo guardar la cita en la base de datos.');
    }

    const serviceIds = Array.isArray(payload.serviceIds) && payload.serviceIds.length > 0
      ? payload.serviceIds
      : [payload.serviceId].filter(Boolean);

    if (serviceIds.length > 0 && Array.isArray(payload.serviceItems) && payload.serviceItems.length > 0) {
      const detailRows = payload.serviceItems.map((item, idx) => ({
        business_id: businessId,
        appointment_id: inserted.id,
        service_id: item.serviceId,
        service_name: item.serviceName,
        price_cents: Math.round(Number(item.price) * 100),
        duration_minutes: Number(item.durationMinutes),
        sort_order: idx + 1,
      }));
      const { error: detailError } = await supabase.from('appointment_services').insert(detailRows);
      if (detailError) {
        return mapPgError(detailError, 'La cita se creó pero falló el detalle de servicios.');
      }
    }

    return {
      ok: true,
      appointment: mapAppointmentRow({ ...inserted, service_ids: serviceIds }, payload.timeZone || BUSINESS_TIME_ZONE),
    };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión al guardar la cita.' };
  }
}

export async function updateAppointmentInDb(businessId, appointmentId, patch, timeZone = BUSINESS_TIME_ZONE) {
  try {
    const supabase = getSupabaseClient();
    const dbPatch = {};

    if (patch.clientName !== undefined) dbPatch.client_name = patch.clientName;
    if (patch.clientPhone !== undefined) dbPatch.client_phone = patch.clientPhone || null;
    if (patch.contactName !== undefined) dbPatch.contact_name = patch.contactName || null;
    if (patch.notes !== undefined) dbPatch.notes = patch.notes;
    if (patch.rescheduledBufferMinutes !== undefined) {
      dbPatch.buffer_minutes = patch.rescheduledBufferMinutes;
    }

    if (patch.scheduleChanged) {
      const timestamps = toUtcTimestamps({
        date: patch.date,
        startTime: patch.startTime,
        durationMinutes: patch.durationMinutes,
        bufferMinutes: patch.bufferMinutes ?? 0,
      });
      if (!timestamps) {
        return { ok: false, code: 'INVALID_TIME', error: 'La nueva fecha u hora no es válida.' };
      }
      dbPatch.starts_at = timestamps.startsAt;
      dbPatch.ends_at = timestamps.endsAt;
      dbPatch.effective_ends_at = timestamps.effectiveEndsAt;
    }

    const { data, error } = await supabase
      .from('appointments')
      .update(dbPatch)
      .eq('business_id', businessId)
      .eq('id', appointmentId)
      .select('*, appointment_services(*)')
      .single();

    if (error) return mapPgError(error, 'No se pudo actualizar la cita.');
    return { ok: true, appointment: mapAppointmentRow(data, timeZone) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function updateAppointmentStatusInDb(businessId, appointmentId, nextStatus, timestamps = {}) {
  try {
    const supabase = getSupabaseClient();
    const patch = {
      status: nextStatus,
      ...(nextStatus === 'no_show' && timestamps.noShowAt ? { no_show_at: timestamps.noShowAt } : {}),
      ...(nextStatus === 'cancelled' && timestamps.cancelledAt ? { cancelled_at: timestamps.cancelledAt } : {}),
      ...(timestamps.cancellationReason ? { cancellation_reason: timestamps.cancellationReason } : {}),
    };

    const { error } = await supabase
      .from('appointments')
      .update(patch)
      .eq('business_id', businessId)
      .eq('id', appointmentId);

    if (error) return mapPgError(error, 'No se pudo actualizar el estado de la cita.');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function linkAppointmentClientInDb(businessId, appointmentId, clientId) {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('appointments')
      .update({ client_id: clientId })
      .eq('business_id', businessId)
      .eq('id', appointmentId);

    if (error) return mapPgError(error, 'No se pudo vincular el cliente a la cita.');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function recordPaymentInDb(businessId, paymentPayload, appointmentIds = []) {
  try {
    const supabase = getSupabaseClient();
    const row = {
      business_id: businessId,
      appointment_id: paymentPayload.appointmentId ?? null,
      booking_group_id: paymentPayload.bookingGroupId ?? null,
      bank_account_id: paymentPayload.bankAccountId ?? null,
      bank_account: paymentPayload.bankAccount ?? null,
      policy: paymentPayload.policy ?? null,
      method: paymentPayload.method,
      payment_type: paymentPayload.paymentType || 'full',
      tip_cents: Math.max(0, Math.round(Number(paymentPayload.tipCents ?? 0))),
      currency: paymentPayload.currency || 'DOP',
      total_cents: paymentPayload.totalCents,
      allocations: paymentPayload.allocations ?? [],
      status: paymentPayload.status,
      verification: paymentPayload.verification ?? null,
      ...(paymentPayload.idempotencyKey ? { idempotency_key: paymentPayload.idempotencyKey } : {}),
    };

    const { data, error } = await supabase
      .from('payments')
      .insert(row)
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo registrar el cobro.');

    if (appointmentIds.length > 0) {
      const { error: linkErr } = await supabase
        .from('appointments')
        .update({ payment_id: data.id })
        .eq('business_id', businessId)
        .in('id', appointmentIds);
      if (linkErr) return mapPgError(linkErr, 'El pago se guardó, pero falló la vinculación con la cita.');
    }

    return { ok: true, payment: mapPaymentRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión al registrar pago.' };
  }
}

export async function updateStaffCommissionInDb(businessId, staffId, commissionRate) {
  const rate = Number(commissionRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return { ok: false, code: 'INVALID_COMMISSION', error: 'La comisión debe estar entre 0% y 100%.' };
  }
  const normalizedRate = Math.round(rate * 100) / 100;

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('staff')
      .update({ commission_rate: normalizedRate })
      .eq('business_id', businessId)
      .eq('id', staffId)
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo actualizar la comisión del barbero.');
    return { ok: true, staff: mapStaffRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function createStaffInDb(businessId, staffPayload) {
  const rate = Number(staffPayload.commissionRate ?? 50);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return { ok: false, code: 'INVALID_COMMISSION', error: 'La comisión debe estar entre 0% y 100%.' };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('staff')
      .insert({
        business_id: businessId,
        display_name: String(staffPayload.displayName || '').trim(),
        commission_rate: Math.round(rate * 100) / 100,
        is_active: staffPayload.isActive !== false,
        avatar_url: staffPayload.avatarUrl || null,
      })
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo crear el barbero.');
    return { ok: true, staff: mapStaffRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function updateStaffInDb(businessId, staffId, patch) {
  const dbPatch = {};
  if (patch.displayName !== undefined) dbPatch.display_name = String(patch.displayName).trim();
  if (patch.isActive !== undefined) dbPatch.is_active = Boolean(patch.isActive);
  if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl || null;
  if (patch.commissionRate !== undefined) {
    const rate = Number(patch.commissionRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      return { ok: false, code: 'INVALID_COMMISSION', error: 'La comisión debe estar entre 0% y 100%.' };
    }
    dbPatch.commission_rate = Math.round(rate * 100) / 100;
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('staff')
      .update(dbPatch)
      .eq('business_id', businessId)
      .eq('id', staffId)
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo actualizar el barbero.');
    return { ok: true, staff: mapStaffRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function replaceStaffServicesInDb(staffId, serviceIds = []) {
  try {
    const supabase = getSupabaseClient();
    const { error: delErr } = await supabase
      .from('staff_services')
      .delete()
      .eq('staff_id', staffId);

    if (delErr) return mapPgError(delErr, 'No se pudieron actualizar los servicios del barbero.');

    const cleanIds = [...new Set((Array.isArray(serviceIds) ? serviceIds : []).filter(Boolean))];
    if (cleanIds.length > 0) {
      const rows = cleanIds.map((serviceId) => ({
        staff_id: staffId,
        service_id: serviceId,
      }));
      const { error: insErr } = await supabase
        .from('staff_services')
        .insert(rows);
      if (insErr) return mapPgError(insErr, 'No se pudieron asignar los servicios del barbero.');
    }

    return { ok: true, serviceIds: cleanIds };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function uploadStaffAvatarInDb(businessId, staffId, fileOrBlob) {
  const bucket = import.meta.env.VITE_SUPABASE_STORAGE_BUCKET || 'avatars';
  try {
    const supabase = getSupabaseClient();
    const ext = fileOrBlob?.type === 'image/webp' ? 'webp' : 'png';
    const path = `${businessId}/staff/${staffId || Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, fileOrBlob, { upsert: true, contentType: fileOrBlob?.type || 'image/webp' });

    if (error) {
      return { ok: false, code: 'STORAGE_UNAVAILABLE', error: error.message };
    }
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return { ok: true, url: data?.publicUrl || '' };
  } catch {
    return { ok: false, code: 'STORAGE_UNAVAILABLE', error: 'Bucket no disponible.' };
  }
}

export async function createServiceInDb(businessId, service) {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('services')
      .insert({
        business_id: businessId,
        name: service.name,
        description: service.description || '',
        price_cents: Math.round(Number(service.price) * 100),
        duration_minutes: Number(service.durationMinutes),
        is_active: service.isActive !== false,
      })
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo crear el servicio.');
    return { ok: true, service: mapServiceRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function updateServiceInDb(businessId, serviceId, service) {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('services')
      .update({
        name: service.name,
        description: service.description || '',
        price_cents: Math.round(Number(service.price) * 100),
        duration_minutes: Number(service.durationMinutes),
        is_active: service.isActive !== false,
      })
      .eq('business_id', businessId)
      .eq('id', serviceId)
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo actualizar el servicio.');
    return { ok: true, service: mapServiceRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function toggleServiceActiveInDb(businessId, serviceId, isActive) {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('services')
      .update({ is_active: isActive })
      .eq('business_id', businessId)
      .eq('id', serviceId);

    if (error) return mapPgError(error, 'No se pudo cambiar el estado del servicio.');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function deleteServiceInDb(businessId, serviceId) {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('services')
      .delete()
      .eq('business_id', businessId)
      .eq('id', serviceId);

    if (error) return mapPgError(error, 'No se pudo eliminar el servicio.');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function createClientInDb(businessId, client) {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('clients')
      .insert({
        business_id: businessId,
        name: client.name,
        phone: client.phone,
        contact_name: client.contactName || '',
        visits_count: Number(client.visitsCount ?? 0),
        last_visit: client.lastVisit || null,
        notes: client.notes || '',
      })
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo registrar el cliente.');
    return { ok: true, client: mapClientRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function updateClientInDb(businessId, clientId, client) {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('clients')
      .update({
        name: client.name,
        phone: client.phone,
        contact_name: client.contactName || '',
        visits_count: Number(client.visitsCount ?? 0),
        last_visit: client.lastVisit || null,
        notes: client.notes || '',
      })
      .eq('business_id', businessId)
      .eq('id', clientId)
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo actualizar la ficha del cliente.');
    return { ok: true, client: mapClientRow(data) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function deleteClientInDb(businessId, clientId) {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('clients')
      .delete()
      .eq('business_id', businessId)
      .eq('id', clientId);

    if (error) return mapPgError(error, 'No se pudo eliminar el cliente.');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function replaceScheduleInDb(businessId, staffId, schedule) {
  try {
    const supabase = getSupabaseClient();
    const rows = schedule.map((day) => ({
      business_id: businessId,
      ...(staffId ? { staff_id: staffId } : {}),
      day_key: day.key,
      label: day.label,
      is_open: Boolean(day.isOpen),
      open_time: day.openTime,
      close_time: day.closeTime,
      breaks: day.breaks || [],
    }));

    const { error: delErr } = await supabase
      .from('staff_schedules')
      .delete()
      .eq('business_id', businessId);
    if (delErr) return mapPgError(delErr, 'No se pudo actualizar el horario.');

    const { error: insErr } = await supabase
      .from('staff_schedules')
      .insert(rows);
    if (insErr) return mapPgError(insErr, 'No se pudo guardar el horario semanal.');

    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function addScheduleBlockInDb(businessId, staffId, block, timeZone = BUSINESS_TIME_ZONE) {
  try {
    const isFullDay = block.mode !== 'hours';
    const endDate = block.endDate || block.startDate;
    const startsAt = isFullDay
      ? toZonedUtcInstant(block.startDate, 0, timeZone)
      : toZonedUtcInstant(block.startDate, timeToMinutes(block.startTime), timeZone);
    const endsAt = isFullDay
      ? toZonedUtcInstant(addCivilDays(endDate, 1), 0, timeZone)
      : toZonedUtcInstant(endDate, timeToMinutes(block.endTime), timeZone);

    if (!startsAt || !endsAt || endsAt.getTime() <= startsAt.getTime()) {
      return { ok: false, code: 'INVALID_TIME', error: 'El rango horario del bloqueo no es válido.' };
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('schedule_blocks')
      .insert({
        business_id: businessId,
        ...(staffId ? { staff_id: staffId } : {}),
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        reason: block.reason || '',
      })
      .select()
      .single();

    if (error) return mapPgError(error, 'No se pudo guardar el bloqueo.');
    return { ok: true, block: mapBlockRow(data, timeZone) };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function removeScheduleBlockInDb(businessId, blockId) {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('schedule_blocks')
      .delete()
      .eq('business_id', businessId)
      .eq('id', blockId);

    if (error) return mapPgError(error, 'No se pudo eliminar el bloqueo.');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}

export async function updateBusinessInDb(businessId, patch) {
  try {
    const supabase = getSupabaseClient();
    const dbPatch = {};
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.slug !== undefined) dbPatch.slug = patch.slug;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.logoUrl !== undefined) dbPatch.logo_url = patch.logoUrl;
    if (patch.photos !== undefined) dbPatch.photos = patch.photos;
    if (patch.whatsappPhone !== undefined) dbPatch.public_phone = patch.whatsappPhone;
    if (patch.address !== undefined) dbPatch.address = patch.address;
    if (patch.minLeadMinutes !== undefined) dbPatch.min_lead_minutes = patch.minLeadMinutes;
    if (patch.bufferMinutes !== undefined) dbPatch.default_buffer_minutes = patch.bufferMinutes;
    if (patch.cancelLeadMinutes !== undefined) dbPatch.cancel_lead_minutes = patch.cancelLeadMinutes;
    if (patch.rescheduleLeadMinutes !== undefined) dbPatch.reschedule_lead_minutes = patch.rescheduleLeadMinutes;
    if (patch.isEmergencyPaused !== undefined) dbPatch.is_emergency_paused = patch.isEmergencyPaused;
    if (patch.emergencyNote !== undefined) dbPatch.emergency_note = patch.emergencyNote;
    if (patch.paymentPolicy !== undefined) dbPatch.payment_policy = patch.paymentPolicy;
    if (patch.bankAccounts !== undefined) dbPatch.bank_accounts = patch.bankAccounts;

    const { error } = await supabase
      .from('businesses')
      .update(dbPatch)
      .eq('id', businessId);

    if (error) return mapPgError(error, 'No se pudieron guardar los ajustes del negocio.');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: err?.message || 'Error de conexión.' };
  }
}
