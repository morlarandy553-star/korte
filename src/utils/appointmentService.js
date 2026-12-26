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

/**
 * Combina uno o varios servicios seleccionados para una misma cita individual:
 * - Suma precios exactos en centavos (Math.round(price * 100)).
 * - Suma durationMinutes totales.
 * - Rechaza entradas vacías, servicios inválidos o serviceId duplicados.
 */
export function combineSelectedServicesTerms(selectedServices) {
    if (!Array.isArray(selectedServices) || selectedServices.length === 0) return null;

    const termsList = [];
    const seenIds = new Set();

    for (const raw of selectedServices) {
        if (!raw || typeof raw !== 'object') return null;
        const candidate = Object.hasOwn(raw, 'id')
            ? raw
            : {
                id: raw.serviceId,
                name: raw.serviceName,
                description: raw.serviceDescription,
                price: raw.price,
                durationMinutes: raw.durationMinutes,
            };
        const terms = getAppointmentServiceTerms(candidate);
        if (!terms || seenIds.has(terms.serviceId)) return null;
        seenIds.add(terms.serviceId);
        termsList.push(terms);
    }

    const totalCents = termsList.reduce((sum, item) => sum + Math.round(item.price * 100), 0);
    const durationMinutes = termsList.reduce((sum, item) => sum + item.durationMinutes, 0);
    if (!Number.isSafeInteger(totalCents) || totalCents < 0 || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
        return null;
    }

    const serviceIds = termsList.map((item) => item.serviceId);
    return {
        serviceId: termsList.length === 1 ? termsList[0].serviceId : serviceIds.join('+'),
        serviceIds,
        serviceName: termsList.map((item) => item.serviceName).join(' + '),
        serviceDescription: termsList.length === 1
            ? termsList[0].serviceDescription
            : termsList.map((item) => item.serviceDescription).filter(Boolean).join(' · '),
        price: totalCents / 100,
        durationMinutes,
    };
}

function valuesMatch(acceptedValue, currentValue) {
    if (Array.isArray(currentValue)) {
        if (!Array.isArray(acceptedValue)) return currentValue.length === 1;
        return (
            acceptedValue.length === currentValue.length &&
            currentValue.every((item, idx) => acceptedValue[idx] === item)
        );
    }
    return acceptedValue === currentValue;
}

export function matchesAppointmentServiceTerms(accepted, current) {
    return Boolean(
        accepted &&
        current &&
        Object.keys(current).every((key) => valuesMatch(accepted[key], current[key]))
    );
}

export const SERVICE_UNAVAILABLE_MESSAGE = 'El servicio seleccionado ya no está disponible. Selecciona otro servicio.';
export const SERVICE_TERMS_CHANGED_MESSAGE = 'Las condiciones del servicio cambiaron. Revisa y acepta los datos actualizados.';
