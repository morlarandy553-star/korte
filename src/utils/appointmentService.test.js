import { describe, expect, it } from 'vitest';
import {
    combineSelectedServicesTerms,
    getAppointmentServiceTerms,
    matchesAppointmentServiceTerms,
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
