import { describe, expect, it } from 'vitest';
import {
    combineSelectedServicesTerms,
    getAppointmentServiceTerms,
    matchesAppointmentServiceTerms,
    resolveServiceSelection,
} from './appointmentService';

describe('combineSelectedServicesTerms (multi-servicio)', () => {
    const cut = {
        id: 'srv-cut',
        name: 'Corte adultos',
        description: 'Degradado con navaja',
        price: 499.99,
        durationMinutes: 30,
    };
    const beard = {
        id: 'srv-beard',
        name: 'Arreglo de barba',
        description: 'Perfilado y toalla tibia',
        price: 200.02,
        durationMinutes: 20,
    };
    const eyebrows = {
        id: 'srv-brows',
        name: 'Cejas',
        description: '',
        price: 100.1,
        durationMinutes: 10,
    };

    it('suma precios exactos en centavos sin errores de punto flotante y acumula durationMinutes', () => {
        const combined = combineSelectedServicesTerms([cut, beard, eyebrows]);
        expect(combined).toEqual({
            serviceId: 'srv-cut+srv-beard+srv-brows',
            serviceIds: ['srv-cut', 'srv-beard', 'srv-brows'],
            serviceName: 'Corte adultos + Arreglo de barba + Cejas',
            serviceDescription: 'Degradado con navaja · Perfilado y toalla tibia',
            price: 800.11,
            durationMinutes: 60,
        });
    });

    it('rechaza arreglos vacíos, servicios inválidos y serviceId duplicados', () => {
        expect(combineSelectedServicesTerms([])).toBeNull();
        expect(combineSelectedServicesTerms(null)).toBeNull();
        expect(combineSelectedServicesTerms([cut, cut])).toBeNull();
        expect(
            combineSelectedServicesTerms([
                getAppointmentServiceTerms(cut),
                { serviceId: 'srv-cut', serviceName: 'Corte adultos', price: 499.99, durationMinutes: 30 },
            ])
        ).toBeNull();
        expect(combineSelectedServicesTerms([cut, { id: 'bad', name: 'Inválido', price: -5, durationMinutes: 15 }])).toBeNull();
    });

    it('compara términos combinados correctamente en matchesAppointmentServiceTerms', () => {
        const initial = combineSelectedServicesTerms([cut, beard]);
        const same = combineSelectedServicesTerms([cut, beard]);
        const changedPrice = combineSelectedServicesTerms([cut, { ...beard, price: 250 }]);

        expect(matchesAppointmentServiceTerms(initial, same)).toBe(true);
        expect(matchesAppointmentServiceTerms(initial, changedPrice)).toBe(false);
    });
});

describe('resolveServiceSelection (exclusión mutua de combos)', () => {
    const catalog = [
        { id: 'srv-adultos', name: 'Corte adultos', price: 500, durationMinutes: 30 },
        { id: 'srv-barba', name: 'Arreglo de barba', price: 300, durationMinutes: 20 },
        { id: 'srv-combo', name: 'Corte + Barba', price: 750, durationMinutes: 45 },
        { id: 'srv-cejas', name: 'Cejas', price: 150, durationMinutes: 10 },
    ];

    it('al tener Corte adultos y marcar Corte + Barba desmarca Corte adultos y deja solo Corte + Barba', () => {
        const res = resolveServiceSelection(['srv-adultos'], 'srv-combo', catalog);
        expect(res.selectedIds).toEqual(['srv-combo']);
        expect(res.replacedIds).toEqual(['srv-adultos']);
        expect(res.message).toContain('Corte adultos');
        expect(res.message).toContain('Corte + Barba');
    });

    it('al tener Corte + Barba y marcar Arreglo de barba reemplaza el combo por Arreglo de barba', () => {
        const res = resolveServiceSelection(['srv-combo'], 'srv-barba', catalog);
        expect(res.selectedIds).toEqual(['srv-barba']);
        expect(res.replacedIds).toEqual(['srv-combo']);
        expect(res.message).toContain('Corte + Barba');
    });

    it('permite combinar Corte adultos + Arreglo de barba + Cejas sin conflicto', () => {
        const step1 = resolveServiceSelection(['srv-adultos'], 'srv-barba', catalog);
        expect(step1.selectedIds).toEqual(['srv-adultos', 'srv-barba']);
        expect(step1.message).toBe('');

        const step2 = resolveServiceSelection(step1.selectedIds, 'srv-cejas', catalog);
        expect(step2.selectedIds).toEqual(['srv-adultos', 'srv-barba', 'srv-cejas']);
        expect(step2.message).toBe('');
    });

    it('respeta metadatos explícitos includesServiceIds y conflictsWith', () => {
        const customCatalog = [
            { id: 'a', name: 'Servicio A', price: 400, durationMinutes: 25 },
            { id: 'b', name: 'Servicio B', price: 300, durationMinutes: 20 },
            { id: 'pkg', name: 'Paquete VIP', price: 650, durationMinutes: 40, isCombo: true, includesServiceIds: ['a', 'b'] },
        ];
        const res = resolveServiceSelection(['a', 'b'], 'pkg', customCatalog);
        expect(res.selectedIds).toEqual(['pkg']);
        expect(res.replacedIds).toEqual(['a', 'b']);
    });
});
