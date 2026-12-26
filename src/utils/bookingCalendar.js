import { getAppointmentInterval } from './availability.js';
import { getBusinessStartInstant, MILLISECONDS_PER_MINUTE } from './businessTime.js';

const encoder = new TextEncoder();

export function isCalendarAppointment({ status }) {
    return status === 'confirmed' || status === 'held';
}

function escapeCalendarText(text) {
    return text
        .replaceAll('\\', '\\\\')
        .replace(/\r\n|\r|\n/g, '\\n')
        .replaceAll(';', '\\;')
        .replaceAll(',', '\\,');
}

function foldCalendarLine(line) {
    let output = '';
    let octets = 0;
    for (const character of line) {
        const code = character.charCodeAt(0);
        // iCalendar content lines allow tabs. Line breaks in TEXT are already escaped.
        if ((code < 0x20 && code !== 0x09) || code === 0x7f) continue;
        const size = encoder.encode(character).length;
        if (octets + size > 75) {
            output += '\r\n ';
            octets = 1;
        }
        output += character;
        octets += size;
    }
    return output;
}

function calendarUtc(date) {
    return date.toISOString().replace(/[-:]|\.\d{3}(?=Z)/g, '');
}

async function calendarUid(id) {
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`korte-calendar:${id}`));
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex}@korte.local`;
}

export async function buildBookingCalendar({ shopName, address, appointments, now = new Date() }) {
    const events = await Promise.all(appointments.filter(isCalendarAppointment).map(async (appointment) => {
        const { id, date, serviceName, status, durationMinutes } = appointment;
        const interval = getAppointmentInterval(appointment);
        const start = interval && getBusinessStartInstant(date, interval.startMin);
        if (!start || !id || !serviceName) return [];
        const durationSeconds = Math.max(1, Math.round(Number(durationMinutes) * MILLISECONDS_PER_MINUTE / 1000));
        const end = new Date(start.getTime() + durationSeconds * 1000);
        if (start.getUTCFullYear() < 1 || end.getUTCFullYear() > 9999) return [];
        return [
            'BEGIN:VEVENT',
            `UID:${await calendarUid(id)}`,
            `DTSTAMP:${calendarUtc(now)}`,
            `DTSTART:${calendarUtc(start)}`,
            `DTEND:${calendarUtc(end)}`,
            `SUMMARY:${escapeCalendarText(`${serviceName} · ${shopName}`)}`,
            ...(address ? [`LOCATION:${escapeCalendarText(address)}`] : []),
            ...(status === 'held' ? ['STATUS:TENTATIVE'] : []),
            'END:VEVENT',
        ];
    }));
    const eventLines = events.flat();
    if (!eventLines.length) return null;
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Korte//Reservas//ES', ...eventLines, 'END:VCALENDAR', '']
        .map(foldCalendarLine).join('\r\n');
}
