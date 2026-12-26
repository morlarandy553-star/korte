import { getBookableActiveServices } from './serviceCatalog.js';
import { isHistoryRecord } from './appointmentHistory.js';
import { BUSINESS_TIME_LABEL, BUSINESS_TIME_ZONE } from './businessTime.js';
import { buildWhatsappUrl, normalizePhoneToE164, validatePhoneInput } from './phone.js';

export const SHOP_NAME_MIN_LENGTH = 2;
export const SHOP_NAME_MAX_LENGTH = 80;
export const SHOP_DESCRIPTION_MAX_LENGTH = 500;
export const SHOP_ADDRESS_MAX_LENGTH = 160;
export const SHOP_SLUG_MIN_LENGTH = 3;
export const SHOP_SLUG_MAX_LENGTH = 60;
export const MAX_SHOP_PHOTOS = 6;
export const MAX_PHOTO_ALT_LENGTH = 120;
export const MAX_IMAGE_URL_LENGTH = 500;

export const SHOP_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const RESERVED_SLUGS = new Set([
    'reservar',
    'inicio',
    'citas',
    'calendario',
    'clientes',
    'servicios',
    'horarios',
    'estadisticas',
    'configuracion',
    'sistema-diseno',
    'admin',
    'api',
    'auth',
    'login',
    'logout',
    'supabase',
    'app',
    'panel',
    'perfil',
    'nuevo',
    'nueva',
    'demo',
    'ayuda',
    'soporte',
]);

export const DEFAULT_SHOP_PROFILE = {
    name: 'Korte Barbería',
    slug: 'korte-barberia',
    description: '',
    logoUrl: '',
    photos: [],
    whatsappPhone: '+18095550100',
    address: 'República Dominicana',
};

/**
 * Contrato de almacenamiento de imágenes preparado para Supabase Storage.
 * En modo local (localStorage) no se persisten archivos binarios ni URLs data:/blob:.
 */
export const PUBLIC_MEDIA_CONTRACT = {
    bucket: 'shop-media',
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxFileSizeBytes: 2 * 1024 * 1024,
    maxPhotos: MAX_SHOP_PHOTOS,
    localModePolicy: 'url-only-no-binary-in-localstorage',
    buildStoragePath(businessId, kind, fileExtension) {
        const safeBusinessId = String(businessId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
        const safeKind = kind === 'logo' ? 'logo' : 'gallery';
        const safeExt = String(fileExtension || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!safeBusinessId || !safeExt) return null;
        return `businesses/${safeBusinessId}/${safeKind}/${safeExt}`;
    },
};

function cleanSingleLine(value) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function cleanMultiLine(value) {
    return typeof value === 'string'
        ? value.replace(/\r\n/g, '\n').trim()
        : '';
}

/**
 * Genera una sugerencia de identificador público a partir del nombre comercial.
 * Nunca se debe aplicar automáticamente sobre un slug ya publicado al editar el nombre.
 */
export function suggestSlugFromName(name) {
    if (typeof name !== 'string') return '';
    const slug = name
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, SHOP_SLUG_MAX_LENGTH)
        .replace(/-+$/g, '');

    if (slug.length < SHOP_SLUG_MIN_LENGTH || RESERVED_SLUGS.has(slug)) {
        return '';
    }
    return slug;
}

/**
 * Valida el formato de un identificador público (slug).
 * Es estricto para rutas públicas: no convierte mayúsculas ni elimina acentos silenciosamente.
 */
export function validateShopSlug(rawSlug, { required = false } = {}) {
    if (rawSlug === undefined || rawSlug === null || rawSlug === '') {
        if (required) {
            return {
                valid: false,
                slug: '',
                code: 'INVALID_SLUG',
                error: 'Ingresa un identificador público para tu enlace de reservas.',
            };
        }
        return { valid: true, slug: '', code: null, error: '' };
    }

    if (typeof rawSlug !== 'string') {
        return {
            valid: false,
            slug: '',
            code: 'INVALID_SLUG',
            error: 'El identificador público debe ser texto.',
        };
    }

    if (rawSlug.length === 0) {
        return validateShopSlug('', { required });
    }

    if (rawSlug !== rawSlug.trim() || /\s/.test(rawSlug)) {
        return {
            valid: false,
            slug: '',
            code: 'INVALID_SLUG',
            error: 'El identificador no puede contener espacios. Usa solo letras minúsculas, números y guiones.',
        };
    }

    if (rawSlug.length < SHOP_SLUG_MIN_LENGTH || rawSlug.length > SHOP_SLUG_MAX_LENGTH) {
        return {
            valid: false,
            slug: '',
            code: 'INVALID_SLUG',
            error: `El identificador debe tener entre ${SHOP_SLUG_MIN_LENGTH} y ${SHOP_SLUG_MAX_LENGTH} caracteres.`,
        };
    }

    if (!SHOP_SLUG_REGEX.test(rawSlug)) {
        return {
            valid: false,
            slug: '',
            code: 'INVALID_SLUG',
            error: 'Usa únicamente letras minúsculas sin acentos, números y guiones simples (ej. barberia-el-pana).',
        };
    }

    if (RESERVED_SLUGS.has(rawSlug)) {
        return {
            valid: false,
            slug: '',
            code: 'RESERVED_SLUG',
            error: 'Ese identificador está reservado por Korte. Elige uno distinto para tu barbería.',
        };
    }

    return { valid: true, slug: rawSlug, code: null, error: '' };
}

/**
 * Valida una URL de imagen pública para logo o galería.
 * Rechaza archivos locales embebidos (data:, blob:) para no saturar localStorage.
 */
export function validatePublicImageUrl(rawUrl, { label = 'La imagen', required = false } = {}) {
    if (rawUrl === undefined || rawUrl === null || rawUrl === '') {
        if (required) {
            return {
                valid: false,
                url: '',
                code: 'INVALID_IMAGE_URL',
                error: `${label} requiere una URL válida.`,
            };
        }
        return { valid: true, url: '', code: null, error: '' };
    }

    if (typeof rawUrl !== 'string') {
        return {
            valid: false,
            url: '',
            code: 'INVALID_IMAGE_URL',
            error: `${label} debe ser una URL en texto.`,
        };
    }

    const trimmed = rawUrl.trim();
    if (!trimmed) {
        return validatePublicImageUrl('', { label, required });
    }

    if (/^data:/i.test(trimmed)) {
        return {
            valid: false,
            url: '',
            code: 'UNSUPPORTED_LOCAL_FILE',
            error: 'No se permiten imágenes incrustadas (data:). Usa una URL pública https://; la carga de archivos se habilitará con el almacenamiento en servidor.',
        };
    }

    if (/^blob:/i.test(trimmed)) {
        return {
            valid: false,
            url: '',
            code: 'UNSUPPORTED_LOCAL_FILE',
            error: 'No se permiten enlaces temporales del navegador (blob:). Usa una URL pública https://.',
        };
    }

    if (trimmed.length > MAX_IMAGE_URL_LENGTH) {
        return {
            valid: false,
            url: '',
            code: 'INVALID_IMAGE_URL',
            error: `${label} supera la longitud máxima permitida (${MAX_IMAGE_URL_LENGTH} caracteres).`,
        };
    }

    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return {
            valid: false,
            url: '',
            code: 'INVALID_IMAGE_URL',
            error: `${label} no tiene una URL válida (usa https://...).`,
        };
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return {
            valid: false,
            url: '',
            code: 'INVALID_IMAGE_URL',
            error: `${label} solo admite enlaces https:// o http://.`,
        };
    }

    if (parsed.username || parsed.password) {
        return {
            valid: false,
            url: '',
            code: 'INVALID_IMAGE_URL',
            error: `${label} no debe incluir credenciales en la URL.`,
        };
    }

    return { valid: true, url: trimmed, code: null, error: '' };
}

export function validateShopPhotos(rawPhotos) {
    if (rawPhotos === undefined || rawPhotos === null) {
        return { valid: true, photos: [], errors: [], error: '' };
    }

    if (!Array.isArray(rawPhotos)) {
        return {
            valid: false,
            photos: [],
            errors: ['La galería de fotografías debe ser una lista.'],
            error: 'La galería de fotografías debe ser una lista.',
        };
    }

    if (rawPhotos.length > MAX_SHOP_PHOTOS) {
        const message = `Puedes configurar hasta ${MAX_SHOP_PHOTOS} fotografías públicas.`;
        return {
            valid: false,
            photos: [],
            errors: [message],
            error: message,
        };
    }

    const photos = [];
    const errors = [];
    const seenUrls = new Set();

    rawPhotos.forEach((item, index) => {
        const position = index + 1;
        const candidateUrl = typeof item === 'string' ? item : isHistoryRecord(item) ? item.url : null;
        const candidateAlt = isHistoryRecord(item) ? item.alt : '';
        const storagePath = isHistoryRecord(item) && typeof item.storagePath === 'string'
            ? item.storagePath.trim() || null
            : null;

        const urlCheck = validatePublicImageUrl(candidateUrl, {
            label: `La fotografía ${position}`,
            required: true,
        });
        if (!urlCheck.valid) {
            errors.push(urlCheck.error);
            return;
        }

        if (seenUrls.has(urlCheck.url)) {
            errors.push(`La fotografía ${position} repite una URL ya agregada.`);
            return;
        }

        if (candidateAlt !== undefined && candidateAlt !== null && typeof candidateAlt !== 'string') {
            errors.push(`El texto alternativo de la fotografía ${position} debe ser texto.`);
            return;
        }

        const alt = cleanSingleLine(candidateAlt || '');
        if (alt.length > MAX_PHOTO_ALT_LENGTH) {
            errors.push(`El texto alternativo de la fotografía ${position} no puede superar ${MAX_PHOTO_ALT_LENGTH} caracteres.`);
            return;
        }

        seenUrls.add(urlCheck.url);
        photos.push({
            url: urlCheck.url,
            alt,
            storagePath,
        });
    });

    return {
        valid: errors.length === 0,
        photos: errors.length === 0 ? photos : [],
        errors,
        error: errors[0] || '',
    };
}

/**
 * Valida y normaliza los campos editables del perfil comercial de la barbería.
 * Conserva el slug existente cuando el patch no incluye explícitamente `slug`.
 */
export function validateShopProfile(rawInput, { existingShop = null } = {}) {
    const errors = {};
    if (!isHistoryRecord(rawInput)) {
        return {
            valid: false,
            profile: null,
            code: 'INVALID_SHOP_PROFILE',
            errors: { submit: 'Los datos del perfil no tienen un formato válido.' },
            error: 'Los datos del perfil no tienen un formato válido.',
        };
    }

    const base = isHistoryRecord(existingShop) ? existingShop : {};
    const hasField = (key) => Object.hasOwn(rawInput, key);

    const rawName = hasField('name') ? rawInput.name : base.name;
    const name = cleanSingleLine(rawName);
    if (!name) {
        errors.name = 'Ingresa el nombre comercial de tu barbería.';
    } else if (name.length < SHOP_NAME_MIN_LENGTH) {
        errors.name = `El nombre comercial debe tener al menos ${SHOP_NAME_MIN_LENGTH} caracteres.`;
    } else if (name.length > SHOP_NAME_MAX_LENGTH) {
        errors.name = `El nombre comercial no puede superar ${SHOP_NAME_MAX_LENGTH} caracteres.`;
    }

    const rawDescription = hasField('description') ? rawInput.description : (base.description ?? '');
    let description = '';
    if (rawDescription !== undefined && rawDescription !== null && typeof rawDescription !== 'string') {
        errors.description = 'La descripción debe ser texto.';
    } else {
        description = cleanMultiLine(rawDescription || '');
        if (description.length > SHOP_DESCRIPTION_MAX_LENGTH) {
            errors.description = `La descripción no puede superar ${SHOP_DESCRIPTION_MAX_LENGTH} caracteres.`;
        }
    }

    const rawPhone = hasField('whatsappPhone') ? rawInput.whatsappPhone : base.whatsappPhone;
    const phoneError = validatePhoneInput(rawPhone);
    const normalizedPhone = normalizePhoneToE164(rawPhone);
    if (phoneError || !normalizedPhone) {
        errors.whatsappPhone = phoneError || 'Ingresa un número de contacto público válido.';
    }

    const rawAddress = hasField('address') ? rawInput.address : (base.address ?? '');
    let address = '';
    if (rawAddress !== undefined && rawAddress !== null && typeof rawAddress !== 'string') {
        errors.address = 'La dirección debe ser texto.';
    } else {
        address = cleanSingleLine(rawAddress || '');
        if (address.length > SHOP_ADDRESS_MAX_LENGTH) {
            errors.address = `La dirección no puede superar ${SHOP_ADDRESS_MAX_LENGTH} caracteres.`;
        }
    }

    const rawLogoUrl = hasField('logoUrl') ? rawInput.logoUrl : (base.logoUrl ?? '');
    const logoCheck = validatePublicImageUrl(rawLogoUrl, { label: 'El logo', required: false });
    if (!logoCheck.valid) {
        errors.logoUrl = logoCheck.error;
    }

    const rawPhotos = hasField('photos') ? rawInput.photos : (base.photos ?? []);
    const photosCheck = validateShopPhotos(rawPhotos);
    if (!photosCheck.valid) {
        errors.photos = photosCheck.error;
    }

    // Nunca se modifica un slug publicado de forma automática al editar el nombre comercial.
    let slug = typeof base.slug === 'string' ? base.slug : '';
    if (hasField('slug')) {
        const slugCheck = validateShopSlug(rawInput.slug, { required: false });
        if (!slugCheck.valid) {
            errors.slug = slugCheck.error;
        } else {
            slug = slugCheck.slug;
        }
    }

    const errorKeys = Object.keys(errors);
    const valid = errorKeys.length === 0;

    return {
        valid,
        profile: valid
            ? {
                name,
                slug,
                description,
                logoUrl: logoCheck.url,
                photos: photosCheck.photos,
                whatsappPhone: normalizedPhone,
                address,
            }
            : null,
        code: valid ? null : 'INVALID_SHOP_PROFILE',
        errors,
        error: valid ? '' : errors[errorKeys[0]],
    };
}

/**
 * Normaliza los datos almacenados de la barbería sin inventar un slug publicado
 * para estados heredados que no lo habían configurado.
 */
export function sanitizeStoredShop(rawShop, { isShopPresent = true } = {}) {
    if (!isShopPresent || !isHistoryRecord(rawShop)) {
        return { ...DEFAULT_SHOP_PROFILE, photos: [] };
    }

    const merged = {
        ...DEFAULT_SHOP_PROFILE,
        ...rawShop,
    };

    const hasExplicitSlug = Object.hasOwn(rawShop, 'slug');
    const logoCheck = validatePublicImageUrl(rawShop.logoUrl, { required: false });
    const safePhotos = Array.isArray(rawShop.photos)
        ? rawShop.photos
            .map((item) => {
                const candidateUrl = typeof item === 'string' ? item : isHistoryRecord(item) ? item.url : '';
                const urlCheck = validatePublicImageUrl(candidateUrl, { required: true });
                if (!urlCheck.valid) return null;
                const alt = isHistoryRecord(item) && typeof item.alt === 'string'
                    ? cleanSingleLine(item.alt).slice(0, MAX_PHOTO_ALT_LENGTH)
                    : '';
                const storagePath = isHistoryRecord(item) && typeof item.storagePath === 'string'
                    ? item.storagePath.trim() || null
                    : null;
                return { url: urlCheck.url, alt, storagePath };
            })
            .filter(Boolean)
            .slice(0, MAX_SHOP_PHOTOS)
        : [];

    return {
        name: typeof merged.name === 'string' ? merged.name : DEFAULT_SHOP_PROFILE.name,
        slug: hasExplicitSlug && typeof rawShop.slug === 'string' ? rawShop.slug : '',
        description: typeof rawShop.description === 'string' ? rawShop.description : '',
        logoUrl: logoCheck.valid ? logoCheck.url : '',
        photos: safePhotos,
        whatsappPhone: typeof merged.whatsappPhone === 'string'
            ? merged.whatsappPhone
            : DEFAULT_SHOP_PROFILE.whatsappPhone,
        address: typeof rawShop.address === 'string'
            ? rawShop.address
            : Object.hasOwn(rawShop, 'address') ? '' : DEFAULT_SHOP_PROFILE.address,
    };
}

/**
 * Proyección estricta de datos públicos autorizados para clientes.
 * Excluye explícitamente clientes, citas, notas internas, estadísticas,
 * servicios inactivos/inválidos, razones de bloqueos y etiquetas internas de pausas.
 */
export function buildPublicBusinessProfile({ shop, services, schedule, rules } = {}) {
    const safeShop = isHistoryRecord(shop) ? shop : {};
    const slugCheck = validateShopSlug(safeShop.slug, { required: true });
    const logoCheck = validatePublicImageUrl(safeShop.logoUrl, { required: false });
    const normalizedPhone = normalizePhoneToE164(safeShop.whatsappPhone);
    const whatsappUrl = normalizedPhone ? buildWhatsappUrl(normalizedPhone) : '';

    const photos = Array.isArray(safeShop.photos)
        ? safeShop.photos
            .map((item) => {
                const candidateUrl = typeof item === 'string' ? item : isHistoryRecord(item) ? item.url : '';
                const urlCheck = validatePublicImageUrl(candidateUrl, { required: true });
                if (!urlCheck.valid) return null;
                const alt = isHistoryRecord(item) && typeof item.alt === 'string'
                    ? cleanSingleLine(item.alt).slice(0, MAX_PHOTO_ALT_LENGTH)
                    : '';
                return { url: urlCheck.url, alt };
            })
            .filter(Boolean)
            .slice(0, MAX_SHOP_PHOTOS)
        : [];

    const publicServices = getBookableActiveServices(services).map((srv) => ({
        id: srv.id,
        name: cleanSingleLine(srv.name),
        description: typeof srv.description === 'string' ? srv.description.trim() : '',
        price: Number(srv.price),
        durationMinutes: Number(srv.durationMinutes),
    }));

    const publicSchedule = Array.isArray(schedule)
        ? schedule
            .filter((day) => isHistoryRecord(day) && typeof day.key === 'string' && typeof day.label === 'string')
            .map((day) => ({
                key: day.key,
                label: day.label,
                isOpen: day.isOpen === true,
                openTime: day.isOpen === true && typeof day.openTime === 'string' ? day.openTime : '',
                closeTime: day.isOpen === true && typeof day.closeTime === 'string' ? day.closeTime : '',
                breaks: day.isOpen === true && Array.isArray(day.breaks)
                    ? day.breaks
                        .filter((brk) => isHistoryRecord(brk) && typeof brk.startTime === 'string' && typeof brk.endTime === 'string')
                        .map((brk) => ({
                            startTime: brk.startTime,
                            endTime: brk.endTime,
                        }))
                    : [],
            }))
        : [];

    return {
        name: cleanSingleLine(safeShop.name) || 'Barbería',
        slug: slugCheck.valid ? slugCheck.slug : '',
        description: typeof safeShop.description === 'string' ? cleanMultiLine(safeShop.description) : '',
        logoUrl: logoCheck.valid ? logoCheck.url : '',
        photos,
        address: typeof safeShop.address === 'string' ? cleanSingleLine(safeShop.address) : '',
        publicPhone: normalizedPhone || '',
        whatsappUrl: whatsappUrl !== 'https://wa.me/' ? whatsappUrl : '',
        services: publicServices,
        schedule: publicSchedule,
        rules: {
            isEmergencyPaused: Boolean(rules?.isEmergencyPaused),
        },
        timeZone: BUSINESS_TIME_ZONE,
        timeZoneLabel: BUSINESS_TIME_LABEL,
    };
}
