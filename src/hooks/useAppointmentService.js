import { useState } from 'react';
import {
    combineSelectedServicesTerms,
    getAppointmentServiceTerms,
    matchesAppointmentServiceTerms,
    resolveServiceSelection,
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
        message: '',
    }));

    const activeSelection = selection.resetKey === resetKey
        ? selection
        : {
            resetKey,
            items: buildInitialItems(initialService),
            unavailable: false,
            message: '',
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
        setSelection({ resetKey, items: [], unavailable: true, message: '' });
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
            setSelection({ resetKey, items: [], unavailable: true, message: '' });
            return;
        }
        setSelection({
            resetKey,
            items: [primaryTerms],
            unavailable: false,
            message: '',
        });
    }

    function toggleService(serviceId) {
        const currentIds = acceptedItems.map((item) => item.serviceId);
        const resolved = resolveServiceSelection(currentIds, serviceId, activeServices);
        const nextItems = resolved.selectedIds
            .map((id) => activeServices.find((srv) => srv?.id === id))
            .map(getAppointmentServiceTerms)
            .filter(Boolean);

        if (resolved.selectedIds.length > 0 && nextItems.length === 0) {
            setSelection({ resetKey, items: acceptedItems, unavailable: true, message: '' });
            return;
        }

        setSelection({
            resetKey,
            items: nextItems,
            unavailable: false,
            message: resolved.message,
        });
    }

    function acceptCurrentTerms() {
        if (resolvedCurrentItems.length === 0 || missingAny) return;
        setSelection({
            resetKey,
            items: resolvedCurrentItems,
            unavailable: false,
            message: '',
        });
    }

    return {
        accepted,
        current,
        selectedIds: !missingAny ? acceptedItems.map((item) => item.serviceId) : [],
        selectionMessage: activeSelection.message || '',
        unavailable: activeSelection.unavailable || Boolean(acceptedItems.length > 0 && missingAny),
        needsReview: Boolean(current && accepted && !matchesAppointmentServiceTerms(accepted, current)),
        selectService,
        toggleService,
        acceptCurrentTerms,
        clearUnavailable,
    };
}
