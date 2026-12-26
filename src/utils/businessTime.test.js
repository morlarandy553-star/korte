import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { addCivilDays, formatCivilDate, getBusinessTime, getTodayISO, isValidISODate } from './businessTime';

const timeModule = new URL('./businessTime.js', import.meta.url).href;
const availabilityModule = new URL('./availability.js', import.meta.url).href;

describe('Reloj operativo de Santo Domingo', () => {
    it.each([
        ['2027-01-01T03:59:59.999Z', '2026-12-31', 86_399_999],
        ['2027-01-01T04:00:00.000Z', '2027-01-01', 0],
        ['2027-02-01T03:59:59.999Z', '2027-01-31', 86_399_999],
        ['2027-02-01T04:00:00.000Z', '2027-02-01', 0],
    ])('proyecta el instante %s sobre su fecha civil y hora operativa', (stamp, dateISO, millisecondsOfDay) => {
        expect(getBusinessTime(new Date(stamp))).toEqual({ dateISO, millisecondsOfDay });
    });

    it('suma días civiles, valida bisiestos y formatea sin mover la fecha', () => {
        expect(addCivilDays('2026-12-31', 1)).toBe('2027-01-01');
        expect(addCivilDays('2027-01-01', -6)).toBe('2026-12-26');
        expect(addCivilDays('2028-02-28', 1)).toBe('2028-02-29');
        expect(isValidISODate('2027-02-29')).toBe(false);
        expect(formatCivilDate('2027-01-01', { weekday: 'long' })).toBe('viernes');
        expect(getTodayISO(new Date('2027-01-01T03:30:00Z'), 'UTC')).toBe('2027-01-01');
    });

    it.each([
        ['America/Puerto_Rico', 240], ['America/Santo_Domingo', 240], ['UTC', 0], ['Europe/Madrid', -60],
    ])('mantiene la misma disponibilidad y los mismos límites con un proceso en %s', (deviceZone, offset) => {
        const script = `
            import { compareBusinessTime, getBusinessTime, getTodayISO } from ${JSON.stringify(timeModule)};
            import { getAvailableSlots, validateAppointmentSlot, validateNewBlock, WEEKDAY_KEYS } from ${JSON.stringify(availabilityModule)};
            const dateISO = '2027-01-01';
            const schedule = WEEKDAY_KEYS.map((key) => ({
                key, label: key, isOpen: true, openTime: '00:00', closeTime: '20:00',
                breaks: [{ id: key, startTime: '10:30', endTime: '11:00' }],
            }));
            const block = { mode: 'hours', startDate: dateISO, endDate: dateISO, startTime: '11:30', endTime: '12:00' };
            const params = { dateISO, schedule, rules: { slotStepMinutes: 30, minLeadMinutes: 30 }, durationMinutes: 20, blockedDates: [block] };
            const valid = (startTime, stamp, overrides) => validateAppointmentSlot({ ...params, ...overrides, startTime, now: new Date(stamp) }).valid;
            const clock = (stamp) => getBusinessTime(new Date(stamp));
            const slots = getAvailableSlots({ ...params, now: new Date('2027-01-01T13:30:00.000Z') }).slots;
            const dayBlock = { mode: 'full-day', startDate: '2026-12-31', endDate: '2026-12-31' };
            process.stdout.write(JSON.stringify({
                deviceOffset: new Date('2027-01-01T04:00:00Z').getTimezoneOffset(),
                pastDate: valid('12:00', '2027-01-01T04:00:00Z', { dateISO: '2026-12-31' }),
                pastTime: valid('09:00', '2027-01-01T13:00:00.001Z', { rules: { slotStepMinutes: 30 } }),
                exactLead: valid('10:00', '2027-01-01T13:30:00.000Z'),
                shortLead: valid('10:00', '2027-01-01T13:30:00.001Z'),
                midnightExactLead: valid('00:00', '2027-01-01T03:30:00.000Z'),
                midnightShortLead: valid('00:00', '2027-01-01T03:30:00.001Z'),
                availability: ['09:30', '10:00', '10:30', '11:00', '11:30', '12:00'].map((time) => slots.includes(time)),
                startBoundary: ['2027-01-01T03:59:59.999Z', '2027-01-01T04:00:00Z', '2027-01-01T04:00:00.001Z']
                    .map((stamp) => Math.sign(compareBusinessTime(dateISO, 0, clock(stamp)))),
                blockBoundary: ['2027-01-01T03:59:59.999Z', '2027-01-01T04:00:00Z']
                    .map((stamp) => validateNewBlock(dayBlock, [], getTodayISO(new Date(stamp))).valid),
            }));
        `;
        const result = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
            env: { ...process.env, TZ: deviceZone }, encoding: 'utf8', timeout: 10_000,
        });
        expect(JSON.parse(result)).toEqual({
            deviceOffset: offset, pastDate: false, pastTime: false, exactLead: true, shortLead: false,
            midnightExactLead: true, midnightShortLead: false,
            availability: [false, true, false, true, false, true], startBoundary: [1, 0, -1], blockBoundary: [true, false],
        });
    });
});
