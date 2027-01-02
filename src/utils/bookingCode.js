const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function deriveShortBookingCode(id) {
  const raw = typeof id === 'string' ? id.trim() : '';
  if (!raw) return 'KRT-0000';

  // FNV-1a 32-bit hash determinístico sobre el ID completo
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  let suffix = '';
  let value = hash;
  for (let i = 0; i < 4; i += 1) {
    suffix += CODE_ALPHABET[value % CODE_ALPHABET.length];
    value = Math.floor(value / CODE_ALPHABET.length);
  }
  return `KRT-${suffix}`;
}

export function formatBookingCode(appointmentOrId, explicitCode) {
  if (typeof explicitCode === 'string' && explicitCode.trim()) {
    return explicitCode.trim().toUpperCase();
  }
  if (appointmentOrId && typeof appointmentOrId === 'object') {
    const candidate = appointmentOrId.bookingCode ?? appointmentOrId.booking_code;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().toUpperCase();
    }
    return deriveShortBookingCode(appointmentOrId.id);
  }
  return deriveShortBookingCode(appointmentOrId);
}

export function buildVerificationPath(appointmentId) {
  const safeId = typeof appointmentId === 'string' ? encodeURIComponent(appointmentId.trim()) : '';
  return `/citas/verificar/${safeId}`;
}

export function buildVerificationUrl(origin, appointmentId) {
  const safeOrigin = typeof origin === 'string' ? origin.replace(/\/+$/, '') : '';
  return `${safeOrigin}${buildVerificationPath(appointmentId)}`;
}
