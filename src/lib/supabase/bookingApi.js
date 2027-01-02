import { BUSINESS_TIME_LABEL, BUSINESS_TIME_ZONE } from '../../utils/businessTime';
import { buildWhatsappUrl, normalizePhoneToE164 } from '../../utils/phone';
import { validatePublicImageUrl, validateShopSlug } from '../../utils/shopProfile';
import { getSupabaseClient } from './client';

const DAY_OF_WEEK_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function normalizeServiceRow(item) {
  if (!item || typeof item !== 'object') return null;
  const id = typeof item.id === 'string' ? item.id : '';
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  const durationMinutes = Number(item.duration_minutes ?? item.durationMinutes ?? 0);
  const rawPriceCents = item.price_cents ?? item.priceCents ?? item.total_price_cents;
  const hasPriceCents =
    rawPriceCents !== null &&
    rawPriceCents !== undefined &&
    rawPriceCents !== '' &&
    Number.isFinite(Number(rawPriceCents));
  const priceCents = hasPriceCents
    ? Math.round(Number(rawPriceCents))
    : Number.isFinite(Number(item.price))
      ? Math.round(Number(item.price) * 100)
      : NaN;
  const price = priceCents / 100;

  if (!id || !name || !Number.isFinite(durationMinutes) || durationMinutes <= 0 || !Number.isFinite(price) || price < 0) {
    return null;
  }

  return {
    id,
    name,
    description: typeof item.description === 'string' ? item.description.trim() : '',
    price,
    priceCents,
    durationMinutes,
    isActive: item.is_active !== false && item.isActive !== false,
    ...(item.is_combo !== undefined || item.isCombo !== undefined
      ? { isCombo: Boolean(item.is_combo ?? item.isCombo) }
      : {}),
    ...(Array.isArray(item.includes_service_ids ?? item.includesServiceIds)
      ? { includesServiceIds: item.includes_service_ids ?? item.includesServiceIds }
      : {}),
    ...(Array.isArray(item.conflicts_with ?? item.conflictsWith)
      ? { conflictsWith: item.conflicts_with ?? item.conflictsWith }
      : {}),
  };
}

function normalizeStaffRow(item) {
  if (!item || typeof item !== 'object') return null;
  const rawId = item.id ?? item.staff_id ?? item.staffId ?? '';
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  const displayName = typeof item.display_name === 'string'
    ? item.display_name.trim()
    : typeof item.displayName === 'string'
      ? item.displayName.trim()
      : typeof item.name === 'string'
        ? item.name.trim()
        : '';

  if (!id || !displayName) return null;

  return {
    id,
    displayName,
    name: displayName,
    avatarUrl: item.avatar_url ?? item.avatarUrl ?? null,
    isActive: item.is_active !== false && item.isActive !== false,
    serviceIds: Array.isArray(item.service_ids)
      ? item.service_ids.filter((srvId) => typeof srvId === 'string')
      : Array.isArray(item.serviceIds)
        ? item.serviceIds.filter((srvId) => typeof srvId === 'string')
        : null,
  };
}

function normalizeScheduleRow(day) {
  if (!day || typeof day !== 'object') return null;
  const dayOfWeekIndex = Number(day.day_of_week ?? day.dayOfWeek);
  const mappedDayKey =
    Number.isInteger(dayOfWeekIndex) && dayOfWeekIndex >= 0 && dayOfWeekIndex <= 6
      ? DAY_OF_WEEK_KEYS[dayOfWeekIndex]
      : '';
  const key = typeof day.key === 'string'
    ? day.key
    : typeof day.day_key === 'string'
      ? day.day_key
      : mappedDayKey;
  const label = typeof day.label === 'string' ? day.label : key;
  if (!key) return null;

  const isOpen = day.isOpen === true || day.is_open === true;
  const openTime = typeof day.openTime === 'string'
    ? day.openTime
    : typeof day.open_time === 'string'
      ? day.open_time.slice(0, 5)
      : '';
  const closeTime = typeof day.closeTime === 'string'
    ? day.closeTime
    : typeof day.close_time === 'string'
      ? day.close_time.slice(0, 5)
      : '';

  const rawBreaks = Array.isArray(day.breaks) ? day.breaks : [];
  const breaks = rawBreaks
    .filter((brk) => brk && typeof brk === 'object')
    .map((brk, index) => ({
      id: typeof brk.id === 'string' && brk.id ? brk.id : `${key}-break-${index + 1}`,
      startTime: typeof brk.startTime === 'string'
        ? brk.startTime
        : typeof brk.start_time === 'string'
          ? brk.start_time.slice(0, 5)
          : '',
      endTime: typeof brk.endTime === 'string'
        ? brk.endTime
        : typeof brk.end_time === 'string'
          ? brk.end_time.slice(0, 5)
          : '',
      label: '',
    }))
    .filter((brk) => brk.startTime && brk.endTime);

  return { key, label, isOpen, openTime, closeTime, breaks };
}

function normalizePublicProfilePayload(rawRow, fallbackSlug) {
  const business = rawRow?.business && typeof rawRow.business === 'object' ? rawRow.business : rawRow;
  const rawServices = Array.isArray(rawRow?.services)
    ? rawRow.services
    : Array.isArray(business?.services)
      ? business.services
      : [];
  const rawStaff = Array.isArray(rawRow?.staff)
    ? rawRow.staff
    : Array.isArray(business?.staff)
      ? business.staff
      : [];
  const rawSchedule = Array.isArray(rawRow?.weekly_schedule)
    ? rawRow.weekly_schedule
    : Array.isArray(rawRow?.schedule)
      ? rawRow.schedule
      : Array.isArray(business?.weekly_schedule)
        ? business.weekly_schedule
        : [];

  const services = rawServices.map(normalizeServiceRow).filter((item) => item && item.isActive);
  const staff = rawStaff.map(normalizeStaffRow).filter((item) => item && item.isActive);
  const schedule = rawSchedule.map(normalizeScheduleRow).filter(Boolean);

  const normalizedPhone = normalizePhoneToE164(
    business?.public_phone ?? business?.whatsapp_phone ?? business?.whatsappPhone ?? '',
  );
  const whatsappUrl = normalizedPhone ? buildWhatsappUrl(normalizedPhone) : '';
  const logoCheck = validatePublicImageUrl(business?.logo_url ?? business?.logoUrl ?? '', { required: false });
  const rawPhotos = Array.isArray(business?.photos) ? business.photos : [];
  const photos = rawPhotos
    .map((photo) => {
      const url = typeof photo === 'string' ? photo : photo?.url;
      const check = validatePublicImageUrl(url, { required: true });
      if (!check.valid) return null;
      return {
        url: check.url,
        alt: typeof photo?.alt === 'string' ? photo.alt.trim() : '',
      };
    })
    .filter(Boolean);

  const rules = {
    isEmergencyPaused: Boolean(business?.is_emergency_paused ?? business?.isEmergencyPaused),
    minLeadMinutes: Number.isFinite(Number(business?.min_lead_minutes ?? business?.minLeadMinutes))
      ? Number(business?.min_lead_minutes ?? business?.minLeadMinutes)
      : 30,
    cancelLeadMinutes: Number.isFinite(Number(business?.cancel_lead_minutes ?? business?.cancelLeadMinutes))
      ? Number(business?.cancel_lead_minutes ?? business?.cancelLeadMinutes)
      : 0,
    rescheduleLeadMinutes: Number.isFinite(Number(business?.reschedule_lead_minutes ?? business?.rescheduleLeadMinutes))
      ? Number(business?.reschedule_lead_minutes ?? business?.rescheduleLeadMinutes)
      : 0,
  };

  return {
    profile: {
      name: typeof business?.name === 'string' && business.name.trim() ? business.name.trim() : 'Barbería',
      slug: typeof business?.slug === 'string' && business.slug.trim() ? business.slug.trim() : fallbackSlug,
      description: typeof business?.description === 'string' ? business.description.trim() : '',
      logoUrl: logoCheck.valid ? logoCheck.url : '',
      photos,
      address: typeof business?.address === 'string' ? business.address.trim() : '',
      publicPhone: normalizedPhone || '',
      whatsappUrl: whatsappUrl !== 'https://wa.me/' ? whatsappUrl : '',
      services,
      staff,
      schedule,
      rules,
      timeZone: typeof business?.time_zone === 'string' && business.time_zone.trim()
        ? business.time_zone.trim()
        : BUSINESS_TIME_ZONE,
      timeZoneLabel: BUSINESS_TIME_LABEL,
    },
    services,
    staff,
    schedule,
    rules,
  };
}

/**
 * Consulta el perfil público, barberos activos y servicios de una barbería mediante
 * el RPC `get_public_business_profile(p_slug)`.
 */
export async function fetchPublicBusinessProfile(slug) {
  const normalizedSlug = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
  const slugCheck = validateShopSlug(normalizedSlug, { required: true });
  if (!slugCheck.valid) {
    return {
      ok: false,
      status: 'invalid-slug',
      code: slugCheck.code || 'INVALID_SLUG',
      message: 'El enlace de reservas no tiene un formato válido.',
      profile: null,
      staff: [],
      services: [],
      schedule: [],
      rules: null,
    };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('get_public_business_profile', {
      p_slug: slugCheck.slug,
    });

    if (error) {
      return {
        ok: false,
        status: 'error',
        code: 'BUSINESS_UNAVAILABLE',
        message: 'Las reservas no están disponibles temporalmente. Inténtalo de nuevo más tarde.',
        profile: null,
        staff: [],
        services: [],
        schedule: [],
        rules: null,
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || (typeof row === 'object' && Object.keys(row).length === 0)) {
      return {
        ok: false,
        status: 'not-found',
        code: 'BUSINESS_NOT_FOUND',
        message: 'No encontramos una barbería asociada a este enlace de reservas.',
        profile: null,
        staff: [],
        services: [],
        schedule: [],
        rules: null,
      };
    }

    const normalized = normalizePublicProfilePayload(row, slugCheck.slug);
    return {
      ok: true,
      status: 'ready',
      code: null,
      message: '',
      ...normalized,
    };
  } catch {
    return {
      ok: false,
      status: 'error',
      code: 'BUSINESS_UNAVAILABLE',
      message: 'No pudimos consultar el perfil de la barbería en este momento.',
      profile: null,
      staff: [],
      services: [],
      schedule: [],
      rules: null,
    };
  }
}

/**
 * Crea una cita pública transaccional en Supabase mediante el RPC `create_public_appointment`.
 */
export async function createPublicAppointment({
  slug,
  staffId,
  serviceIds,
  startsAtISO,
  clientName,
  clientPhone,
  notes = '',
  idempotencyKey,
}) {
  if (!slug || !Array.isArray(serviceIds) || serviceIds.length === 0 || !startsAtISO || !idempotencyKey) {
    return {
      ok: false,
      code: 'INVALID_BOOKING_PAYLOAD',
      error: 'Faltan datos obligatorios para confirmar la reserva.',
    };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_public_appointment', {
      p_slug: String(slug).trim().toLowerCase(),
      p_staff_id: staffId || null,
      p_service_ids: serviceIds,
      p_starts_at: startsAtISO,
      p_client_name: clientName,
      p_client_phone: clientPhone,
      p_notes: typeof notes === 'string' ? notes.trim() : '',
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      const code = error.code || '';
      const rawMessage = String(error.message || '').toLowerCase();

      if (code === '23P01' || rawMessage.includes('overlap') || rawMessage.includes('solap') || rawMessage.includes('unavailable')) {
        return {
          ok: false,
          code: 'SLOT_UNAVAILABLE',
          error: 'El horario seleccionado ya no está disponible. Elige otra hora.',
        };
      }
      if (rawMessage.includes('barbero') || rawMessage.includes('staff')) {
        return {
          ok: false,
          code: 'STAFF_UNAVAILABLE',
          error: error.message || 'El barbero seleccionado no está disponible en ese horario.',
        };
      }
      if (code === '23505' || rawMessage.includes('idempotency') || rawMessage.includes('duplicate')) {
        return {
          ok: false,
          code: 'DUPLICATE_SUBMISSION',
          error: 'Esta solicitud de reserva ya fue procesada.',
        };
      }
      if (rawMessage.includes('service')) {
        return {
          ok: false,
          code: 'SERVICE_UNAVAILABLE',
          error: 'El servicio seleccionado ya no está disponible. Selecciona otro servicio.',
        };
      }

      return {
        ok: false,
        code: 'BOOKING_UNAVAILABLE',
        error: 'No pudimos confirmar tu reserva. Verifica la hora o inténtalo más tarde.',
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object') {
      return {
        ok: false,
        code: 'BOOKING_UNAVAILABLE',
        error: 'El servidor no devolvió una confirmación válida de la cita.',
      };
    }

    if (row.ok === false) {
      return {
        ok: false,
        code: row.code || 'BOOKING_UNAVAILABLE',
        error: row.error || row.message || 'No pudimos confirmar tu reserva. Verifica la hora o inténtalo más tarde.',
      };
    }

    const appointmentId = row.appointment_id ?? row.id ?? row.appointment?.id ?? null;
    const bookingGroupId = row.booking_group_id ?? row.appointment?.booking_group_id ?? null;
    if (!appointmentId) {
      return {
        ok: false,
        code: 'BOOKING_UNAVAILABLE',
        error: 'No se recibió el identificador de la cita persistida en el servidor.',
      };
    }

    const rawPriceCents = row.total_price_cents ?? row.appointment?.total_price_cents ?? row.price_cents ?? row.total_cents;
    const parsedPriceCents =
      rawPriceCents !== null && rawPriceCents !== undefined && rawPriceCents !== '' && Number.isFinite(Number(rawPriceCents))
        ? Number(rawPriceCents)
        : null;

    return {
      ok: true,
      data: row,
      appointmentId,
      bookingGroupId,
      bookingCode: row.booking_code ?? row.bookingCode ?? row.appointment?.booking_code ?? null,
      managementToken: row.management_token ?? row.raw_token ?? row.token ?? null,
      startsAt: row.starts_at ?? row.appointment?.starts_at ?? startsAtISO,
      endsAt: row.ends_at ?? row.appointment?.ends_at ?? null,
      totalPriceCents: parsedPriceCents,
      status: row.status ?? row.appointment?.status ?? 'confirmed',
    };
  } catch {
    return {
      ok: false,
      code: 'BOOKING_UNAVAILABLE',
      error: 'No pudimos conectar con el servidor para confirmar tu reserva. Inténtalo de nuevo.',
    };
  }
}

/**
 * Cancela una cita pública usando su token opaco mediante el RPC `cancel_public_appointment_by_token`.
 */
export async function cancelPublicAppointmentByToken(rawToken) {
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) {
    return {
      ok: false,
      code: 'MANAGEMENT_LINK_INVALID',
      error: 'El enlace de gestión no es válido.',
    };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('cancel_public_appointment_by_token', {
      p_raw_token: token,
    });

    if (error) {
      const rawMessage = String(error.message || '').toLowerCase();
      if (rawMessage.includes('already') || rawMessage.includes('cancel')) {
        return {
          ok: false,
          code: 'MANAGEMENT_NOT_ALLOWED',
          error: 'Esta cita ya fue cancelada o ya no admite cancelación.',
        };
      }
      if (rawMessage.includes('lead') || rawMessage.includes('window') || rawMessage.includes('anticip')) {
        return {
          ok: false,
          code: 'MANAGEMENT_NOT_ALLOWED',
          error: 'El plazo permitido para cancelar esta cita ya venció. Contacta directamente a la barbería.',
        };
      }
      return {
        ok: false,
        code: 'MANAGEMENT_LINK_INVALID',
        error: 'No pudimos cancelar la cita. El enlace puede haber expirado o no ser válido.',
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      data: row,
    };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'No pudimos conectar con el servidor para cancelar la cita. Inténtalo de nuevo.',
    };
  }
}
