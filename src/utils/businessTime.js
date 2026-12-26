export const BUSINESS_TIME_ZONE = 'America/Santo_Domingo';
export const BUSINESS_TIME_LABEL = 'hora de Santo Domingo';
export const MILLISECONDS_PER_MINUTE = 60_000;
const MILLISECONDS_PER_DAY = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const clocks = new Map();
const businessInstantFormatter = new Intl.DateTimeFormat('es-DO', {
    timeZone: BUSINESS_TIME_ZONE, dateStyle: 'medium', timeStyle: 'medium',
});

export function formatBusinessInstant(value) {
    const instant = new Date(value);
    return value != null && Number.isFinite(instant.getTime()) ? businessInstantFormatter.format(instant) : '';
}

export function getBusinessTime(instant = new Date(), timeZone = BUSINESS_TIME_ZONE) {
    if (!clocks.has(timeZone)) {
        clocks.set(timeZone, new Intl.DateTimeFormat('en-CA-u-ca-iso8601-nu-latn', {
            timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
        }));
    }
    const parts = Object.fromEntries(clocks.get(timeZone).formatToParts(instant).map(({ type, value }) => [type, value]));
    return {
        dateISO: `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`,
        millisecondsOfDay: ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000
            + instant.getUTCMilliseconds(),
    };
}

export function getTodayISO(instant, timeZone) {
    return getBusinessTime(instant, timeZone).dateISO;
}

export function compareBusinessTime(dateISO, startMinutes, boundary) {
    if (dateISO !== boundary.dateISO) return dateISO < boundary.dateISO ? -1 : 1;
    return startMinutes * MILLISECONDS_PER_MINUTE - boundary.millisecondsOfDay;
}

// UTC sirve como calendario para operar sobre fechas civiles sin asignarles un instante de cita.
function civilCalendarDate(dateISO) {
    if (typeof dateISO !== 'string' || !ISO_DATE.test(dateISO) || dateISO.startsWith('0000')) return null;
    const date = new Date(`${dateISO}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === dateISO ? date : null;
}

export function isValidISODate(dateISO) {
    return civilCalendarDate(dateISO) !== null;
}

export function addCivilDays(dateISO, days) {
    const date = civilCalendarDate(dateISO);
    if (!date) return '';
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

export function getCivilWeekday(dateISO) {
    return civilCalendarDate(dateISO)?.getUTCDay() ?? null;
}

export function civilDateToEpochDay(dateISO) {
    const date = civilCalendarDate(dateISO);
    return date ? date.getTime() / MILLISECONDS_PER_DAY : null;
}

export function getBusinessStartInstant(dateISO, startMinutes) {
    const day = civilDateToEpochDay(dateISO);
    if (day === null || !Number.isInteger(startMinutes) || startMinutes < 0 || startMinutes >= 1440) return null;
    const wallTime = day * MILLISECONDS_PER_DAY + startMinutes * MILLISECONDS_PER_MINUTE;
    const clockAtUTC = getBusinessTime(new Date(wallTime));
    const localTime = civilDateToEpochDay(clockAtUTC.dateISO) * MILLISECONDS_PER_DAY + clockAtUTC.millisecondsOfDay;
    const instant = new Date(wallTime + (wallTime - localTime));
    return compareBusinessTime(dateISO, startMinutes, getBusinessTime(instant)) === 0 ? instant : null;
}

export function formatCivilDate(dateISO, options) {
    const date = civilCalendarDate(dateISO);
    return date ? new Intl.DateTimeFormat('es-DO', { ...options, timeZone: 'UTC' }).format(date) : '';
}
