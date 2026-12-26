import { buildPublicBusinessProfile, validateShopSlug } from '../../utils/shopProfile.js';

/**
 * Nombre previsto de la vista/consulta pública de solo lectura en Supabase.
 * Debe devolver únicamente columnas autorizadas para clientes, nunca datos privados.
 */
export const PUBLIC_BUSINESS_VIEW = 'public_business_profiles';

/**
 * Columnas públicas explícitas para futuras consultas por slug en Supabase.
 * Nota de privacidad: `emergency_note` es interno y no debe exponerse al público.
 * Si se requiere un aviso de pausa visible para clientes, agregar un campo
 * autorizado explícitamente (`public_pause_message`) o mostrar un mensaje genérico.
 * Las cuentas y políticas de pago se consultarán mediante contratos separados,
 * con instrucciones vinculadas a una reserva y a su método de pago.
 */
export const PUBLIC_BUSINESS_SELECT_COLUMNS = [
    'slug',
    'name',
    'description',
    'logo_url',
    'photos',
    'address',
    'public_phone',
    'time_zone',
    'is_emergency_paused',
    'public_pause_message',
    'services',
    'weekly_schedule',
];

/**
 * Contrato de unicidad y gobierno de slugs para el backend futuro en Supabase.
 */
export const SLUG_UNIQUENESS_CONTRACT = {
    table: 'businesses',
    column: 'slug',
    normalizedIndex: 'CREATE UNIQUE INDEX businesses_slug_unique_idx ON businesses (lower(slug)) WHERE slug IS NOT NULL AND slug <> \'\';',
    formatRule: 'Solo minúsculas ASCII, dígitos y guiones simples (3-60 caracteres), sin slugs reservados.',
    updatePolicy: 'No cambiar automáticamente un slug publicado al editar el nombre comercial.',
    futureRedirectsTable: 'business_slug_history (opcional para redirigir enlaces antiguos si el barbero cambia su slug).',
};

/**
 * Resuelve el perfil público autorizado en el modo local de demostración.
 * No simula aislamiento real entre negocios ni persistencia compartida.
 */
export function resolvePublicBusinessProfile({
    slug,
    shop,
    services,
    schedule,
    rules,
    integrity,
} = {}) {
    const baseMeta = {
        source: 'local-demo',
        isSharedPersistence: false,
    };

    if (integrity && integrity.status !== 'healthy') {
        return {
            status: 'error',
            code: 'BUSINESS_UNAVAILABLE',
            message: 'Las reservas no están disponibles temporalmente. Escríbenos por WhatsApp para consultar.',
            profile: null,
            ...baseMeta,
        };
    }

    const hasSlugParam = slug !== undefined && slug !== null && String(slug) !== '';
    if (hasSlugParam) {
        const slugCheck = validateShopSlug(slug, { required: true });
        if (!slugCheck.valid) {
            return {
                status: 'invalid-slug',
                code: slugCheck.code || 'INVALID_SLUG',
                message: 'El enlace de reservas no tiene un formato válido.',
                profile: null,
                ...baseMeta,
            };
        }

        const configuredSlugCheck = validateShopSlug(shop?.slug, { required: true });
        if (!configuredSlugCheck.valid || configuredSlugCheck.slug !== slugCheck.slug) {
            return {
                status: 'not-found',
                code: 'BUSINESS_NOT_FOUND',
                message: 'No encontramos una barbería asociada a este enlace de reservas.',
                profile: null,
                ...baseMeta,
            };
        }
    }

    const profile = buildPublicBusinessProfile({ shop, services, schedule, rules });
    return {
        status: 'ready',
        code: null,
        message: '',
        profile,
        ...baseMeta,
    };
}

/**
 * Contrato de repositorio para intercambiar el resolvedor local por Supabase en el futuro.
 * Actualmente no realiza llamadas de red ni consultas a Supabase.
 */
export function createPublicBusinessRepository({ resolveLocal } = {}) {
    return {
        mode: 'local-demo',
        isSharedPersistence: false,
        async getBySlug(slug) {
            if (typeof resolveLocal !== 'function') {
                return {
                    status: 'error',
                    code: 'REPOSITORY_NOT_CONFIGURED',
                    message: 'No pudimos consultar el perfil del negocio en este momento.',
                    profile: null,
                    source: 'local-demo',
                    isSharedPersistence: false,
                };
            }
            return resolveLocal(slug);
        },
    };
}
