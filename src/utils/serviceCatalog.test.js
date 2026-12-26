import { describe, expect, it } from 'vitest';
import { getBookableActiveServices, serviceNameKey, validateServiceDetails } from './serviceCatalog';

describe('serviceCatalog', () => {
    const existing = [
        {
            id: 'srv-1',
            name: 'Corte clásico',
            description: 'Tijera y máquina',
            price: 500,
            durationMinutes: 30,
            isActive: true,
        },
        null,
    ];

    it('normaliza acentos, mayúsculas y espacios repetidos en nombres', () => {
        expect(serviceNameKey('  Corte   CLÁSICO ')).toBe('corte clasico');
    });

    it('acepta datos válidos incluyendo precios con hasta 2 decimales', () => {
        const result = validateServiceDetails(
            {
                name: '  Corte   niños  ',
                description: '  Escolar  ',
                price: '350.50',
                durationMinutes: '25',
                isActive: true,
            },
            existing
        );
        expect(result.valid).toBe(true);
        expect(result.service).toEqual({
            name: 'Corte niños',
            description: 'Escolar',
            price: 350.5,
            durationMinutes: 25,
            isActive: true,
        });
    });

    it.each([
        ['nombre vacío', { name: '   ' }, 'name'],
        ['nombre muy corto', { name: 'A' }, 'name'],
        ['nombre sin letras', { name: '1234' }, 'name'],
        ['nombre duplicado con acentos y espacios', { name: '  CORTE   clasico ' }, 'name'],
        ['precio cero', { price: 0 }, 'price'],
        ['precio menor a RD$1', { price: 0.5 }, 'price'],
        ['precio negativo', { price: -100 }, 'price'],
        ['precio mayor a RD$100,000', { price: 100001 }, 'price'],
        ['precio con más de 2 decimales', { price: '350.555' }, 'price'],
        ['precio con notación científica', { price: '1e2' }, 'price'],
        ['precio vacío', { price: '' }, 'price'],
        ['precio NaN', { price: Number.NaN }, 'price'],
        ['duración menor a 5', { durationMinutes: 4 }, 'durationMinutes'],
        ['duración mayor a 240', { durationMinutes: 245 }, 'durationMinutes'],
        ['duración decimal', { durationMinutes: '30.5' }, 'durationMinutes'],
        ['duración vacía', { durationMinutes: '' }, 'durationMinutes'],
        ['estado no booleano', { isActive: 'true' }, 'isActive'],
        ['descripción no texto', { description: 42 }, 'description'],
    ])('rechaza servicio inválido: %s', (_label, override, field) => {
        const result = validateServiceDetails(
            {
                name: 'Barba premium',
                description: '',
                price: 300,
                durationMinutes: 20,
                isActive: true,
                ...override,
            },
            existing
        );
        expect(result.valid).toBe(false);
        expect(result.service).toBeNull();
        expect(result.errors[field]).toBeTruthy();
    });

    it('permite conservar el mismo nombre al editar el propio servicio', () => {
        const result = validateServiceDetails(
            { name: 'Corte clásico', price: 550, durationMinutes: 35, isActive: true },
            existing,
            'srv-1'
        );
        expect(result.valid).toBe(true);
    });

    it('getBookableActiveServices excluye inactivos, corruptos y con IDs duplicados', () => {
        const services = [
            { id: 'ok', name: 'Corte', price: 500, durationMinutes: 30, isActive: true },
            { id: 'inactive', name: 'Barba', price: 300, durationMinutes: 20, isActive: false },
            { id: 'dup', name: 'Dup 1', price: 300, durationMinutes: 20, isActive: true },
            { id: 'dup', name: 'Dup 2', price: 400, durationMinutes: 25, isActive: true },
            { id: 'bad-price', name: 'Malo', price: -5, durationMinutes: 20, isActive: true },
            { id: 'bad-dur', name: 'Sin tiempo', price: 200, durationMinutes: 0, isActive: true },
            { id: '   ', name: 'Sin ID', price: 200, durationMinutes: 20, isActive: true },
            { id: 'bad-name', name: '   ', price: 200, durationMinutes: 20, isActive: true },
            null,
        ];
        expect(getBookableActiveServices(services).map((item) => item.id)).toEqual(['ok']);
    });
});
