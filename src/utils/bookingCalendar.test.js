import { describe, expect, it } from 'vitest';
import { buildBookingCalendar } from './bookingCalendar.js';

const APPOINTMENT = {
    id: 'identificador-interno', date: '2027-01-04', startTime: '19:45',
    serviceName: 'Corte', durationMinutes: 45, status: 'confirmed',
};
const NOW = new Date('2027-01-04T12:34:56.789Z');

function build(appointments = [APPOINTMENT], props = {}) {
    return buildBookingCalendar({ shopName: 'Barbería Korte', appointments, now: NOW, ...props });
}

function unfold(calendar) {
    return calendar.replaceAll('\r\n ', '');
}

describe('calendario de reservas de Korte', () => {
    it('genera iCalendar con inicio y fin de Santo Domingo en UTC, incluso si cambia el día UTC', async () => {
        const calendar = unfold(await build());
        expect(calendar).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
        expect(calendar).toContain('DTSTAMP:20270104T123456Z\r\n');
        expect(calendar).toContain('DTSTART:20270104T234500Z\r\nDTEND:20270105T003000Z\r\n');
        expect(calendar).toContain('SUMMARY:Corte · Barbería Korte\r\n');
        expect(calendar).not.toContain('LOCATION:');
        expect(calendar.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n')).toBe(true);
    });

    it('escapa valores TEXT y pliega líneas a 75 bytes sin partir caracteres Unicode', async () => {
        const serviceName = 'Corte, clásico; barba \\ cejas\r\nATTENDEE:privado\u0000';
        const shopName = 'Á💈'.repeat(40);
        const address = 'Av. A, local 2; bloque B\\C\nSala';
        const calendar = await build([{ ...APPOINTMENT, serviceName }], { shopName, address });
        expect(calendar).toContain('\r\n ');
        expect(calendar.split('\r\n').every((line) => Buffer.byteLength(line, 'utf8') <= 75)).toBe(true);
        const text = unfold(calendar);
        expect(text).toContain(`SUMMARY:Corte\\, clásico\\; barba \\\\ cejas\\nATTENDEE:privado · ${shopName}\r\n`);
        expect(text).toContain('LOCATION:Av. A\\, local 2\\; bloque B\\\\C\\nSala\r\n');
        expect(text).not.toContain('\r\nATTENDEE:');
    });

    it('genera un evento por integrante activo con sus minutos reales', async () => {
        const appointments = [
            { ...APPOINTMENT, startTime: '10:00', durationMinutes: 25 },
            { ...APPOINTMENT, id: 'segundo', startTime: '10:25', durationMinutes: 20, status: 'held' },
            { ...APPOINTMENT, id: 'tercero', status: 'cancelled', serviceName: 'Servicio cancelado' },
            { ...APPOINTMENT, id: 'cuarto', status: 'completed', serviceName: 'Servicio completado' },
        ];
        const calendar = unfold(await build(appointments));
        expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(2);
        expect(new Set(calendar.match(/^UID:.*$/gm)).size).toBe(2);
        expect(calendar).toContain('DTSTART:20270104T140000Z\r\nDTEND:20270104T142500Z');
        expect(calendar).toContain('DTSTART:20270104T142500Z\r\nDTEND:20270104T144500Z');
        expect(calendar).toContain('STATUS:TENTATIVE');
        expect(calendar).not.toMatch(/Servicio cancelado|Servicio completado/);
    });

    it('conserva el UID al reprogramar y deja de exportar una cita cancelada', async () => {
        const original = unfold(await build());
        const moved = unfold(await build([{ ...APPOINTMENT, date: '2027-01-05', startTime: '09:30' }]));
        const uid = original.match(/^UID:([0-9a-f]{64}@korte\.local)$/m);
        expect(uid).not.toBeNull();
        expect(moved).toContain(`${uid[0]}\r\n`);
        expect(moved).toContain('DTSTART:20270105T133000Z\r\nDTEND:20270105T141500Z');
        expect(await build([{ ...APPOINTMENT, status: 'cancelled' }])).toBeNull();
    });

    it('exporta exclusivamente campos públicos e ignora datos personales, bancarios y accesos', async () => {
        const appointment = {
            ...APPOINTMENT,
            clientId: 'ficha-privada', clientName: 'nombre-privado', clientPhone: '+18095551000', notes: 'nota-privada',
            paymentId: 'pago-privado', payment: { bankAccount: 'cuenta-privada' }, managementToken: 'token-privado',
            bookingGroupId: 'grupo-privado', price: 98765,
        };
        const calendar = unfold(await build([appointment], { address: 'Calle pública 42' }));
        expect(calendar).toContain('LOCATION:Calle pública 42\r\n');
        expect(calendar).not.toMatch(/privad|identificador-interno|18095551000|98765/);
    });
});
