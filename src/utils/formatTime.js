import { isValidTime24 } from './availability.js';

const clock = new Intl.DateTimeFormat('es-DO', {
    hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'UTC',
});

// La hora ya es local. UTC evita que la zona del dispositivo desplace el valor civil.
export function formatTime12(time) {
    if (!isValidTime24(time)) return '';
    return clock.format(new Date(`2000-01-01T${time}:00Z`)).replace(/\s/g, ' ');
}
