function parseServiceNumber(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return NaN;
    return Number(value);
}

function normalizeServiceCategoryText(value) {
    return typeof value === 'string'
        ? value
            .normalize('NFD')
            .replace(/\p{M}/gu, '')
            .toLowerCase()
            .trim()
        : '';
}

const SERVICE_CATEGORY_PATTERNS = [
    ['corte', /\b(cortes?|fade|taper|cerquillo|degradado)\b/],
    ['barba', /\b(barbas?|afeitado)\b/],
    ['cejas', /\bcejas?\b/],
    ['mascarilla', /\bmascarillas?\b/],
    ['lavado', /\blavados?\b/],
];

function isComboService(service) {
    if (!service || typeof service !== 'object') return false;
    if (service.isCombo === true || service.is_combo === true) return true;
    const includes = service.includesServiceIds ?? service.includes_service_ids;
    if (Array.isArray(includes) && includes.length > 0) return true;
    const name = normalizeServiceCategoryText(service.name ?? service.serviceName);
    return name.includes('+') || /\b(combo|paquete|completo)\b/.test(name);
}

function getServiceCategories(service) {
    const name = normalizeServiceCategoryText(service?.name ?? service?.serviceName);
    const categories = new Set();
    for (const [category, pattern] of SERVICE_CATEGORY_PATTERNS) {
        if (pattern.test(name)) {
            categories.add(category);
        }
    }
    return categories;
}

function servicesConflict(serviceA, serviceB) {
    if (!serviceA || !serviceB || serviceA.id === serviceB.id) return false;

    const includesA = serviceA.includesServiceIds ?? serviceA.includes_service_ids;
    const includesB = serviceB.includesServiceIds ?? serviceB.includes_service_ids;
    if (Array.isArray(includesA) && includesA.includes(serviceB.id)) return true;
    if (Array.isArray(includesB) && includesB.includes(serviceA.id)) return true;

    const conflictsA = serviceA.conflictsWith ?? serviceA.conflicts_with;
    const conflictsB = serviceB.conflictsWith ?? serviceB.conflicts_with;
    if (Array.isArray(conflictsA) && conflictsA.includes(serviceB.id)) return true;
    if (Array.isArray(conflictsB) && conflictsB.includes(serviceA.id)) return true;

    const catsA = getServiceCategories(serviceA);
    const catsB = getServiceCategories(serviceB);
    if (catsA.size === 0 || catsB.size === 0) return false;

    const sharesCategory = [...catsA].some((cat) => catsB.has(cat));
    if (!sharesCategory) return false;

    // Evita combinar un combo con un servicio incluido (o dos servicios de la misma categoría básica)
    return isComboService(serviceA) || isComboService(serviceB) || sharesCategory;
}

/**
 * Resuelve la selección múltiple de servicios evitando doble cobro o combinaciones
 * redundantes (p. ej. "Corte adultos" + "Corte + Barba").
 */
export function resolveServiceSelection(currentIds, toggledId, services) {
    const safeCurrent = Array.isArray(currentIds)
        ? currentIds.filter((id) => typeof id === 'string' && id.trim())
        : [];
    const safeServices = Array.isArray(services) ? services : [];
    const toggledService = safeServices.find((srv) => srv?.id === toggledId);

    if (!toggledService) {
        return {
            selectedIds: safeCurrent,
            replacedIds: [],
            replacedNames: [],
            message: '',
        };
    }

    if (safeCurrent.includes(toggledId)) {
        return {
            selectedIds: safeCurrent.filter((id) => id !== toggledId),
            replacedIds: [],
            replacedNames: [],
            message: '',
        };
    }

    const replacedIds = [];
    const replacedNames = [];
    const keptIds = [];

    for (const existingId of safeCurrent) {
        const existingService = safeServices.find((srv) => srv?.id === existingId);
        if (existingService && servicesConflict(toggledService, existingService)) {
            replacedIds.push(existingId);
            replacedNames.push(existingService.name || existingService.serviceName || existingId);
        } else {
            keptIds.push(existingId);
        }
    }

    const selectedIds = [...keptIds, toggledId];
    let message = '';
    if (replacedNames.length > 0) {
        const joinedReplaced = replacedNames.join(', ');
        message = isComboService(toggledService)
            ? `Se desmarcó ${joinedReplaced} porque ya está incluido en ${toggledService.name}.`
            : `Se reemplazó ${joinedReplaced} por ${toggledService.name} para evitar cobrar el mismo servicio dos veces.`;
    }

    return {
        selectedIds,
        replacedIds,
        replacedNames,
        message,
    };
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
