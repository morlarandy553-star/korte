import { useState } from 'react';
import { getAppointmentServiceTerms, matchesAppointmentServiceTerms } from '../utils/appointmentService';

export function useAppointmentService(activeServices, initialService, resetKey) {
    const [selection, setSelection] = useState(() => ({
        resetKey,
        accepted: getAppointmentServiceTerms(initialService),
        unavailable: false,
    }));

    const activeSelection = selection.resetKey === resetKey ? selection : {
        resetKey,
        accepted: getAppointmentServiceTerms(initialService),
        unavailable: false,
    };
    const accepted = activeSelection.accepted;
    const current = accepted && getAppointmentServiceTerms(activeServices.find((service) => service.id === accepted.serviceId));

    function clearUnavailable() {
        setSelection({ resetKey, accepted: null, unavailable: true });
    }

    if (accepted && !current) {
        clearUnavailable();
    } else if (activeSelection !== selection) {
        setSelection(activeSelection);
    }

    function selectService(serviceId) {
        const terms = getAppointmentServiceTerms(activeServices.find((service) => service.id === serviceId));
        setSelection({ resetKey, accepted: terms, unavailable: !terms });
    }

    return {
        accepted,
        current,
        unavailable: activeSelection.unavailable || Boolean(accepted && !current),
        needsReview: Boolean(current && !matchesAppointmentServiceTerms(accepted, current)),
        selectService,
        clearUnavailable,
    };
}
