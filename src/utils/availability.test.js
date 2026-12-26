import { describe, expect, it } from 'vitest';
import {
    doBlocksOverlap,
    getAvailableSlots,
    getBlocksCoveringDate,
    getDayKeyFromISO,
    getDayScheduleValidationError,
    getTodayISO,
    isValidISODate,
    isValidTime24,
    minutesToTime,
    normalizeBlock,
    normalizeDayBreaks,
    timeToMinutes,
    validateAppointmentSlot,
    validateNewBlock,
    validateDayBreaksStructure,
    validateWeeklySchedule,
    validateAppointmentsForAvailability,
} from './availability.js';

describe('availability utilities', () => {
    describe('validateWeeklySchedule', () => {
        const validWeek = [
            ['monday', 'Lunes', true], ['tuesday', 'Martes', true], ['wednesday', 'Miércoles', true],
            ['thursday', 'Jueves', true], ['friday', 'Viernes', true], ['saturday', 'Sábado', true], ['sunday', 'Domingo', false],
        ].map(([key, label, isOpen]) => ({ key, label, isOpen, openTime: isOpen ? '09:00' : '', closeTime: isOpen ? '18:00' : '', breaks: [] }));

        it('acepta siete días válidos desordenados y los normaliza sin campos legacy', () => {
            const result = validateWeeklySchedule([...validWeek].reverse());
            expect(result.valid).toBe(true);
            expect(result.schedule.map((day) => day.key)).toEqual(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']);
            expect(result.schedule.every((day) => !Object.hasOwn(day, 'hasBreak'))).toBe(true);
        });

        it('rechaza longitud incorrecta, días duplicados, faltantes y desconocidos', () => {
            expect(validateWeeklySchedule(validWeek.slice(1)).valid).toBe(false);
            expect(validateWeeklySchedule([...validWeek.slice(0, 6), validWeek[0]]).valid).toBe(false);
            expect(validateWeeklySchedule(validWeek.map((day, index) => index === 6 ? { ...day, key: 'holiday' } : day)).valid).toBe(false);
        });

        it('valida estructura de días cerrados pero no sus horas semánticas', () => {
            const week = validWeek.map((day) => day.key === 'sunday' ? { ...day, openTime: 'bad', closeTime: '' } : day);
            expect(validateWeeklySchedule(week).valid).toBe(true);
            week[6] = { ...week[6], breaks: null };
            expect(validateWeeklySchedule(week).valid).toBe(false);
        });

        it('migra los campos legacy solo si breaks no es una propiedad propia', () => {
            const week = validWeek.map((day) => day.key === 'monday' ? { ...day, breaks: undefined, hasBreak: true, breakStart: '12:00', breakEnd: '13:00' } : day);
            delete week[0].breaks;
            const result = validateWeeklySchedule(week);
            expect(result.valid).toBe(true);
            expect(result.schedule[0].breaks[0]).toMatchObject({ startTime: '12:00', endTime: '13:00' });
        });
    });

    describe('validateAppointmentsForAvailability', () => {
        it('rechaza citas confirmadas y completadas corruptas sin convertirlas en ausencia de conflicto', () => {
            expect(validateAppointmentsForAvailability([{ status: 'confirmed', date: 'bad', startTime: '10:00', durationMinutes: 30 }]).valid).toBe(false);
            expect(validateAppointmentsForAvailability([{ status: 'completed', date: 'bad' }]).valid).toBe(false);
        });
    });
    describe('isValidISODate', () => {
        it('acepta fechas ISO válidas como 2026-12-14', () => {
            expect(isValidISODate('2026-12-14')).toBe(true);
            expect(isValidISODate('2024-02-29')).toBe(true);
        });

        it('rechaza fechas imposibles en el calendario como 2026-02-30', () => {
            expect(isValidISODate('2026-02-30')).toBe(false);
            expect(isValidISODate('2026-04-31')).toBe(false);
            expect(isValidISODate('2026-13-01')).toBe(false);
            expect(isValidISODate('2026-00-10')).toBe(false);
        });

        it('rechaza formatos incorrectos', () => {
            expect(isValidISODate('')).toBe(false);
            expect(isValidISODate('14-12-2026')).toBe(false);
            expect(isValidISODate('2026/12/14')).toBe(false);
            expect(isValidISODate('2026-12-14T10:00:00Z')).toBe(false);
            expect(isValidISODate('2026-2-4')).toBe(false);
        });

        it('rechaza valores que no sean cadenas', () => {
            expect(isValidISODate(null)).toBe(false);
            expect(isValidISODate(undefined)).toBe(false);
            expect(isValidISODate(20261214)).toBe(false);
            expect(isValidISODate(new Date(2026, 11, 14))).toBe(false);
            expect(isValidISODate({})).toBe(false);
        });
    });

    describe('isValidTime24', () => {
        it('acepta horas válidas en formato 24h como 00:00, 09:30 y 23:59', () => {
            expect(isValidTime24('00:00')).toBe(true);
            expect(isValidTime24('09:30')).toBe(true);
            expect(isValidTime24('23:59')).toBe(true);
        });

        it('rechaza 24:00, 12:60, 9:30 y formatos incorrectos', () => {
            expect(isValidTime24('24:00')).toBe(false);
            expect(isValidTime24('12:60')).toBe(false);
            expect(isValidTime24('9:30')).toBe(false);
            expect(isValidTime24('09:5')).toBe(false);
            expect(isValidTime24('09:30:00')).toBe(false);
            expect(isValidTime24('09:30 AM')).toBe(false);
            expect(isValidTime24('')).toBe(false);
            expect(isValidTime24(null)).toBe(false);
            expect(isValidTime24(930)).toBe(false);
        });
    });

    describe('timeToMinutes', () => {
        it('convierte horas válidas a minutos desde medianoche', () => {
            expect(timeToMinutes('00:00')).toBe(0);
            expect(timeToMinutes('01:30')).toBe(90);
            expect(timeToMinutes('12:45')).toBe(765);
            expect(timeToMinutes('23:59')).toBe(1439);
        });

        it('devuelve null cuando la hora es inválida', () => {
            expect(timeToMinutes('24:00')).toBeNull();
            expect(timeToMinutes('12:60')).toBeNull();
            expect(timeToMinutes('9:30')).toBeNull();
            expect(timeToMinutes('invalida')).toBeNull();
            expect(timeToMinutes('')).toBeNull();
            expect(timeToMinutes(null)).toBeNull();
        });
    });

    describe('minutesToTime', () => {
        it('formatea minutos válidos a HH:MM', () => {
            expect(minutesToTime(0)).toBe('00:00');
            expect(minutesToTime(90)).toBe('01:30');
            expect(minutesToTime(765)).toBe('12:45');
            expect(minutesToTime(1439)).toBe('23:59');
        });

        it('normaliza valores negativos correctamente dentro de 1440 minutos', () => {
            expect(minutesToTime(-1)).toBe('23:59');
            expect(minutesToTime(-90)).toBe('22:30');
            expect(minutesToTime(-1440)).toBe('00:00');
        });

        it('normaliza valores iguales o superiores a 1440 mediante módulo 1440', () => {
            expect(minutesToTime(1440)).toBe('00:00');
            expect(minutesToTime(1530)).toBe('01:30');
            expect(minutesToTime(2880)).toBe('00:00');
        });

        it('devuelve una cadena vacía para valores no finitos', () => {
            expect(minutesToTime(Number.NaN)).toBe('');
            expect(minutesToTime(Number.POSITIVE_INFINITY)).toBe('');
            expect(minutesToTime(Number.NEGATIVE_INFINITY)).toBe('');
            expect(minutesToTime('90')).toBe('');
            expect(minutesToTime(null)).toBe('');
            expect(minutesToTime(undefined)).toBe('');
        });
    });

    describe('getTodayISO', () => {
        it('devuelve la fecha local YYYY-MM-DD de la instancia Date proporcionada sin depender del reloj del sistema', () => {
            const mondayDec14 = new Date('2026-12-14T23:59:59-04:00');
            const janFirst = new Date('2026-01-01T00:00:00-04:00');
            const leapDay = new Date('2024-02-29T12:30:00-04:00');

            expect(getTodayISO(mondayDec14)).toBe('2026-12-14');
            expect(getTodayISO(janFirst)).toBe('2026-01-01');
            expect(getTodayISO(leapDay)).toBe('2024-02-29');
        });
    });

    describe('getDayKeyFromISO', () => {
        it('devuelve el día correcto de la semana para fechas ISO conocidas', () => {
            expect(getDayKeyFromISO('2026-12-13')).toBe('sunday');
            expect(getDayKeyFromISO('2026-12-14')).toBe('monday');
            expect(getDayKeyFromISO('2026-12-15')).toBe('tuesday');
            expect(getDayKeyFromISO('2026-12-16')).toBe('wednesday');
            expect(getDayKeyFromISO('2026-12-17')).toBe('thursday');
            expect(getDayKeyFromISO('2026-12-18')).toBe('friday');
            expect(getDayKeyFromISO('2026-12-19')).toBe('saturday');
        });

        it('devuelve null cuando recibe una fecha inválida', () => {
            expect(getDayKeyFromISO('2026-02-30')).toBeNull();
            expect(getDayKeyFromISO('14-12-2026')).toBeNull();
            expect(getDayKeyFromISO('')).toBeNull();
            expect(getDayKeyFromISO(null)).toBeNull();
        });
    });

    describe('normalizeDayBreaks', () => {
        it('normaliza el formato moderno breaks[] asignando ids por defecto y preservando etiquetas', () => {
            const result = normalizeDayBreaks({
                key: 'monday',
                isOpen: true,
                breaks: [
                    { id: 'brk-lunch', startTime: '12:30', endTime: '13:30', label: 'Almuerzo' },
                    { startTime: '16:00', endTime: '16:15' },
                ],
            });

            expect(result).toEqual([
                { id: 'brk-lunch', startTime: '12:30', endTime: '13:30', label: 'Almuerzo' },
                { id: 'monday-break-2', startTime: '16:00', endTime: '16:15', label: '' },
            ]);
        });

        it('mantiene compatibilidad con el formato heredado hasBreak, breakStart y breakEnd', () => {
            const result = normalizeDayBreaks({
                key: 'tuesday',
                isOpen: true,
                hasBreak: true,
                breakStart: '13:00',
                breakEnd: '14:00',
            });

            expect(result).toEqual([
                {
                    id: 'tuesday-break-1',
                    startTime: '13:00',
                    endTime: '14:00',
                    label: '',
                },
            ]);
        });

        it('conserva los descansos cuando el día está cerrado', () => {
            const result = normalizeDayBreaks({
                key: 'sunday',
                isOpen: false,
                breaks: [
                    { id: 'sun-1', startTime: '12:00', endTime: '13:00', label: 'Comida' },
                ],
            });

            expect(result).toEqual([
                { id: 'sun-1', startTime: '12:00', endTime: '13:00', label: 'Comida' },
            ]);
        });

        it('garantiza identificadores unicos ante ids duplicados o vacios y recorta espacios en etiquetas', () => {
            const result = normalizeDayBreaks({
                key: 'wednesday',
                isOpen: true,
                breaks: [
                    { id: 'dup-id', startTime: '11:00', endTime: '11:30', label: '  Cafe  ' },
                    { id: 'dup-id', startTime: '14:00', endTime: '14:30', label: '  Almuerzo tardio ' },
                    { id: '   ', startTime: '17:00', endTime: '17:15', label: '   ' },
                ],
            });

            expect(result).toEqual([
                { id: 'dup-id', startTime: '11:00', endTime: '11:30', label: 'Cafe' },
                { id: 'dup-id-2', startTime: '14:00', endTime: '14:30', label: 'Almuerzo tardio' },
                { id: 'wednesday-break-3', startTime: '17:00', endTime: '17:15', label: '' },
            ]);
        });

        it('preserva un id posterior cuando un descanso anterior sin id colisionaria con el nombre generado', () => {
            const result = normalizeDayBreaks({
                key: 'monday',
                isOpen: true,
                breaks: [
                    { startTime: '10:00', endTime: '10:15', label: 'Nuevo' },
                    { id: 'monday-break-1', startTime: '12:30', endTime: '13:30', label: 'Almuerzo' },
                ],
            });

            expect(result).toEqual([
                { id: 'monday-break-1-2', startTime: '10:00', endTime: '10:15', label: 'Nuevo' },
                { id: 'monday-break-1', startTime: '12:30', endTime: '13:30', label: 'Almuerzo' },
            ]);
        });

        it('da prioridad absoluta a breaks: [] aunque existan propiedades heredadas residuales', () => {
            const result = normalizeDayBreaks({
                key: 'thursday',
                isOpen: true,
                breaks: [],
                hasBreak: true,
                breakStart: '12:00',
                breakEnd: '13:00',
            });

            expect(result).toEqual([]);
        });

        it('da prioridad absoluta a breaks no vacio cuando difiere de propiedades heredadas', () => {
            const result = normalizeDayBreaks({
                key: 'friday',
                isOpen: true,
                breaks: [{ id: 'brk-real', startTime: '15:00', endTime: '15:30', label: 'Descanso' }],
                hasBreak: true,
                breakStart: '12:00',
                breakEnd: '13:00',
            });

            expect(result).toEqual([
                { id: 'brk-real', startTime: '15:00', endTime: '15:30', label: 'Descanso' },
            ]);
        });

        it('no descarta silenciosamente descansos invalidos o incompletos para permitir su validacion', () => {
            const day = {
                key: 'saturday',
                isOpen: true,
                openTime: '09:00',
                closeTime: '18:00',
                breaks: [{ id: 'brk-bad', startTime: '14:00', endTime: '13:00', label: 'Invertido' }],
            };

            const normalized = normalizeDayBreaks(day);
            expect(normalized).toHaveLength(1);
            expect(normalized[0].id).toBe('brk-bad');
            expect(getDayScheduleValidationError({ ...day, breaks: normalized })).not.toBe('');
        });
    });

    describe('getDayScheduleValidationError', () => {
        it('acepta una jornada abierta válida de 09:00 a 18:00 sin descansos', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [],
                })
            ).toBe('');
        });

        it('no produce error en una jornada cerrada aunque conserve descansos o horas', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'sunday',
                    isOpen: false,
                    openTime: '18:00',
                    closeTime: '09:00',
                    breaks: [{ startTime: '07:00', endTime: '22:00' }],
                })
            ).toBe('');
        });

        it('rechaza hora de apertura inválida', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '9:00',
                    closeTime: '18:00',
                    breaks: [],
                })
            ).toBe('Ingresa horas válidas de apertura y cierre.');
        });

        it('rechaza hora de cierre inválida', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '24:00',
                    breaks: [],
                })
            ).toBe('Ingresa horas válidas de apertura y cierre.');
        });

        it('rechaza hora de cierre igual o anterior a la apertura', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '09:00',
                    breaks: [],
                })
            ).toBe('La hora de cierre debe ser posterior a la hora de apertura.');

            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '18:00',
                    closeTime: '09:00',
                    breaks: [],
                })
            ).toBe('La hora de cierre debe ser posterior a la hora de apertura.');
        });

        it('acepta un descanso válido dentro de la jornada', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [{ startTime: '12:30', endTime: '13:30' }],
                })
            ).toBe('');
        });

        it('acepta dos o más descansos válidos e independientes incluso si vienen desordenados', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '08:00',
                    closeTime: '20:00',
                    breaks: [
                        { startTime: '17:00', endTime: '17:20' },
                        { startTime: '12:00', endTime: '13:00' },
                        { startTime: '10:00', endTime: '10:15' },
                    ],
                })
            ).toBe('');
        });

        it('rechaza un descanso que empieza antes de la apertura', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [{ startTime: '08:30', endTime: '09:30' }],
                })
            ).toBe('Todos los descansos deben estar dentro de la jornada laboral.');
        });

        it('rechaza un descanso que termina después del cierre', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [{ startTime: '17:30', endTime: '18:30' }],
                })
            ).toBe('Todos los descansos deben estar dentro de la jornada laboral.');
        });

        it('rechaza un descanso cuya duración ocupa toda la jornada', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [{ startTime: '09:00', endTime: '18:00' }],
                })
            ).toBe('Todos los descansos deben estar dentro de la jornada laboral.');
        });

        it('rechaza descansos superpuestos entre sí', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [
                        { startTime: '12:00', endTime: '13:30' },
                        { startTime: '13:00', endTime: '14:00' },
                    ],
                })
            ).toBe('Los descansos no pueden superponerse entre sí.');
        });

        it('permite descansos adyacentes que no se superponen', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [
                        { startTime: '12:00', endTime: '13:00' },
                        { startTime: '13:00', endTime: '14:00' },
                    ],
                })
            ).toBe('');
        });

        it('rechaza horas de inicio o fin de descanso inválidas o invertidas', () => {
            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [{ startTime: 'invalid', endTime: '13:00' }],
                })
            ).toBe('Ingresa horas válidas de inicio y fin para cada descanso.');

            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [{ startTime: '12:00', endTime: '25:00' }],
                })
            ).toBe('Ingresa horas válidas de inicio y fin para cada descanso.');

            expect(
                getDayScheduleValidationError({
                    key: 'monday',
                    isOpen: true,
                    openTime: '09:00',
                    closeTime: '18:00',
                    breaks: [{ startTime: '14:00', endTime: '13:00' }],
                })
            ).toBe('El fin de cada descanso debe ser posterior al inicio.');
        });
    });

    describe('normalizeBlock', () => {
        it('acepta endDate omitida y endDate: null como ausencia de fecha final asignando startDate', () => {
            expect(
                normalizeBlock({
                    mode: 'full-day',
                    startDate: '2026-12-24',
                })
            ).toEqual({
                id: '',
                mode: 'full-day',
                startDate: '2026-12-24',
                endDate: '2026-12-24',
                startTime: null,
                endTime: null,
                reason: '',
            });

            expect(
                normalizeBlock({
                    id: 'blk-null-end',
                    mode: 'full-day',
                    startDate: '2026-12-24',
                    endDate: null,
                })
            ).toEqual({
                id: 'blk-null-end',
                mode: 'full-day',
                startDate: '2026-12-24',
                endDate: '2026-12-24',
                startTime: null,
                endTime: null,
                reason: '',
            });
        });

        it('normaliza un bloqueo de varios días y recorta espacios en reason', () => {
            expect(
                normalizeBlock({
                    id: 'blk-1',
                    mode: 'full-day',
                    startDate: '2026-12-24',
                    endDate: '2026-12-27',
                    reason: '  Vacaciones de Navidad  ',
                })
            ).toEqual({
                id: 'blk-1',
                mode: 'full-day',
                startDate: '2026-12-24',
                endDate: '2026-12-27',
                startTime: null,
                endTime: null,
                reason: 'Vacaciones de Navidad',
            });
        });

        it('normaliza un bloqueo por horas válido', () => {
            expect(
                normalizeBlock({
                    id: 'blk-hours',
                    mode: 'hours',
                    startDate: '2026-12-18',
                    startTime: '14:00',
                    endTime: '16:30',
                    reason: 'Diligencia bancaria',
                })
            ).toEqual({
                id: 'blk-hours',
                mode: 'hours',
                startDate: '2026-12-18',
                endDate: '2026-12-18',
                startTime: '14:00',
                endTime: '16:30',
                reason: 'Diligencia bancaria',
            });
        });

        it('normaliza bloques heredados con date y allDay tanto para día completo como por horas', () => {
            expect(
                normalizeBlock({
                    id: 'legacy-1',
                    date: '2026-12-20',
                    allDay: true,
                    reason: 'Feriado',
                })
            ).toEqual({
                id: 'legacy-1',
                mode: 'full-day',
                startDate: '2026-12-20',
                endDate: '2026-12-20',
                startTime: null,
                endTime: null,
                reason: 'Feriado',
            });

            expect(
                normalizeBlock({
                    id: 'legacy-2',
                    date: '2026-12-21',
                    allDay: false,
                    startTime: '10:00',
                    endTime: '11:30',
                })
            ).toEqual({
                id: 'legacy-2',
                mode: 'hours',
                startDate: '2026-12-21',
                endDate: '2026-12-21',
                startTime: '10:00',
                endTime: '11:30',
                reason: '',
            });
        });

        it('rechaza fechas iniciales inválidas, fechas finales vacías o inválidas y rangos invertidos', () => {
            expect(normalizeBlock(null)).toBeNull();
            expect(normalizeBlock('2026-12-20')).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'full-day',
                    startDate: '2026-02-30',
                })
            ).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'full-day',
                    startDate: '2026-12-24',
                    endDate: '',
                })
            ).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'full-day',
                    startDate: '2026-12-24',
                    endDate: '2026-02-30',
                })
            ).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'full-day',
                    startDate: '2026-12-24',
                    endDate: '25-12-2026',
                })
            ).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'full-day',
                    startDate: '2026-12-25',
                    endDate: '2026-12-20',
                })
            ).toBeNull();
        });

        it('rechaza bloqueos por horas con horarios inválidos o donde el fin es igual o anterior al inicio', () => {
            expect(
                normalizeBlock({
                    mode: 'hours',
                    startDate: '2026-12-18',
                    startTime: '9:00',
                    endTime: '11:00',
                })
            ).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'hours',
                    startDate: '2026-12-18',
                    startTime: '11:00',
                    endTime: '24:00',
                })
            ).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'hours',
                    startDate: '2026-12-18',
                    startTime: '14:00',
                    endTime: '14:00',
                })
            ).toBeNull();
            expect(
                normalizeBlock({
                    mode: 'hours',
                    startDate: '2026-12-18',
                    startTime: '15:00',
                    endTime: '14:00',
                })
            ).toBeNull();
        });

        it('rechaza modalidades explícitamente desconocidas devolviendo null', () => {
            expect(
                normalizeBlock({
                    mode: 'modo-desconocido',
                    startDate: '2026-12-22',
                })
            ).toBeNull();

            expect(
                normalizeBlock({
                    startDate: '2026-12-22',
                })
            ).toBeNull();
        });
    });

    describe('doBlocksOverlap', () => {
        it('detecta superposición entre dos bloqueos de día completo que coinciden y distingue días diferentes', () => {
            expect(
                doBlocksOverlap(
                    { mode: 'full-day', startDate: '2026-12-24' },
                    { mode: 'full-day', startDate: '2026-12-24' }
                )
            ).toBe(true);

            expect(
                doBlocksOverlap(
                    { mode: 'full-day', startDate: '2026-12-24' },
                    { mode: 'full-day', startDate: '2026-12-25' }
                )
            ).toBe(false);
        });

        it('detecta intersección entre bloqueos de varios días', () => {
            expect(
                doBlocksOverlap(
                    { mode: 'full-day', startDate: '2026-12-20', endDate: '2026-12-23' },
                    { mode: 'full-day', startDate: '2026-12-23', endDate: '2026-12-26' }
                )
            ).toBe(true);

            expect(
                doBlocksOverlap(
                    { mode: 'full-day', startDate: '2026-12-20', endDate: '2026-12-22' },
                    { mode: 'full-day', startDate: '2026-12-23', endDate: '2026-12-26' }
                )
            ).toBe(false);
        });

        it('distingue bloqueos por horas superpuestos de bloqueos por horas adyacentes en la misma fecha', () => {
            expect(
                doBlocksOverlap(
                    { mode: 'hours', startDate: '2026-12-18', startTime: '10:00', endTime: '12:00' },
                    { mode: 'hours', startDate: '2026-12-18', startTime: '11:30', endTime: '13:00' }
                )
            ).toBe(true);

            expect(
                doBlocksOverlap(
                    { mode: 'hours', startDate: '2026-12-18', startTime: '10:00', endTime: '12:00' },
                    { mode: 'hours', startDate: '2026-12-18', startTime: '12:00', endTime: '14:00' }
                )
            ).toBe(false);
        });

        it('detecta superposición entre un bloqueo de día completo y un bloqueo por horas en esa fecha pero no en otra fecha', () => {
            expect(
                doBlocksOverlap(
                    { mode: 'full-day', startDate: '2026-12-18' },
                    { mode: 'hours', startDate: '2026-12-18', startTime: '15:00', endTime: '16:00' }
                )
            ).toBe(true);

            expect(
                doBlocksOverlap(
                    { mode: 'full-day', startDate: '2026-12-18' },
                    { mode: 'hours', startDate: '2026-12-19', startTime: '15:00', endTime: '16:00' }
                )
            ).toBe(false);
        });
    });

    describe('getBlocksCoveringDate', () => {
        it('lanza TypeError cuando blockedDates no es un arreglo', () => {
            expect(() => getBlocksCoveringDate(null, '2026-12-21')).toThrow(TypeError);
            expect(() => getBlocksCoveringDate(null, '2026-12-21')).toThrow(
                'blockedDates debe ser un arreglo.'
            );
            expect(() => getBlocksCoveringDate({}, '2026-12-21')).toThrow(TypeError);
            expect(() => getBlocksCoveringDate('2026-12-21', '2026-12-21')).toThrow(TypeError);
            expect(() => getBlocksCoveringDate(42, '2026-12-21')).toThrow(TypeError);
        });

        it('lanza Error identificando la posición exacta cuando encuentra un bloqueo inválido', () => {
            const blocksWithInvalidFirst = [
                { mode: 'invalid-mode', startDate: '2026-12-21' },
                { mode: 'full-day', startDate: '2026-12-22' },
            ];
            expect(() => getBlocksCoveringDate(blocksWithInvalidFirst, '2026-12-21')).toThrow(
                'Bloqueo inválido en la posición 0.'
            );

            const blocksWithInvalidThird = [
                { mode: 'full-day', startDate: '2026-12-20' },
                { mode: 'hours', startDate: '2026-12-21', startTime: '10:00', endTime: '12:00' },
                { mode: 'full-day', startDate: '2026-02-30' },
            ];
            expect(() => getBlocksCoveringDate(blocksWithInvalidThird, '2026-12-21')).toThrow(
                'Bloqueo inválido en la posición 2.'
            );
        });

        it('devuelve los bloqueos normalizados que cubren la fecha y respeta rangos de varios días', () => {
            const blocks = [
                {
                    id: 'blk-multi',
                    mode: 'full-day',
                    startDate: '2026-12-20',
                    endDate: '2026-12-23',
                    reason: 'Viaje',
                },
                {
                    id: 'blk-hours',
                    mode: 'hours',
                    startDate: '2026-12-21',
                    startTime: '14:00',
                    endTime: '16:00',
                },
                {
                    id: 'blk-other',
                    mode: 'full-day',
                    startDate: '2026-12-25',
                },
            ];

            expect(getBlocksCoveringDate(blocks, '2026-12-21')).toEqual([
                {
                    id: 'blk-multi',
                    mode: 'full-day',
                    startDate: '2026-12-20',
                    endDate: '2026-12-23',
                    startTime: null,
                    endTime: null,
                    reason: 'Viaje',
                },
                {
                    id: 'blk-hours',
                    mode: 'hours',
                    startDate: '2026-12-21',
                    endDate: '2026-12-21',
                    startTime: '14:00',
                    endTime: '16:00',
                    reason: '',
                },
            ]);
            expect(getBlocksCoveringDate(blocks, '2026-12-23')).toHaveLength(1);
            expect(getBlocksCoveringDate(blocks, '2026-12-24')).toEqual([]);
        });
    });

    describe('validateNewBlock', () => {
        const fixedToday = '2026-12-14';

        it('valida y normaliza la creación de un bloqueo válido cuando la lista existente está vacía', () => {
            const result = validateNewBlock(
                {
                    mode: 'hours',
                    startDate: '2026-12-15',
                    startTime: '14:00',
                    endTime: '15:30',
                    reason: '  Cita médica  ',
                },
                [],
                fixedToday
            );

            expect(result).toEqual({
                valid: true,
                block: {
                    id: '',
                    mode: 'hours',
                    startDate: '2026-12-15',
                    endDate: '2026-12-15',
                    startTime: '14:00',
                    endTime: '15:30',
                    reason: 'Cita médica',
                },
                reason: '',
            });
        });

        it('rechaza existingBlocks cuando no es un arreglo (null, objeto, cadena o número) sin lanzar excepciones', () => {
            const candidate = {
                mode: 'full-day',
                startDate: '2026-12-17',
            };
            const expectedError = {
                valid: false,
                reason: 'La lista de bloqueos existentes tiene un formato inválido.',
            };

            expect(validateNewBlock(candidate, null, fixedToday)).toEqual(expectedError);
            expect(validateNewBlock(candidate, {}, fixedToday)).toEqual(expectedError);
            expect(validateNewBlock(candidate, '2026-12-17', fixedToday)).toEqual(expectedError);
            expect(validateNewBlock(candidate, 123, fixedToday)).toEqual(expectedError);
        });

        it('rechaza una fecha final vacía o explícitamente inválida', () => {
            expect(
                validateNewBlock(
                    { mode: 'full-day', startDate: '2026-12-16', endDate: '' },
                    [],
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'La fecha final del bloqueo no es válida.',
            });

            expect(
                validateNewBlock(
                    { mode: 'full-day', startDate: '2026-12-16', endDate: '2026-02-30' },
                    [],
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'La fecha final del bloqueo no es válida.',
            });
        });

        it('rechaza bloqueos en fechas pasadas, con rangos invertidos, horas inválidas o modalidad no soportada', () => {
            expect(
                validateNewBlock(
                    { mode: 'full-day', startDate: '2026-12-13' },
                    [],
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'No puedes bloquear fechas que ya pasaron.',
            });

            expect(
                validateNewBlock(
                    { mode: 'full-day', startDate: '2026-12-20', endDate: '2026-12-18' },
                    [],
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'La fecha final no puede ser anterior a la fecha de inicio.',
            });

            expect(
                validateNewBlock(
                    { mode: 'hours', startDate: '2026-12-16', startTime: '15:00', endTime: '14:00' },
                    [],
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'La hora de fin debe ser posterior a la hora de inicio.',
            });

            expect(
                validateNewBlock(
                    { mode: 'custom', startDate: '2026-12-16' },
                    [],
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'Modalidad de bloqueo no soportada.',
            });
        });

        it('rechaza bloqueos existentes con formato inválido en lugar de ignorarlos', () => {
            const invalidExistingBlocks = [
                {
                    id: 'blk-corrupt',
                    mode: 'invalid-mode',
                    startDate: '2026-12-16',
                },
            ];

            expect(
                validateNewBlock(
                    {
                        mode: 'full-day',
                        startDate: '2026-12-18',
                    },
                    invalidExistingBlocks,
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'Existe un bloqueo registrado con formato inválido; corrígelo o elimínalo antes de agregar uno nuevo.',
            });
        });

        it('rechaza bloqueos que se superponen con bloqueos existentes', () => {
            const existingBlocks = [
                {
                    id: 'blk-existing',
                    mode: 'hours',
                    startDate: '2026-12-16',
                    startTime: '10:00',
                    endTime: '12:00',
                    reason: 'Mantenimiento',
                },
            ];

            expect(
                validateNewBlock(
                    {
                        mode: 'hours',
                        startDate: '2026-12-16',
                        startTime: '11:00',
                        endTime: '13:00',
                    },
                    existingBlocks,
                    fixedToday
                )
            ).toEqual({
                valid: false,
                reason: 'Este bloqueo se superpone con otro bloqueo ya registrado en esa fecha u horario.',
            });
        });

        it('acepta bloqueos adyacentes y bloqueos existentes válidos que no se superponen', () => {
            const existingBlocks = [
                {
                    id: 'blk-existing-1',
                    mode: 'hours',
                    startDate: '2026-12-16',
                    startTime: '10:00',
                    endTime: '12:00',
                },
                {
                    id: 'blk-existing-2',
                    mode: 'full-day',
                    startDate: '2026-12-19',
                },
            ];

            const adjacent = validateNewBlock(
                {
                    mode: 'hours',
                    startDate: '2026-12-16',
                    startTime: '12:00',
                    endTime: '14:00',
                },
                existingBlocks,
                fixedToday
            );
            expect(adjacent.valid).toBe(true);
            expect(adjacent.reason).toBe('');

            const otherDay = validateNewBlock(
                {
                    mode: 'full-day',
                    startDate: '2026-12-17',
                },
                existingBlocks,
                fixedToday
            );
            expect(otherDay.valid).toBe(true);
            expect(otherDay.reason).toBe('');
        });
    });

    describe('defensive availability calculation (getAvailableSlots y validateAppointmentSlot)', () => {
        const fixedNow = new Date('2026-12-14T08:00:00-04:00');
        const futureMondayISO = '2026-12-21';
        const mondaySchedule = [
            ['monday', 'Lunes', true, '09:00', '20:00'],
            ['tuesday', 'Martes', true, '09:00', '20:00'],
            ['wednesday', 'Miércoles', true, '09:00', '20:00'],
            ['thursday', 'Jueves', true, '09:00', '20:00'],
            ['friday', 'Viernes', true, '09:00', '20:00'],
            ['saturday', 'Sábado', true, '09:00', '20:00'],
            ['sunday', 'Domingo', false, '10:00', '16:00'],
        ].map(([key, label, isOpen, openTime, closeTime]) => ({ key, label, isOpen, openTime, closeTime, breaks: [] }));
        const baseRules = {
            slotStepMinutes: 15,
            bufferMinutes: 0,
            minLeadMinutes: 0,
            isEmergencyPaused: false,
        };
        const buildBaseParams = (overrides = {}) => ({
            dateISO: futureMondayISO,
            durationMinutes: 30,
            schedule: mondaySchedule,
            rules: baseRules,
            blockedDates: [],
            appointments: [],
            now: fixedNow,
            ...overrides,
        });

        describe('getAvailableSlots', () => {
            it('rechaza la disponibilidad si el horario semanal completo está corrupto', () => {
                const result = getAvailableSlots(buildBaseParams({ schedule: mondaySchedule.slice(1) }));
                expect(result.slots).toEqual([]);
                expect(result.code).toBe('INVALID_SCHEDULE');
            });
            it('devuelve slots: [] y una razón clara cuando blockedDates es un objeto', () => {
                const result = getAvailableSlots(
                    buildBaseParams({
                        blockedDates: { '2026-12-21': true },
                    })
                );

                expect(result).toEqual({
                    slots: [],
                    reason: 'La configuración de bloqueos de la agenda es inválida.',
                });
            });

            it('devuelve slots: [] y una razón clara cuando existe un bloqueo corrupto', () => {
                const result = getAvailableSlots(
                    buildBaseParams({
                        blockedDates: [
                            { mode: 'full-day', startDate: '2026-12-22' },
                            { mode: 'invalid-mode', startDate: '2026-12-21' },
                        ],
                    })
                );

                expect(result).toEqual({
                    slots: [],
                    reason: 'Existe un bloqueo con formato inválido en la agenda; no se pueden calcular horarios disponibles.',
                });
            });

            it('impide ofrecer horarios cuando existe un bloqueo de día completo válido', () => {
                const result = getAvailableSlots(
                    buildBaseParams({
                        blockedDates: [
                            {
                                mode: 'full-day',
                                startDate: futureMondayISO,
                                reason: 'Feriado local',
                            },
                        ],
                    })
                );

                expect(result).toEqual({
                    slots: [],
                    reason: 'Día no disponible (Feriado local).',
                });
            });

            it('excluye únicamente los horarios que se superponen con un bloqueo por horas válido', () => {
                const result = getAvailableSlots(
                    buildBaseParams({
                        blockedDates: [
                            {
                                mode: 'hours',
                                startDate: futureMondayISO,
                                startTime: '12:00',
                                endTime: '13:00',
                                reason: 'Almuerzo especial',
                            },
                        ],
                    })
                );

                expect(result.reason).toBe('');
                expect(result.slots).toContain('11:30');
                expect(result.slots).not.toContain('11:45');
                expect(result.slots).not.toContain('12:00');
                expect(result.slots).not.toContain('12:15');
                expect(result.slots).not.toContain('12:30');
                expect(result.slots).not.toContain('12:45');
                expect(result.slots).toContain('13:00');
            });

            it('devuelve todos los horarios disponibles de 09:00 a 19:30 cuando no hay bloqueos', () => {
                const result = getAvailableSlots(buildBaseParams());

                expect(result.reason).toBe('');
                expect(result.slots[0]).toBe('09:00');
                expect(result.slots[result.slots.length - 1]).toBe('19:30');
                expect(result.slots).toHaveLength(22);
            });
        });

        describe('validateAppointmentSlot', () => {
            it('rechaza una reserva puntual si el horario semanal completo está corrupto', () => {
                const result = validateAppointmentSlot(buildBaseParams({ startTime: '10:00', schedule: mondaySchedule.slice(1) }));
                expect(result.valid).toBe(false);
                expect(result.code).toBe('INVALID_SCHEDULE');
            });
            it('rechaza cuando blockedDates no es un arreglo', () => {
                const result = validateAppointmentSlot(
                    buildBaseParams({
                        startTime: '10:00',
                        blockedDates: { invalid: true },
                    })
                );

                expect(result).toEqual({
                    valid: false,
                    reason: 'La configuración de bloqueos de la agenda es inválida.',
                });
            });

            it('rechaza cuando existe un bloqueo corrupto en blockedDates', () => {
                const result = validateAppointmentSlot(
                    buildBaseParams({
                        startTime: '10:00',
                        blockedDates: [
                            {
                                mode: 'hours',
                                startDate: futureMondayISO,
                                startTime: '15:00',
                                endTime: '14:00',
                            },
                        ],
                    })
                );

                expect(result).toEqual({
                    valid: false,
                    reason: 'Existe un bloqueo con formato inválido en la agenda; no se pueden calcular horarios disponibles.',
                });
            });

            it('rechaza una reserva dentro de un bloqueo de día completo', () => {
                const result = validateAppointmentSlot(
                    buildBaseParams({
                        startTime: '10:00',
                        blockedDates: [
                            {
                                mode: 'full-day',
                                startDate: futureMondayISO,
                                reason: 'Inventario',
                            },
                        ],
                    })
                );

                expect(result).toEqual({
                    valid: false,
                    reason: 'Día no disponible (Inventario).',
                });
            });

            it('rechaza una reserva que se superpone con un bloqueo por horas', () => {
                const result = validateAppointmentSlot(
                    buildBaseParams({
                        startTime: '11:30',
                        durationMinutes: 45,
                        blockedDates: [
                            {
                                mode: 'hours',
                                startDate: futureMondayISO,
                                startTime: '12:00',
                                endTime: '13:00',
                                reason: 'Reunión interna',
                            },
                        ],
                    })
                );

                expect(result).toEqual({
                    valid: false,
                    reason: 'Horario bloqueado (Reunión interna).',
                });
            });

            it('acepta una reserva válida fuera de los bloqueos por horas', () => {
                const result = validateAppointmentSlot(
                    buildBaseParams({
                        startTime: '13:00',
                        blockedDates: [
                            {
                                mode: 'hours',
                                startDate: futureMondayISO,
                                startTime: '12:00',
                                endTime: '13:00',
                                reason: 'Reunión interna',
                            },
                        ],
                    })
                );

                expect(result).toEqual({
                    valid: true,
                    reason: '',
                });
            });
        });

        describe('appointments validation and availability rules', () => {
            const invalidCollectionReason = 'El registro de citas de la agenda es inválido.';
            const invalidEntryReason =
                'Existe un registro de cita con formato inválido en la agenda; no se pueden calcular horarios disponibles.';
            const invalidDateReason =
                'Existe una cita confirmada con fecha inválida en la agenda; no se pueden calcular horarios disponibles.';
            const invalidTimeOrDurationReason =
                'Existe una cita confirmada con horario o duración inválidos en esta fecha; no se pueden calcular horarios disponibles.';

            it('trata appointments: undefined como arreglo vacío y devuelve todos los horarios disponibles', () => {
                const result = getAvailableSlots(
                    buildBaseParams({
                        appointments: undefined,
                    })
                );

                expect(result.reason).toBe('');
                expect(result.slots).toHaveLength(22);
                expect(result.slots[0]).toBe('09:00');
                expect(result.slots[result.slots.length - 1]).toBe('19:30');
            });

            it('devuelve disponibilidad inválida sin lanzar excepción cuando appointments no es un arreglo (null, objeto, string o número)', () => {
                for (const invalidAppointments of [null, {}, 'citas', 123]) {
                    expect(
                        getAvailableSlots(
                            buildBaseParams({
                                appointments: invalidAppointments,
                            })
                        )
                    ).toEqual({
                        slots: [],
                        reason: invalidCollectionReason,
                    });

                    expect(
                        validateAppointmentSlot(
                            buildBaseParams({
                                startTime: '10:00',
                                appointments: invalidAppointments,
                            })
                        )
                    ).toEqual({
                        valid: false,
                        reason: invalidCollectionReason,
                    });
                }
            });

            it('invalida el contexto cuando el arreglo de citas contiene elementos corruptos (null, undefined, número, string o arreglo anidado)', () => {
                const validAppointment = {
                    id: 'appt-valid',
                    clientName: 'Carlos',
                    date: futureMondayISO,
                    startTime: '10:00',
                    durationMinutes: 30,
                    status: 'confirmed',
                };

                for (const corruptElement of [null, undefined, 42, 'cita-corrupta', []]) {
                    const appointments = [validAppointment, corruptElement];

                    expect(
                        getAvailableSlots(
                            buildBaseParams({
                                appointments,
                            })
                        )
                    ).toEqual({
                        slots: [],
                        reason: invalidEntryReason,
                    });

                    expect(
                        validateAppointmentSlot(
                            buildBaseParams({
                                startTime: '11:00',
                                appointments,
                            })
                        )
                    ).toEqual({
                        valid: false,
                        reason: invalidEntryReason,
                    });
                }
            });

            it('bloquea confirmadas, completadas y estados desconocidos, y libera los intervalos de citas canceladas', () => {
                const appointments = [
                    {
                        id: 'appt-confirmed',
                        clientName: 'Luis',
                        date: futureMondayISO,
                        startTime: '10:00',
                        durationMinutes: 30,
                        status: 'confirmed',
                    },
                    {
                        id: 'appt-completed',
                        clientName: 'Mario',
                        date: futureMondayISO,
                        startTime: '11:00',
                        durationMinutes: 30,
                        status: 'completed',
                    },
                    {
                        id: 'appt-cancelled',
                        clientName: 'Pedro',
                        date: futureMondayISO,
                        startTime: '12:00',
                        durationMinutes: 30,
                        status: 'cancelled',
                    },
                    {
                        id: 'appt-pending',
                        clientName: 'Ana',
                        date: futureMondayISO,
                        startTime: '13:00',
                        durationMinutes: 30,
                        status: 'pending',
                    },
                ];

                const slotsResult = getAvailableSlots(buildBaseParams({ appointments }));
                expect(slotsResult.reason).toBe('');
                expect(slotsResult.slots).not.toContain('09:45');
                expect(slotsResult.slots).not.toContain('10:00');
                expect(slotsResult.slots).not.toContain('10:15');
                expect(slotsResult.slots).toContain('10:30');
                expect(slotsResult.slots).not.toContain('11:00');
                expect(slotsResult.slots).toContain('12:00');
                expect(slotsResult.slots).not.toContain('13:00');

                expect(
                    validateAppointmentSlot(
                        buildBaseParams({
                            startTime: '10:00',
                            appointments,
                        })
                    )
                ).toEqual({
                    valid: false,
                    reason: 'Choca con la cita de Luis (10:00) o con el margen entre citas.',
                });

                expect(validateAppointmentSlot(buildBaseParams({ startTime: '11:00', appointments }))).toEqual({
                    valid: false,
                    reason: 'Choca con la cita de Mario (11:00) o con el margen entre citas.',
                });

                expect(validateAppointmentSlot(buildBaseParams({ startTime: '12:00', appointments }))).toEqual({ valid: true, reason: '' });
                expect(validateAppointmentSlot(buildBaseParams({ startTime: '13:00', appointments }))).toMatchObject({ valid: false });
            });

            it('no invalida el contexto si una cita cancelada no tiene fecha, hora ni duración', () => {
                const appointments = [{ id: 'appt-cancelled-incomplete', status: 'cancelled' }];

                const slotsResult = getAvailableSlots(buildBaseParams({ appointments }));
                expect(slotsResult.reason).toBe('');
                expect(slotsResult.slots).toHaveLength(22);

                expect(
                    validateAppointmentSlot(
                        buildBaseParams({
                            startTime: '10:00',
                            appointments,
                        })
                    )
                ).toEqual({
                    valid: true,
                    reason: '',
                });
            });

            it.each([
                { date: '' },
                { startTime: null },
                { durationMinutes: 0 },
                { durationMinutes: true },
                { durationMinutes: 1000 },
            ])('bloquea la disponibilidad ante una cita completada con datos inválidos %j', (invalidFields) => {
                const appointments = [{
                    id: 'appt-completed-incomplete', status: 'completed',
                    date: futureMondayISO, startTime: '10:00', durationMinutes: 20, ...invalidFields,
                }];
                const inputs = buildBaseParams({ appointments });
                const availability = getAvailableSlots(inputs);
                expect(availability.slots).toEqual([]);
                expect(availability.reason).toContain('cita completada');
                expect(validateAppointmentSlot({ ...inputs, startTime: '11:00' }))
                    .toEqual({ valid: false, reason: availability.reason });
            });

            it('conserva el margen a ambos lados de una cita completada', () => {
                const inputs = buildBaseParams({
                    durationMinutes: 30,
                    appointments: [{ status: 'completed', date: futureMondayISO, startTime: '10:00', durationMinutes: 30, bufferMinutes: 5 }],
                });
                const { slots } = getAvailableSlots(inputs);
                for (const time of ['09:30', '10:30']) {
                    expect(slots).not.toContain(time);
                    expect(validateAppointmentSlot({ ...inputs, startTime: time }).valid).toBe(false);
                }
                expect(slots).toContain('09:00');
                expect(slots).toContain('11:00');
            });

            it('no permite excluir una cita completada al calcular una reprogramación', () => {
                const inputs = buildBaseParams({
                    appointments: [{
                        id: 'completed', status: 'completed', date: futureMondayISO,
                        startTime: '10:00', durationMinutes: 30,
                    }],
                    ignoreAppointmentId: 'completed',
                });
                expect(getAvailableSlots(inputs).slots).not.toContain('10:00');
                expect(validateAppointmentSlot({ ...inputs, startTime: '10:00' }).valid).toBe(false);
            });

            it('rechaza un inicio que ya pasó dentro del minuto actual y permite el inicio exacto', () => {
                const inputs = buildBaseParams({
                    dateISO: futureMondayISO,
                    now: new Date('2026-12-21T09:00:01-04:00'),
                });
                expect(getAvailableSlots(inputs).slots).not.toContain('09:00');
                expect(validateAppointmentSlot({ ...inputs, startTime: '09:00' }).valid).toBe(false);
                expect(validateAppointmentSlot({
                    ...inputs, startTime: '09:00', now: new Date('2026-12-21T09:00:00-04:00'),
                }).valid).toBe(true);
            });

            it('ignora citas confirmed de otras fechas válidas sin afectar el día consultado', () => {
                const appointments = [
                    {
                        id: 'appt-other-day',
                        clientName: 'Jorge',
                        date: '2026-12-22',
                        startTime: '10:00',
                        durationMinutes: 60,
                        status: 'confirmed',
                    },
                ];

                const slotsResult = getAvailableSlots(buildBaseParams({ appointments }));
                expect(slotsResult.reason).toBe('');
                expect(slotsResult.slots).toContain('10:00');

                expect(
                    validateAppointmentSlot(
                        buildBaseParams({
                            startTime: '10:00',
                            appointments,
                        })
                    )
                ).toEqual({
                    valid: true,
                    reason: '',
                });
            });

            it('invalida el contexto cuando una cita confirmed tiene fecha ausente, imposible (2026-02-30) o con formato incorrecto', () => {
                for (const badDate of [undefined, null, '', '2026-02-30', '21-12-2026']) {
                    const appointments = [
                        {
                            id: 'appt-bad-date',
                            clientName: 'Roberto',
                            date: badDate,
                            startTime: '10:00',
                            durationMinutes: 30,
                            status: 'confirmed',
                        },
                    ];

                    expect(
                        getAvailableSlots(
                            buildBaseParams({
                                appointments,
                            })
                        )
                    ).toEqual({
                        slots: [],
                        reason: invalidDateReason,
                    });

                    expect(
                        validateAppointmentSlot(
                            buildBaseParams({
                                startTime: '11:00',
                                appointments,
                            })
                        )
                    ).toEqual({
                        valid: false,
                        reason: invalidDateReason,
                    });
                }
            });

            it('invalida el contexto cuando una cita confirmed del día tiene hora inválida o duración cero, negativa o no finita', () => {
                const invalidCases = [
                    { startTime: '9:00', durationMinutes: 30 },
                    { startTime: '25:00', durationMinutes: 30 },
                    { startTime: null, durationMinutes: 30 },
                    { startTime: '10:00', durationMinutes: 0 },
                    { startTime: '10:00', durationMinutes: -30 },
                    { startTime: '10:00', durationMinutes: Number.NaN },
                    { startTime: '10:00', durationMinutes: Number.POSITIVE_INFINITY },
                ];

                for (const invalidFields of invalidCases) {
                    const appointments = [
                        {
                            id: 'appt-invalid-time-dur',
                            clientName: 'Sofía',
                            date: futureMondayISO,
                            status: 'confirmed',
                            ...invalidFields,
                        },
                    ];

                    expect(
                        getAvailableSlots(
                            buildBaseParams({
                                appointments,
                            })
                        )
                    ).toEqual({
                        slots: [],
                        reason: invalidTimeOrDurationReason,
                    });

                    expect(
                        validateAppointmentSlot(
                            buildBaseParams({
                                startTime: '11:00',
                                appointments,
                            })
                        )
                    ).toEqual({
                        valid: false,
                        reason: invalidTimeOrDurationReason,
                    });
                }
            });

            it('ocupa exactamente el intervalo de duración de una cita confirmed válida y mantiene paridad entre getAvailableSlots y validateAppointmentSlot', () => {
                const appointments = [
                    {
                        id: 'appt-long',
                        clientName: 'Mateo',
                        date: futureMondayISO,
                        startTime: '10:00',
                        durationMinutes: 45,
                        status: 'confirmed',
                    },
                ];

                const slotsResult = getAvailableSlots(buildBaseParams({ appointments }));
                expect(slotsResult.reason).toBe('');
                expect(slotsResult.slots).toContain('09:30');
                expect(slotsResult.slots).not.toContain('10:00');
                expect(slotsResult.slots).not.toContain('10:30');
                expect(slotsResult.slots).toContain('11:00');

                for (const slot of slotsResult.slots) {
                    expect(
                        validateAppointmentSlot(
                            buildBaseParams({
                                startTime: slot,
                                appointments,
                            })
                        )
                    ).toEqual({
                        valid: true,
                        reason: '',
                    });
                }

                for (const blockedSlot of ['10:00', '10:30']) {
                    expect(
                        validateAppointmentSlot(
                            buildBaseParams({
                                startTime: blockedSlot,
                                appointments,
                            })
                        ).valid
                    ).toBe(false);
                }
            });

            it('permite reprogramar una cita mediante ignoreAppointmentId excluyéndola antes de validar sus campos restantes', () => {
                const appointments = [
                    {
                        id: 'appt-editing',
                        clientName: 'Elena',
                        date: 'fecha-invalida-en-edicion',
                        startTime: 'hora-invalida',
                        durationMinutes: 0,
                        status: 'confirmed',
                    },
                    {
                        id: 'appt-other-confirmed',
                        clientName: 'Diego',
                        date: futureMondayISO,
                        startTime: '14:00',
                        durationMinutes: 30,
                        status: 'confirmed',
                    },
                ];

                const slotsResult = getAvailableSlots(
                    buildBaseParams({
                        appointments,
                        ignoreAppointmentId: 'appt-editing',
                    })
                );
                expect(slotsResult.reason).toBe('');
                expect(slotsResult.slots).toContain('10:00');
                expect(slotsResult.slots).not.toContain('14:00');

                expect(
                    validateAppointmentSlot(
                        buildBaseParams({
                            startTime: '10:00',
                            appointments,
                            ignoreAppointmentId: 'appt-editing',
                        })
                    )
                ).toEqual({
                    valid: true,
                    reason: '',
                });

                expect(
                    validateAppointmentSlot(
                        buildBaseParams({
                            startTime: '14:00',
                            appointments,
                            ignoreAppointmentId: 'appt-editing',
                        })
                    )
                ).toEqual({
                    valid: false,
                    reason: 'Choca con la cita de Diego (14:00) o con el margen entre citas.',
                });
            });
        });

    });
    describe('A3 Etapa 2 - integridad estructural de breaks', () => {
        it('rechaza day null o undefined en getDayScheduleValidationError', () => {
            expect(getDayScheduleValidationError(null)).not.toBe('');
            expect(getDayScheduleValidationError(undefined)).not.toBe('');
        });

        it('migra campos legacy solo cuando breaks no es propiedad propia', () => {
            const legacyDay = {
                key: 'monday',
                isOpen: true,
                openTime: '09:00',
                closeTime: '18:00',
                hasBreak: true,
                breakStart: '12:00',
                breakEnd: '13:00',
            };
            expect(validateDayBreaksStructure(legacyDay)).toBe('');
            expect(normalizeDayBreaks(legacyDay)).toEqual([
                { id: 'monday-break-1', startTime: '12:00', endTime: '13:00', label: '' },
            ]);
        });

        it('no migra ni acepta breaks: undefined, null o tipos inválidos como propiedad propia', () => {
            const base = {
                key: 'monday',
                isOpen: true,
                openTime: '09:00',
                closeTime: '18:00',
                hasBreak: true,
                breakStart: '12:00',
                breakEnd: '13:00',
            };
            for (const badBreaks of [undefined, null, '12:00', 123, { id: 'x' }]) {
                const day = { ...base, breaks: badBreaks };
                expect(validateDayBreaksStructure(day)).not.toBe('');
                expect(normalizeDayBreaks(day)).toEqual([]);
            }
        });

        it('preserva breaks: [] con prioridad sobre campos legacy', () => {
            const day = {
                key: 'thursday',
                isOpen: true,
                openTime: '09:00',
                closeTime: '18:00',
                breaks: [],
                hasBreak: true,
                breakStart: '12:00',
                breakEnd: '13:00',
            };
            expect(validateDayBreaksStructure(day)).toBe('');
            expect(normalizeDayBreaks(day)).toEqual([]);
        });

        it('permite IDs ausentes, vacíos o duplicados y los deduplica en normalizeDayBreaks', () => {
            const day = {
                key: 'wednesday',
                isOpen: true,
                openTime: '09:00',
                closeTime: '18:00',
                breaks: [
                    { id: '', startTime: '10:00', endTime: '10:15', label: 'A' },
                    { startTime: '11:00', endTime: '11:15', label: 'B' },
                    { id: 'dup', startTime: '12:00', endTime: '12:30', label: 'C' },
                    { id: 'dup', startTime: '13:00', endTime: '13:30', label: 'D' },
                ],
            };
            expect(validateDayBreaksStructure(day)).toBe('');
            expect(normalizeDayBreaks(day)).toEqual([
                { id: 'wednesday-break-1', startTime: '10:00', endTime: '10:15', label: 'A' },
                { id: 'wednesday-break-2', startTime: '11:00', endTime: '11:15', label: 'B' },
                { id: 'dup', startTime: '12:00', endTime: '12:30', label: 'C' },
                { id: 'dup-2', startTime: '13:00', endTime: '13:30', label: 'D' },
            ]);
        });

        it('regenera IDs numéricos/inválidos, recorta espacios y evita colisiones con IDs existentes', () => {
            const day = {
                key: 'friday',
                isOpen: true,
                openTime: '09:00',
                closeTime: '18:00',
                breaks: [
                    { id: 101, startTime: '10:00', endTime: '10:15', label: '  Num  ' },
                    { id: '  friday-break-2  ', startTime: '11:00', endTime: '11:15', label: '  Espacios  ' },
                    { id: {}, startTime: '12:00', endTime: '12:30', label: '' },
                    { id: 'friday-break-2', startTime: '13:00', endTime: '13:30', label: 'Rep' },
                ],
            };
            const normalized = normalizeDayBreaks(day);
            expect(normalized).toEqual([
                { id: 'friday-break-1', startTime: '10:00', endTime: '10:15', label: 'Num' },
                { id: 'friday-break-2', startTime: '11:00', endTime: '11:15', label: 'Espacios' },
                { id: 'friday-break-3', startTime: '12:00', endTime: '12:30', label: '' },
                { id: 'friday-break-2-2', startTime: '13:00', endTime: '13:30', label: 'Rep' },
            ]);
            const ids = normalized.map((b) => b.id);
            expect(new Set(ids).size).toBe(ids.length);
        });

        it('rechaza elementos no objeto y tipos incorrectos en startTime, endTime o label', () => {
            const cases = [
                [null],
                [[]],
                ['break'],
                [{ id: 'b1', startTime: 1200, endTime: '13:00', label: '' }],
                [{ id: 'b1', startTime: '12:00', endTime: null, label: '' }],
                [{ id: 'b1', startTime: '12:00', endTime: '13:00', label: 42 }],
            ];
            for (const breaks of cases) {
                expect(validateDayBreaksStructure({ key: 'tuesday', breaks })).not.toBe('');
            }
        });

        it('ignora propiedades heredadas en breaks (id, startTime, endTime, label)', () => {
            const proto = { id: 'proto-id', startTime: '12:00', endTime: '13:00', label: 'Proto' };
            const inheritedBreak = Object.create(proto);
            const day = { key: 'monday', isOpen: true, openTime: '09:00', closeTime: '18:00', breaks: [inheritedBreak] };

            expect(validateDayBreaksStructure(day)).not.toBe('');
            expect(normalizeDayBreaks(day)).toEqual([
                { id: 'monday-break-1', startTime: '', endTime: '', label: '' },
            ]);
        });

        it('valida estructura en días cerrados sin aplicar validación horaria y sin mutar el original', () => {
            expect(getDayScheduleValidationError({ key: 'sunday', isOpen: false, breaks: null })).not.toBe('');
            expect(
                getDayScheduleValidationError({
                    key: 'sunday',
                    isOpen: false,
                    openTime: '18:00',
                    closeTime: '09:00',
                    breaks: [{ startTime: '07:00', endTime: '22:00' }],
                })
            ).toBe('');

            const breaks = [{ id: 'b1', startTime: '12:00', endTime: '13:00', label: ' Almuerzo ' }];
            const day = { key: 'monday', isOpen: true, openTime: '09:00', closeTime: '18:00', breaks };
            const snapshot = JSON.stringify(day);
            normalizeDayBreaks(day);
            getDayScheduleValidationError(day);
            expect(JSON.stringify(day)).toBe(snapshot);
        });
    });

    describe('Fase 2: canales internos, walk-ins e inasistencias (no_show)', () => {
        const week = [
            ['monday', 'Lunes', true], ['tuesday', 'Martes', true], ['wednesday', 'Miércoles', true],
            ['thursday', 'Jueves', true], ['friday', 'Viernes', true], ['saturday', 'Sábado', true], ['sunday', 'Domingo', false],
        ].map(([key, label, isOpen]) => ({
            key,
            label,
            isOpen,
            openTime: isOpen ? '09:00' : '',
            closeTime: isOpen ? '18:00' : '',
            breaks: isOpen ? [{ id: `${key}-b1`, startTime: '12:30', endTime: '13:30', label: '' }] : [],
        }));

        it('omite isEmergencyPaused y fija minLeadMinutes en 0 para canales internos (panel, calendar, walk_in)', () => {
            const now = new Date('2027-01-04T10:05:00-04:00');
            const rules = { isEmergencyPaused: true, emergencyNote: 'Lleno de presenciales', minLeadMinutes: 60 };

            expect(
                validateAppointmentSlot({
                    dateISO: '2027-01-04',
                    startTime: '10:30',
                    durationMinutes: 30,
                    schedule: week,
                    rules,
                    appointments: [],
                    now,
                    channel: 'public',
                }).valid
            ).toBe(false);

            for (const channel of ['panel', 'calendar', 'walk_in']) {
                expect(
                    validateAppointmentSlot({
                        dateISO: '2027-01-04',
                        startTime: '10:30',
                        durationMinutes: 30,
                        schedule: week,
                        rules,
                        appointments: [],
                        now,
                        channel,
                    }).valid
                ).toBe(true);
            }
        });

        it('permite cualquier minuto libre en walk_in y exige cuadrícula :00/:30 en public, panel y calendar', () => {
            const now = new Date('2027-01-04T10:07:25-04:00');
            const rules = { isEmergencyPaused: false, minLeadMinutes: 30 };

            for (const channel of ['public', 'panel', 'calendar']) {
                expect(
                    validateAppointmentSlot({
                        dateISO: '2027-01-04',
                        startTime: '10:07',
                        durationMinutes: 30,
                        schedule: week,
                        rules,
                        appointments: [],
                        now,
                        channel,
                    }).valid
                ).toBe(false);
            }

            expect(
                validateAppointmentSlot({
                    dateISO: '2027-01-04',
                    startTime: '10:07',
                    durationMinutes: 30,
                    schedule: week,
                    rules,
                    appointments: [],
                    now,
                    channel: 'walk_in',
                }).valid
            ).toBe(true);

            const walkInSlots = getAvailableSlots({
                dateISO: '2027-01-04',
                durationMinutes: 30,
                schedule: week,
                rules,
                appointments: [],
                now,
                channel: 'walk_in',
            });
            expect(walkInSlots.slots[0]).toBe('10:07');
            expect(walkInSlots.slots).toContain('10:13');
        });

        it('libera el horario cuando una cita pasa a no_show', () => {
            const now = new Date('2027-01-04T10:10:00-04:00');
            const noShowAppt = {
                id: 'appt-ns',
                date: '2027-01-04',
                startTime: '10:00',
                durationMinutes: 45,
                status: 'no_show',
            };

            expect(
                validateAppointmentSlot({
                    dateISO: '2027-01-04',
                    startTime: '10:10',
                    durationMinutes: 30,
                    schedule: week,
                    rules: { minLeadMinutes: 0 },
                    appointments: [noShowAppt],
                    now,
                    channel: 'walk_in',
                }).valid
            ).toBe(true);
        });

        it('Fase 3: respeta rules.bufferMinutes configurable (0-60 min) bloqueando el margen de limpieza entre citas', () => {
            const now = new Date('2027-01-04T08:00:00-04:00');
            const existing = {
                id: 'appt-10',
                date: '2027-01-04',
                startTime: '10:00',
                durationMinutes: 30,
                bufferMinutes: 10,
                status: 'confirmed',
            };
            const rulesWithBuffer = { minLeadMinutes: 0, bufferMinutes: 10 };

            // 10:00 + 30 min servicio + 10 min limpieza = effectiveEndsAt 10:40 -> bloquea 10:30 y 09:30 (09:30-10:00 choca con margen previo)
            const slots = getAvailableSlots({
                dateISO: '2027-01-04',
                durationMinutes: 30,
                schedule: week,
                rules: rulesWithBuffer,
                appointments: [existing],
                now,
            }).slots;

            expect(slots).toContain('09:00');
            expect(slots).not.toContain('09:30');
            expect(slots).not.toContain('10:00');
            expect(slots).not.toContain('10:30');
            expect(slots).toContain('11:00');

            // Para un walk-in, 10:39 sigue en limpieza y 10:40 ya queda libre
            expect(
                validateAppointmentSlot({
                    dateISO: '2027-01-04',
                    startTime: '10:39',
                    durationMinutes: 20,
                    schedule: week,
                    rules: rulesWithBuffer,
                    appointments: [existing],
                    now: new Date('2027-01-04T10:35:00-04:00'),
                    channel: 'walk_in',
                })
            ).toMatchObject({ valid: false });

            expect(
                validateAppointmentSlot({
                    dateISO: '2027-01-04',
                    startTime: '10:40',
                    durationMinutes: 20,
                    schedule: week,
                    rules: rulesWithBuffer,
                    appointments: [existing],
                    now: new Date('2027-01-04T10:35:00-04:00'),
                    channel: 'walk_in',
                }).valid
            ).toBe(true);
        });
    });
});
