export const DEFAULT_BOOKING_MESSAGE = '¡Hola! Puedes reservar tu próxima cita conmigo aquí:';
export const BOOKING_MESSAGE_MAX_LENGTH = 240;

export function buildBookingShareMessage(bookingUrl, introduction = DEFAULT_BOOKING_MESSAGE) {
    return `${introduction.trim() || DEFAULT_BOOKING_MESSAGE}\n${bookingUrl}`;
}

export function buildBookingWhatsappUrl(message) {
    const url = new URL('https://wa.me/');
    url.searchParams.set('text', message);
    return url.href;
}
