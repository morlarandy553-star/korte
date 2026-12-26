function parseServiceNumber(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return NaN;
    return Number(value);
}

export function getAppointmentServiceTerms(service) {
    if (!service || typeof service.id !== 'string' || !service.id.trim()) return null;

    const serviceName = typeof service.name === 'string' ? service.name.trim() : '';
    const price = parseServiceNumber(service.price);
    const durationMinutes = parseServiceNumber(service.durationMinutes);
    const validPrice = Number.isFinite(price) && price >= 0 && Math.round(price * 100) / 100 === price;
    if (!serviceName || !validPrice || !Number.isFinite(durationMinutes) || durationMinutes <= 0) return null;

    return {
        serviceId: service.id,
        serviceName,
        serviceDescription: typeof service.description === 'string' ? service.description.trim() : '',
        price,
        durationMinutes,
    };
}

export function matchesAppointmentServiceTerms(accepted, current) {
    return Boolean(accepted && current && Object.keys(current).every((key) => accepted[key] === current[key]));
}

export const SERVICE_UNAVAILABLE_MESSAGE = 'El servicio seleccionado ya no está disponible. Selecciona otro servicio.';
export const SERVICE_TERMS_CHANGED_MESSAGE = 'Las condiciones del servicio cambiaron. Revisa y acepta los datos actualizados.';
