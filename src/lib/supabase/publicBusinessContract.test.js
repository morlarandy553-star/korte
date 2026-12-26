import { describe, expect, it } from 'vitest';
import {
    createPublicBusinessRepository,
    PUBLIC_BUSINESS_SELECT_COLUMNS,
    PUBLIC_BUSINESS_VIEW,
    resolvePublicBusinessProfile,
    SLUG_UNIQUENESS_CONTRACT,
} from './publicBusinessContract';

const baseShop = {
    name: 'Barbería Central',
    slug: 'barberia-central',
    description: 'Estilo clásico y moderno',
    whatsappPhone: '+18095550111',
    address: 'Calle Principal #12',
    logoUrl: '',
    photos: [],
};

const baseServices = [
    { id: 'srv-1', name: 'Corte', description: 'Fade', price: 500, durationMinutes: 30, isActive: true },
    { id: 'srv-2', name: 'Oculto', description: '', price: 700, durationMinutes: 45, isActive: false },
];

const baseSchedule = [
    { key: 'monday', label: 'Lunes', isOpen: true, openTime: '09:00', closeTime: '18:00', breaks: [] },
];

describe('publicBusinessContract - resolución por slug', () => {
    it('expone metadatos de contrato para la futura integración con Supabase', () => {
        expect(PUBLIC_BUSINESS_VIEW).toBe('public_business_profiles');
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).toContain('slug');
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).not.toContain('clients');
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).not.toContain('appointments');
        expect(SLUG_UNIQUENESS_CONTRACT.normalizedIndex).toContain('UNIQUE INDEX');
    });

    it('resuelve el perfil público cuando el slug coincide y excluye servicios inactivos', () => {
        const result = resolvePublicBusinessProfile({
            slug: 'barberia-central',
            shop: baseShop,
            services: baseServices,
            schedule: baseSchedule,
            rules: { isEmergencyPaused: false },
            integrity: { status: 'healthy' },
        });

        expect(result.status).toBe('ready');
        expect(result.source).toBe('local-demo');
        expect(result.isSharedPersistence).toBe(false);
        expect(result.profile.name).toBe('Barbería Central');
        expect(result.profile.services).toHaveLength(1);
        expect(result.profile.services[0].name).toBe('Corte');
    });

    it('mantiene las políticas y las cuentas administrativas fuera del contrato público', () => {
        const request = { slug: baseShop.slug, shop: baseShop, services: baseServices, schedule: baseSchedule };
        const paymentSettings = {
            policy: { mode: 'required-transfer', proofLeadMinutes: 60, lastMinuteWindowMinutes: 15 },
            bankAccounts: [
                { id: 'active-test', bankName: 'Banco de prueba', accountNumber: '0000123', isActive: true },
                { id: 'inactive-test', bankName: 'Otro banco de prueba', accountNumber: '0000456', isActive: false },
            ],
        };
        const withPayments = resolvePublicBusinessProfile({
            ...request,
            shop: { ...baseShop, paymentSettings },
            rules: { paymentPolicy: paymentSettings.policy },
            paymentSettings,
        });

        expect(withPayments).toEqual(resolvePublicBusinessProfile(request));
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).not.toContain('payment_settings');
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).not.toContain('payment_policy');
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).not.toContain('bank_accounts');
    });

    it('devuelve not-found y no genera un negocio ficticio cuando el slug no existe', () => {
        const result = resolvePublicBusinessProfile({
            slug: 'barberia-inexistente',
            shop: baseShop,
            services: baseServices,
            schedule: baseSchedule,
            rules: { isEmergencyPaused: false },
            integrity: { status: 'healthy' },
        });

        expect(result.status).toBe('not-found');
        expect(result.code).toBe('BUSINESS_NOT_FOUND');
        expect(result.profile).toBeNull();
    });

    it('devuelve invalid-slug cuando el formato del slug es inválido', () => {
        const result = resolvePublicBusinessProfile({
            slug: 'Barberia Invalid!',
            shop: baseShop,
            services: baseServices,
            schedule: baseSchedule,
            rules: { isEmergencyPaused: false },
            integrity: { status: 'healthy' },
        });

        expect(result.status).toBe('invalid-slug');
        expect(result.code).toBe('INVALID_SLUG');
        expect(result.profile).toBeNull();
    });

    it('mantiene compatibilidad con /reservar cuando no se envía slug', () => {
        const result = resolvePublicBusinessProfile({
            slug: undefined,
            shop: { ...baseShop, slug: '' },
            services: baseServices,
            schedule: baseSchedule,
            rules: { isEmergencyPaused: false },
            integrity: { status: 'healthy' },
        });

        expect(result.status).toBe('ready');
        expect(result.profile.name).toBe('Barbería Central');
    });

    it('enmascara detalles internos cuando integrity no está saludable', () => {
        const result = resolvePublicBusinessProfile({
            slug: 'barberia-central',
            shop: baseShop,
            services: baseServices,
            schedule: baseSchedule,
            rules: { isEmergencyPaused: false },
            integrity: { status: 'corrupt', reason: 'detalle interno' },
        });

        expect(result.status).toBe('error');
        expect(result.profile).toBeNull();
        expect(result.message).not.toContain('detalle interno');
    });

    it('provee un contrato de repositorio intercambiable para Supabase', async () => {
        const repo = createPublicBusinessRepository({
            resolveLocal: (slug) => resolvePublicBusinessProfile({
                slug,
                shop: baseShop,
                services: baseServices,
                schedule: baseSchedule,
                rules: {},
                integrity: { status: 'healthy' },
            }),
        });

        expect(repo.mode).toBe('local-demo');
        expect(repo.isSharedPersistence).toBe(false);
        const found = await repo.getBySlug('barberia-central');
        expect(found.status).toBe('ready');
        const missing = await repo.getBySlug('otro-negocio');
        expect(missing.status).toBe('not-found');
    });
});
