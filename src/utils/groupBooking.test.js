import { describe, expect, it } from 'vitest';
import {
    FAMILY_BUFFER_MODES,
    getAvailableGroupSlots,
    getAvailableSlots,
    validateGroupAppointmentSlots,
} from './availability';
import {
    buildGroupBookingSummary,
    formatGroupBadge,
    isGroupAppointment,
    sumPricesExact,
    toPublicAvailabilityMessage,
    validatePublicGroupBookingInput,
} from './groupBooking';
import { buildPublicBusinessProfile } from './shopProfile';
import { PUBLIC_BUSINESS_SELECT_COLUMNS } from '../lib/supabase/publicBusinessContract';

const baseWeek = [
    {
        key: 'monday',
        label: 'Lunes',
        isOpen: true,
        openTime: '09:00',
        closeTime: '13:00',
        breaks: [{ id: 'b1', startTime: '11:00', endTime: '11:30', label: 'Cita personal privada' }],
    },
    { key: 'tuesday', label: 'Martes', isOpen: true, openTime: '09:00', closeTime: '13:00', breaks: [] },
    { key: 'wednesday', label: 'Miércoles', isOpen: true, openTime: '09:00', closeTime: '13:00', breaks: [] },
    { key: 'thursday', label: 'Jueves', isOpen: true, openTime: '09:00', closeTime: '13:00', breaks: [] },
    { key: 'friday', label: 'Viernes', isOpen: true, openTime: '09:00', closeTime: '13:00', breaks: [] },
    { key: 'saturday', label: 'Sábado', isOpen: false, openTime: '09:00', closeTime: '13:00', breaks: [] },
    { key: 'sunday', label: 'Domingo', isOpen: false, openTime: '09:00', closeTime: '13:00', breaks: [] },
];

const MONDAY = '2027-01-04';
const TUESDAY = '2027-01-05';
const NOW = new Date('2027-01-03T12:00:00-04:00');
const { AFTER_GROUP, BETWEEN_MEMBERS } = FAMILY_BUFFER_MODES;

describe('disponibilidad consecutiva para reservas familiares (A6.2)', () => {
    it('calcula horarios consecutivos con margen de 0 min y duraciones distintas', () => {
        const result = getAvailableGroupSlots({
            dateISO: MONDAY,
            durations: [30, 20, 45],
            schedule: baseWeek,
            rules: { bufferMinutes: 0, slotStepMinutes: 30, minLeadMinutes: 0 },
            blockedDates: [],
            appointments: [],
            now: NOW,
        });

        expect(result.slots.map((s) => s.startTime)).toEqual(['09:00']);
        expect(result.slots[0].items).toEqual([
            { index: 0, startTime: '09:00', endTime: '09:30', durationMinutes: 30 },
            { index: 1, startTime: '09:30', endTime: '09:50', durationMinutes: 20 },
            { index: 2, startTime: '09:50', endTime: '10:35', durationMinutes: 45 },
        ]);
        expect(result.slots[0].endTime).toBe('10:35');
        expect(result.slots[0].totalSpanMinutes).toBe(95);
    });

    it('ignora un ajuste anterior de margen entre integrantes', () => {
        const result = getAvailableGroupSlots({
            dateISO: MONDAY,
            durations: [30, 20, 30],
            schedule: baseWeek,
            rules: { bufferMinutes: 5, slotStepMinutes: 30, minLeadMinutes: 0, familyBufferMode: BETWEEN_MEMBERS },
            blockedDates: [],
            appointments: [],
            now: NOW,
        });

        expect(result.slots.map((s) => s.startTime)).toEqual(['09:00', '09:30', '11:30']);
        expect(result.slots[0].items).toEqual([
            { index: 0, startTime: '09:00', endTime: '09:30', durationMinutes: 30 },
            { index: 1, startTime: '09:30', endTime: '09:50', durationMinutes: 20 },
            { index: 2, startTime: '09:50', endTime: '10:20', durationMinutes: 30 },
        ]);
    });

    it('rechaza una secuencia cuando un bloqueo cae en el segundo servicio', () => {
        const params = {
            dateISO: MONDAY,
            durations: [30, 20],
            schedule: baseWeek,
            rules: { bufferMinutes: 5, slotStepMinutes: 30, minLeadMinutes: 0, familyBufferMode: BETWEEN_MEMBERS },
            blockedDates: [
                { mode: 'hours', startDate: MONDAY, endDate: MONDAY, startTime: '09:31', endTime: '09:34' },
            ],
            appointments: [],
            now: NOW,
        };

        expect(getAvailableGroupSlots(params).slots.map((slot) => slot.startTime)).not.toContain('09:00');
        expect(validateGroupAppointmentSlots({ ...params, startTime: '09:00' }))
            .toMatchObject({ valid: false, restriction: 'blocked', items: [] });
    });

    it('rechaza duraciones familiares fraccionarias que perderían precisión', () => {
        const params = {
            dateISO: MONDAY,
            durations: [30.5, 20],
            schedule: baseWeek,
            rules: { minLeadMinutes: 0 },
            now: NOW,
        };

        expect(getAvailableGroupSlots(params).slots).toEqual([]);
        expect(validateGroupAppointmentSlots({ ...params, startTime: '09:00' }))
            .toMatchObject({ valid: false, items: [] });
    });

    it.each([15, 20, 30])('mantiene la cuadrícula fija con un intervalo anterior de %i minutos', (slotStepMinutes) => {
        const params = {
            dateISO: TUESDAY,
            durations: [20, 30],
            schedule: baseWeek.map((day) => day.key === 'tuesday' ? { ...day, openTime: '09:15' } : day),
            rules: { slotStepMinutes },
            now: NOW,
        };
        const { slots } = getAvailableGroupSlots(params);
        expect(slots.slice(0, 3).map((slot) => slot.startTime)).toEqual(['09:30', '10:00', '10:30']);
        expect(validateGroupAppointmentSlots({ ...params, startTime: '09:15' }).valid).toBe(false);
        expect(validateGroupAppointmentSlots({ ...params, startTime: '09:30' }))
            .toMatchObject({ valid: true, items: [{ startTime: '09:30' }, { startTime: '09:50' }] });
    });

    it('rechaza horarios que chocan con citas existentes, descansos, bloqueos o que exceden la jornada', () => {
        const appointments = [
            { id: 'ex-1', status: 'confirmed', date: MONDAY, startTime: '10:00', durationMinutes: 30, bufferMinutes: 5 },
        ];
        const blockedDates = [
            { id: 'blk-1', mode: 'hours', startDate: MONDAY, endDate: MONDAY, startTime: '12:00', endTime: '12:30', reason: 'Diligencia médica privada' },
        ];

        const result = getAvailableGroupSlots({
            dateISO: MONDAY,
            durations: [30, 30],
            schedule: baseWeek,
            rules: { bufferMinutes: 5, slotStepMinutes: 30, minLeadMinutes: 0 },
            blockedDates,
            appointments,
            now: NOW,
        });

        expect(result.slots).toEqual([]);

        const directCheck = validateGroupAppointmentSlots({
            dateISO: MONDAY,
            startTime: '09:00',
            durations: [30, 30],
            schedule: baseWeek,
            rules: { bufferMinutes: 5, slotStepMinutes: 30, minLeadMinutes: 0 },
            blockedDates,
            appointments,
            now: NOW,
        });
        expect(directCheck.valid).toBe(false);

        const tooLongForDay = getAvailableGroupSlots({
            dateISO: '2027-01-05',
            durations: [60, 60, 60, 60, 30],
            schedule: baseWeek,
            rules: { bufferMinutes: 0, slotStepMinutes: 30, minLeadMinutes: 0 },
            blockedDates: [],
            appointments: [],
            now: NOW,
        });
        expect(tooLongForDay.slots).toEqual([]);
    });

    it('permite reservar para 4 y 5 personas cuando caben consecutivamente', () => {
        const forFour = getAvailableGroupSlots({
            dateISO: '2027-01-05',
            durations: [30, 30, 30, 30],
            schedule: baseWeek,
            rules: { bufferMinutes: 0, slotStepMinutes: 30, minLeadMinutes: 0 },
            blockedDates: [],
            appointments: [],
            now: NOW,
        });
        expect(forFour.slots[0].items).toHaveLength(4);
        expect(forFour.slots[0].endTime).toBe('11:00');

        const forFive = getAvailableGroupSlots({
            dateISO: '2027-01-05',
            durations: [30, 30, 30, 30, 30],
            schedule: baseWeek,
            rules: { bufferMinutes: 5, slotStepMinutes: 30, minLeadMinutes: 0, familyBufferMode: BETWEEN_MEMBERS },
            blockedDates: [],
            appointments: [],
            now: NOW,
        });
        expect(forFive.slots[0].items).toHaveLength(5);
        expect(forFive.slots[0].items[4]).toEqual({
            index: 4,
            startTime: '11:00',
            endTime: '11:30',
            durationMinutes: 30,
        });
    });
});

describe('cuadrícula familiar y márgenes históricos', () => {
    const params = {
        dateISO: TUESDAY, startTime: '10:00', durations: [25, 20], schedule: baseWeek, now: NOW,
    };

    describe.each([AFTER_GROUP, BETWEEN_MEMBERS])('%s', (familyBufferMode) => {
        it.each([
            { count: 2, bufferMinutes: 0, slotStepMinutes: 15 },
            { count: 3, bufferMinutes: 5, slotStepMinutes: 20 },
            { count: 4, bufferMinutes: 10, slotStepMinutes: 25 },
            { count: 5, bufferMinutes: 15, slotStepMinutes: 30 },
        ])('programa $count integrantes consecutivos con ajustes anteriores de $bufferMinutes y $slotStepMinutes', ({
            count, bufferMinutes, slotStepMinutes,
        }) => {
            const durations = [25, 20, 15, 20, 25].slice(0, count);
            const rules = { bufferMinutes, slotStepMinutes, familyBufferMode };
            const { slots } = getAvailableGroupSlots({ ...params, rules, durations });
            const [first, second] = slots;
            expect(first.startTime).toBe('09:00');
            expect(second.startTime).toBe('09:30');
            expect(first.items[1].startTime).toBe('09:25');
            expect(first.items.map((item) => item.durationMinutes)).toEqual(durations);
            expect(first.totalSpanMinutes).toBe(durations.reduce((sum, part) => sum + part, 0));
            expect(validateGroupAppointmentSlots({ ...params, rules, durations, startTime: first.startTime }))
                .toMatchObject({ valid: true, items: first.items });
            expect(validateGroupAppointmentSlots({ ...params, rules, durations, startTime: '09:01' }))
                .toMatchObject({ valid: false, items: [] });
        });

        it('protege el margen antes y después del grupo frente a citas externas confirmadas y completadas', () => {
            const rules = { bufferMinutes: 5, slotStepMinutes: 15, familyBufferMode };
            const before = { date: TUESDAY, startTime: '09:30', durationMinutes: 25, status: 'completed', bufferMinutes: 5 };
            const after = { date: TUESDAY, startTime: '10:50', durationMinutes: 20, status: 'confirmed', bufferMinutes: 5 };
            const result = validateGroupAppointmentSlots({ ...params, rules, appointments: [before, after] });
            expect(result).toMatchObject({
                valid: true,
                items: [
                    { startTime: '10:00', endTime: '10:25' },
                    { startTime: '10:25', endTime: '10:45' },
                ],
            });
            expect(validateGroupAppointmentSlots({
                ...params, rules, appointments: [{ ...before, durationMinutes: 26 }, after],
            })).toMatchObject({ valid: false, restriction: 'buffer', items: [] });
            expect(validateGroupAppointmentSlots({
                ...params, rules, appointments: [before, { ...after, startTime: '10:49' }],
            })).toMatchObject({ valid: false, restriction: 'buffer', items: [] });
            expect(validateGroupAppointmentSlots({
                ...params, rules, appointments: [{ ...after, startTime: '10:40' }],
            })).toMatchObject({ valid: false, restriction: 'appointment', items: [] });

            const appointments = result.items.map((item) => ({ ...item, date: TUESDAY, status: 'confirmed' }));
            const slotAfter = getAvailableSlots({ ...params, rules, durationMinutes: 20, appointments })
                .slots.find((time) => time >= '10:45');
            expect(slotAfter).toBe('11:00');
        });
    });

    it('conserva los límites de jornada, descansos, bloqueos, pausa y anticipación', () => {
        const rules = { bufferMinutes: 5, slotStepMinutes: 15 };
        expect(validateGroupAppointmentSlots({ ...params, rules }).items[1])
            .toMatchObject({ startTime: '10:25', endTime: '10:45' });
        expect(validateGroupAppointmentSlots({ ...params, rules, dateISO: MONDAY, startTime: '10:30' }))
            .toMatchObject({ valid: false, restriction: 'break', items: [] });
        expect(validateGroupAppointmentSlots({
            ...params, rules,
            blockedDates: [{ mode: 'hours', startDate: TUESDAY, endDate: TUESDAY, startTime: '10:25', endTime: '10:30' }],
        })).toMatchObject({ valid: false, restriction: 'blocked', items: [] });
        expect(validateGroupAppointmentSlots({ ...params, rules, startTime: '12:30' }))
            .toMatchObject({ valid: false, items: [] });
        expect(getAvailableGroupSlots({ ...params, rules: { ...rules, isEmergencyPaused: true } }).slots).toEqual([]);
        expect(validateGroupAppointmentSlots({
            ...params, rules: { ...rules, minLeadMinutes: 30 }, now: new Date('2027-01-05T09:31:00-04:00'),
        })).toMatchObject({ valid: false, items: [] });
    });
});

describe('utilidades y privacidad de reservas familiares (A6.2)', () => {
    const validMember = (name) => ({
        clientName: name,
        serviceId: 'srv-1',
        serviceName: 'Corte',
        serviceDescription: '',
        price: 500,
        durationMinutes: 30,
    });

    it('rechaza solicitudes con más de 5 personas o sin destinatarios', () => {
        expect(validatePublicGroupBookingInput({
            members: [],
            clientPhone: '8095550100',
        })).toMatchObject({ valid: false, code: 'GROUP_SIZE_INVALID' });

        expect(validatePublicGroupBookingInput({
            members: [1, 2, 3, 4, 5, 6].map((n) => validMember(`Persona ${n}`)),
            clientPhone: '8095550100',
        })).toMatchObject({ valid: false, code: 'GROUP_SIZE_EXCEEDED' });
    });

    it('rechaza al grupo completo cuando falta un destinatario', () => {
        const members = Array(2);
        members[1] = validMember('Ana');
        expect(validatePublicGroupBookingInput({ members, clientPhone: '8095550100' }))
            .toMatchObject({ valid: false, members: [], memberErrors: [{ name: expect.any(String) }, {}] });
    });

    it('suma precios en centavos exactos y formatea insignias discretas de grupo', () => {
        expect(sumPricesExact([{ price: 0.1 }, { price: 0.2 }, { price: 500 }])).toBe(500.3);
        expect(buildGroupBookingSummary([
            { startTime: '09:00', endTime: '09:30', durationMinutes: 30, price: 500 },
            { startTime: '09:35', endTime: '10:05', durationMinutes: 30, price: 350.5 },
        ])).toEqual({
            groupSize: 2,
            totalDurationMinutes: 60,
            startTime: '09:00',
            endTime: '10:05',
            totalPrice: 850.5,
        });

        expect(isGroupAppointment({ bookingGroupId: 'g1', bookingGroupSize: 3, bookingGroupIndex: 2 })).toBe(true);
        expect(formatGroupBadge({ bookingGroupId: 'g1', bookingGroupSize: 3, bookingGroupIndex: 2 })).toBe('Grupo 2/3');
        expect(formatGroupBadge({ id: 'single' })).toBe('');
    });

    it('excluye emergencyNote del contrato y del perfil público y sanitiza mensajes de disponibilidad', () => {
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).not.toContain('emergency_note');
        expect(PUBLIC_BUSINESS_SELECT_COLUMNS).toContain('public_pause_message');

        const profile = buildPublicBusinessProfile({
            shop: { name: 'Korte', slug: 'korte-rd', whatsappPhone: '8095550100' },
            services: [],
            schedule: [],
            rules: {
                isEmergencyPaused: true,
                emergencyNote: 'Nota médica privada del barbero',
            },
        });
        expect(profile.rules).toEqual({ isEmergencyPaused: true });
        expect(JSON.stringify(profile)).not.toContain('Nota médica privada del barbero');

        expect(toPublicAvailabilityMessage({ reason: 'Agenda pausada temporalmente: Nota médica privada' }))
            .toBe('En este momento no estamos recibiendo reservas en línea. Escríbenos por WhatsApp.');
        expect(toPublicAvailabilityMessage({ reason: 'Día no disponible (Reunión privada).' }))
            .toBe('Este día no está disponible para reservas en línea.');
        expect(toPublicAvailabilityMessage({ reason: 'Choca con la cita de Juan Secreto (10:00)' }))
            .not.toContain('Juan Secreto');
    });
});
