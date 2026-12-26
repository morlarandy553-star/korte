import { describe, expect, it } from 'vitest';
import {
    buildPublicBusinessProfile,
    MAX_SHOP_PHOTOS,
    PUBLIC_MEDIA_CONTRACT,
    sanitizeStoredShop,
    suggestSlugFromName,
    validatePublicImageUrl,
    validateShopPhotos,
    validateShopProfile,
    validateShopSlug,
} from './shopProfile';
import { buildBookingUrl, getBookingPath } from '../constants/routes';

describe('shopProfile - validación de slugs y rutas', () => {
    it('acepta slugs válidos en minúsculas con números y guiones simples', () => {
        expect(validateShopSlug('barberia-el-pana', { required: true })).toMatchObject({
            valid: true,
            slug: 'barberia-el-pana',
        });
        expect(validateShopSlug('korte2026', { required: true })).toMatchObject({
            valid: true,
            slug: 'korte2026',
        });
        expect(validateShopSlug('', { required: false })).toMatchObject({
            valid: true,
            slug: '',
        });
    });

    it.each([
        'Barberia-El-Pana',
        'barberia el pana',
        'barbería-rd',
        '-barberia',
        'barberia-',
        'barberia--rd',
        'ab',
        'a'.repeat(61),
        'reservar',
        'configuracion',
        'admin',
    ])('rechaza slug inválido o reservado: %s', (badSlug) => {
        const result = validateShopSlug(badSlug, { required: true });
        expect(result.valid).toBe(false);
        expect(result.error).toBeTruthy();
    });

    it('sugiere un slug normalizado a partir del nombre comercial', () => {
        expect(suggestSlugFromName('Barbería El Pana #1!')).toBe('barberia-el-pana-1');
        expect(suggestSlugFromName('Configuración')).toBe('');
        expect(suggestSlugFromName('  ')).toBe('');
    });

    it('construye rutas y URLs personalizadas con fallback compatible a /reservar', () => {
        expect(getBookingPath('mi-barberia')).toBe('/reservar/mi-barberia');
        expect(getBookingPath('')).toBe('/reservar');
        expect(getBookingPath('INVALIDO')).toBe('/reservar');
        expect(buildBookingUrl('https://korte.do/', 'mi-barberia')).toBe('https://korte.do/reservar/mi-barberia');
        expect(buildBookingUrl('https://korte.do', '')).toBe('https://korte.do/reservar');
    });
});

describe('shopProfile - URLs de imágenes y contrato de almacenamiento', () => {
    it('acepta URLs https/http y rechaza data:, blob: y protocolos no seguros', () => {
        expect(validatePublicImageUrl('https://cdn.ejemplo.com/logo.png').valid).toBe(true);
        expect(validatePublicImageUrl('http://localhost:5173/logo.png').valid).toBe(true);
        expect(validatePublicImageUrl('data:image/png;base64,iVBORw0KGgo=').code).toBe('UNSUPPORTED_LOCAL_FILE');
        expect(validatePublicImageUrl('blob:https://korte.do/1234').code).toBe('UNSUPPORTED_LOCAL_FILE');
        expect(validatePublicImageUrl('javascript:alert(1)').valid).toBe(false);
        expect(validatePublicImageUrl('https://user:pass@ejemplo.com/logo.png').valid).toBe(false);
    });

    it('valida galería con límite máximo, sin duplicados y sin data: URLs', () => {
        const validPhotos = [
            { url: 'https://cdn.ejemplo.com/1.jpg', alt: 'Interior' },
            { url: 'https://cdn.ejemplo.com/2.jpg', alt: 'Sillas' },
        ];
        expect(validateShopPhotos(validPhotos)).toMatchObject({
            valid: true,
            photos: [
                { url: 'https://cdn.ejemplo.com/1.jpg', alt: 'Interior', storagePath: null },
                { url: 'https://cdn.ejemplo.com/2.jpg', alt: 'Sillas', storagePath: null },
            ],
        });

        expect(validateShopPhotos([
            { url: 'https://cdn.ejemplo.com/1.jpg', alt: 'A' },
            { url: 'https://cdn.ejemplo.com/1.jpg', alt: 'B' },
        ]).valid).toBe(false);

        const tooMany = Array.from({ length: MAX_SHOP_PHOTOS + 1 }, (_, i) => ({
            url: `https://cdn.ejemplo.com/${i}.jpg`,
            alt: '',
        }));
        expect(validateShopPhotos(tooMany).valid).toBe(false);
        expect(validateShopPhotos([{ url: 'data:image/jpeg;base64,abc', alt: '' }]).valid).toBe(false);
    });

    it('expone el contrato de rutas para Supabase Storage', () => {
        expect(PUBLIC_MEDIA_CONTRACT.bucket).toBe('shop-media');
        expect(PUBLIC_MEDIA_CONTRACT.localModePolicy).toBe('url-only-no-binary-in-localstorage');
        expect(PUBLIC_MEDIA_CONTRACT.buildStoragePath('biz_1', 'logo', 'PNG')).toBe(
            'businesses/biz_1/logo/png'
        );
    });
});

describe('shopProfile - validación de perfil y conservación de slug', () => {
    it('valida y normaliza campos válidos del perfil comercial', () => {
        const result = validateShopProfile({
            name: '  Barbería Santo Domingo  ',
            description: 'Cortes clásicos y barba.',
            whatsappPhone: '8095550199',
            address: 'Av. Winston Churchill #10',
            logoUrl: 'https://cdn.ejemplo.com/logo.png',
            photos: [{ url: 'https://cdn.ejemplo.com/local.jpg', alt: 'Fachada' }],
            slug: 'barberia-santo-domingo',
        });

        expect(result.valid).toBe(true);
        expect(result.profile).toEqual({
            name: 'Barbería Santo Domingo',
            slug: 'barberia-santo-domingo',
            description: 'Cortes clásicos y barba.',
            logoUrl: 'https://cdn.ejemplo.com/logo.png',
            photos: [{ url: 'https://cdn.ejemplo.com/local.jpg', alt: 'Fachada', storagePath: null }],
            whatsappPhone: '+18095550199',
            address: 'Av. Winston Churchill #10',
        });
    });

    it('conserva el slug publicado cuando se edita el nombre comercial sin enviar slug', () => {
        const existingShop = {
            name: 'Nombre Anterior',
            slug: 'enlace-publicado',
            description: 'Desc',
            logoUrl: '',
            photos: [],
            whatsappPhone: '+18095550100',
            address: 'RD',
        };

        const result = validateShopProfile({ name: 'Nombre Completamente Nuevo' }, { existingShop });
        expect(result.valid).toBe(true);
        expect(result.profile.name).toBe('Nombre Completamente Nuevo');
        expect(result.profile.slug).toBe('enlace-publicado');
    });

    it('no inventa slug para estados heredados que incluyen shop sin campo slug', () => {
        const legacy = sanitizeStoredShop(
            { name: 'Mi Barbería Antigua', whatsappPhone: '+18095550123' },
            { isShopPresent: true }
        );
        expect(legacy.slug).toBe('');
        expect(legacy.name).toBe('Mi Barbería Antigua');
    });

    it('construye una proyección pública que excluye información privada y servicios inactivos', () => {
        const profile = buildPublicBusinessProfile({
            shop: {
                name: 'Korte RD',
                slug: 'korte-rd',
                description: 'Barbería profesional',
                whatsappPhone: '8095550100',
                address: 'Santo Domingo',
                logoUrl: 'https://cdn.ejemplo.com/logo.png',
                photos: [
                    { url: 'https://cdn.ejemplo.com/foto.jpg', alt: 'Área principal' },
                    { url: 'data:image/png;base64,pesado', alt: 'Bloqueada' },
                ],
                ownerId: 'secret-owner-id',
                bankAccounts: [{ number: '999-SECRET' }],
                internalNotes: 'nota administrativa secreta',
            },
            services: [
                { id: 'act-1', name: 'Corte', description: 'Fade', price: 500, durationMinutes: 30, isActive: true, internalCost: 120 },
                { id: 'ina-1', name: 'Inactivo', description: '', price: 900, durationMinutes: 60, isActive: false },
                { id: 'bad-1', name: 'Inválido', description: '', price: -5, durationMinutes: 30, isActive: true },
            ],
            schedule: [
                {
                    key: 'monday',
                    label: 'Lunes',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '19:00',
                    breaks: [{ id: 'b1', startTime: '12:00', endTime: '13:00', label: 'Cita médica privada' }],
                },
            ],
            rules: {
                isEmergencyPaused: false,
                emergencyNote: '',
                bufferMinutes: 15,
                minLeadMinutes: 60,
            },
        });

        expect(profile.services).toEqual([
            { id: 'act-1', name: 'Corte', description: 'Fade', price: 500, durationMinutes: 30 },
        ]);
        expect(profile.photos).toEqual([
            { url: 'https://cdn.ejemplo.com/foto.jpg', alt: 'Área principal' },
        ]);
        expect(profile.schedule[0].breaks).toEqual([{ startTime: '12:00', endTime: '13:00' }]);
        expect(profile.timeZone).toBe('America/Santo_Domingo');

        const serialized = JSON.stringify(profile);
        expect(serialized).not.toContain('secret-owner-id');
        expect(serialized).not.toContain('999-SECRET');
        expect(serialized).not.toContain('nota administrativa secreta');
        expect(serialized).not.toContain('internalCost');
        expect(serialized).not.toContain('Inactivo');
        expect(serialized).not.toContain('Inválido');
        expect(serialized).not.toContain('Cita médica privada');
        expect(serialized).not.toContain('bufferMinutes');
        expect(serialized).not.toContain('pesado');
    });
});
