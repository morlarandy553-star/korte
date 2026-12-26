import { useState } from 'react';
import {
    combineSelectedServicesTerms,
    getAppointmentServiceTerms,
    matchesAppointmentServiceTerms,
} from '../utils/appointmentService';

function buildInitialItems(initialService) {
    if (Array.isArray(initialService)) {
        return initialService.map(getAppointmentServiceTerms).filter(Boolean);
    }
    const single = getAppointmentServiceTerms(initialService);
    return single ? [single] : [];
}

export function useAppointmentService(activeServices, initialService, resetKey) {
    const [selection, setSelection] = useState(() => ({
        resetKey,
        items: buildInitialItems(initialService),
        unavailable: false,
    }));

    const activeSelection = selection.resetKey === resetKey
        ? selection
        : {
            resetKey,
            items: buildInitialItems(initialService),
            unavailable: false,
        };

    const acceptedItems = activeSelection.items;
    const resolvedCurrentItems = [];
    let missingAny = false;

    for (const item of acceptedItems) {
        const found = Array.isArray(activeServices)
            ? activeServices.find((service) => service?.id === item.serviceId)
            : null;
        const currentItem = getAppointmentServiceTerms(found);
        if (!currentItem) {
            missingAny = true;
            break;
        }
        resolvedCurrentItems.push(currentItem);
    }

    function clearUnavailable() {
        setSelection({ resetKey, items: [], unavailable: true });
    }

    if (acceptedItems.length > 0 && missingAny) {
        clearUnavailable();
    } else if (activeSelection !== selection) {
        setSelection(activeSelection);
    }

    const accepted = !missingAny ? combineSelectedServicesTerms(acceptedItems) : null;
    const current = !missingAny && resolvedCurrentItems.length > 0
        ? combineSelectedServicesTerms(resolvedCurrentItems)
        : null;

    function selectService(serviceId) {
        const found = Array.isArray(activeServices)
            ? activeServices.find((service) => service?.id === serviceId)
            : null;
        const primaryTerms = getAppointmentServiceTerms(found);
        if (!primaryTerms) {
            setSelection({ resetKey, items: [], unavailable: true });
            return;
        }
        const preservedExtras = acceptedItems
            .slice(1)
            .filter((item) => item.serviceId !== serviceId)
            .map((item) => {
                const activeExtra = activeServices.find((srv) => srv?.id === item.serviceId);
                return getAppointmentServiceTerms(activeExtra);
            })
            .filter(Boolean);
        setSelection({
            resetKey,
            items: [primaryTerms, ...preservedExtras],
            unavailable: false,
        });
    }

    function toggleService(serviceId) {
        const exists = acceptedItems.some((item) => item.serviceId === serviceId);
        if (exists) {
            const nextItems = acceptedItems.filter((item) => item.serviceId !== serviceId);
            setSelection({
                resetKey,
                items: nextItems,
                unavailable: false,
            });
            return;
        }
        const found = Array.isArray(activeServices)
            ? activeServices.find((service) => service?.id === serviceId)
            : null;
        const addedTerms = getAppointmentServiceTerms(found);
        if (!addedTerms) {
            setSelection({ resetKey, items: acceptedItems, unavailable: true });
            return;
        }
        setSelection({
            resetKey,
            items: [...acceptedItems, addedTerms],
            unavailable: false,
        });
    }

    function acceptCurrentTerms() {
        if (resolvedCurrentItems.length === 0 || missingAny) return;
        setSelection({
            resetKey,
            items: resolvedCurrentItems,
            unavailable: false,
        });
    }

    return {
        accepted,
        current,
        selectedIds: !missingAny ? acceptedItems.map((item) => item.serviceId) : [],
        unavailable: activeSelection.unavailable || Boolean(acceptedItems.length > 0 && missingAny),
        needsReview: Boolean(current && accepted && !matchesAppointmentServiceTerms(accepted, current)),
        selectService,
        toggleService,
        acceptCurrentTerms,
        clearUnavailable,
    };
}
