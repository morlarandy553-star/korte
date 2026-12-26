import { useEffect, useRef, useState } from 'react';
import { normalizePhoneToE164 } from '../../utils/phone';
import { cleanPersonName, findClientsByPhone, findUniqueRecordById, personNameKey, validateClientDetails } from '../../utils/clientIdentity';
import './AppointmentFormModal.css';
import { useAppointmentService } from '../../hooks/useAppointmentService';
import { useBusinessClock } from '../../hooks/useBusinessClock';
import { BOOKING_CHANNELS } from '../../utils/availability';
import { hasAppointmentStarted } from '../../utils/appointmentHistory';
import { getTodayISO, isValidISODate } from '../../utils/businessTime';
import { SERVICE_TERMS_CHANGED_MESSAGE, SERVICE_UNAVAILABLE_MESSAGE } from '../../utils/appointmentService';

function formatPriceRD(amount) {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) return 'Dato no disponible';
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function createIdempotencyKey() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseStrictNonNegativeNumber(value) {
    if (value === null || value === undefined || typeof value === 'boolean') {
        return null;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed === '') return null;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function AppointmentFormModal({
    isOpen,
    onClose,
    onSave,
    initialData,
    services,
    activeServices = services,
    getSlotsForDate,
    clients = [],
    mode,
    lockSlot = false,
    blockSlots,
    formatSlot = (slot) => slot,
}) {
    const isRescheduling = mode === 'reschedule';
    const [now, refreshClock] = useBusinessClock();
    const today = getTodayISO(now);

    const [clientName, setClientName] = useState(initialData?.clientName || '');
    const [clientPhone, setClientPhone] = useState(initialData?.clientPhone || '');
    const [contactName, setContactName] = useState(initialData?.contactName || '');
    const [clientChoice, setClientChoice] = useState(null);
    const [date, setDate] = useState(initialData?.date || today);
    const [startTime, setStartTime] = useState(initialData?.startTime || '');
    const [notes, setNotes] = useState(initialData?.notes || '');
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});
    const [slotUnlocked, setSlotUnlocked] = useState(false);
    const [isWalkIn, setIsWalkIn] = useState(Boolean(initialData?.isWalkIn || initialData?.source === 'walk_in'));
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submittingRef = useRef(false);
    const idempotencyKeyRef = useRef(null);

    const initialAppointmentId = initialData?.id ?? null;
    const initialClientName = initialData?.clientName ?? '';
    const initialClientPhone = initialData?.clientPhone ?? '';
    const initialContactName = initialData?.contactName ?? '';
    const initialServiceId = initialData?.serviceId ?? '';
    const initialDate = initialData?.date ?? '';
    const initialStartTime = initialData?.startTime ?? '';
    const initialNotes = initialData?.notes ?? '';
    const initialIsWalkIn = Boolean(initialData?.isWalkIn || initialData?.source === 'walk_in');

    const resetKey = isOpen
        ? JSON.stringify([
              isRescheduling,
              initialAppointmentId,
              initialClientName,
              initialClientPhone,
              initialContactName,
              initialServiceId,
              initialDate,
              initialStartTime,
              initialNotes,
              initialIsWalkIn,
          ])
        : 'closed';

    const [prevResetKey, setPrevResetKey] = useState(resetKey);
    const slotLocked = lockSlot && !slotUnlocked && !isWalkIn;
    const block = slotLocked ? blockSlots : null;
    const slotServices = block ? block.find((row) => row.time === startTime)?.compatibleServices ?? [] : services;
    const offeredServices = (slotLocked ? slotServices : activeServices).filter((service) =>
        activeServices.some((active) => active.id === service.id)
    );
    const initialService = isRescheduling ? null : initialServiceId
        ? offeredServices.find((service) => service.id === initialServiceId)
        : offeredServices[0];
    const selection = useAppointmentService(activeServices, initialService, resetKey);

    if (prevResetKey !== resetKey) {
        setPrevResetKey(resetKey);
        if (isOpen) {
            setClientName(initialClientName);
            setClientPhone(initialClientPhone);
            setContactName(initialContactName);
            setClientChoice(null);
            setDate(initialDate || today);
            setStartTime(initialStartTime);
            setNotes(initialNotes);
            setErrors({});
            setTouched({});
            setSlotUnlocked(false);
            setIsWalkIn(initialIsWalkIn);
            setIsSubmitting(false);
        }
    }

    useEffect(() => {
        submittingRef.current = false;
        idempotencyKeyRef.current = null;
    }, [resetKey]);

    const dialogRef = useRef(null);
    const nameInputRef = useRef(null);
    const previousFocusRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return undefined;

        previousFocusRef.current = document.activeElement;
        const focusTimer = window.setTimeout(() => {
            nameInputRef.current?.focus();
        }, 0);

        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
                return;
            }

            if (event.key !== 'Tab' || !dialogRef.current) return;

            const focusable = dialogRef.current.querySelectorAll(
                'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            if (focusable.length === 0) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            window.clearTimeout(focusTimer);
            document.removeEventListener('keydown', handleKeyDown);
            if (previousFocusRef.current instanceof HTMLElement) {
                previousFocusRef.current.focus();
            }
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const historicalServiceId =
        typeof initialData?.serviceId === 'string' ? initialData.serviceId.trim() : '';
    const historicalServiceName =
        typeof initialData?.serviceName === 'string' ? initialData.serviceName.trim() : '';
    const historicalPrice = isRescheduling
        ? parseStrictNonNegativeNumber(initialData?.price)
        : null;
    const rawHistoricalDuration = isRescheduling
        ? parseStrictNonNegativeNumber(initialData?.durationMinutes)
        : null;
    const historicalDuration =
        rawHistoricalDuration !== null && rawHistoricalDuration > 0
            ? rawHistoricalDuration
            : null;

    const hasValidHistoricalSnapshot =
        Boolean(historicalServiceId) &&
        Boolean(historicalServiceName) &&
        historicalPrice !== null &&
        historicalDuration !== null;

    const currentTerms = selection.current;
    const selectedIds = Array.isArray(selection.selectedIds)
        ? selection.selectedIds
        : currentTerms?.serviceId
            ? [currentTerms.serviceId]
            : [];
    const primaryServiceId = selectedIds[0] ?? '';
    const selectedService = currentTerms && offeredServices.find((service) => service.id === primaryServiceId);
    const extraServiceCandidates = !isRescheduling && primaryServiceId
        ? activeServices.filter((service) => service.id !== primaryServiceId)
        : [];
    const resolvedPrice = isRescheduling ? historicalPrice : currentTerms?.price ?? null;
    const resolvedDuration = isRescheduling ? historicalDuration : currentTerms?.durationMinutes ?? null;
    const phoneOptional = isRescheduling ? initialIsWalkIn : isWalkIn;
    const canEditNameInReschedule = isRescheduling && initialData?.clientId === null;
    const matches = isRescheduling || (isWalkIn && !clientPhone.trim()) ? [] : findClientsByPhone(clients, clientPhone);
    const selectedClient = findUniqueRecordById(clients, clientChoice?.clientId);
    const possibleDuplicate = !selectedClient && matches.some((client) => personNameKey(client.name) === personNameKey(clientName));
    const checked = validateClientDetails(
        { name: selectedClient?.name ?? clientName, phone: clientPhone, contactName },
        { phoneOptional },
    );
    const nameChanged = clientName !== initialClientName;
    const phoneChanged = clientPhone !== initialClientPhone;
    const contactChanged = contactName !== initialContactName;
    const clientNameError = (!isRescheduling || (canEditNameInReschedule && nameChanged)) && checked.errors.name;
    const clientPhoneError = (!isRescheduling || phoneChanged) && checked.errors.phone;
    const contactNameError = (!isRescheduling || contactChanged) && checked.errors.contactName;
    const needsClientChoice = !isRescheduling && !selectedClient &&
        (clientChoice?.clientId || (matches.length > 0 && !clientChoice?.createNewClient));
    const catalogError = (selection.unavailable && SERVICE_UNAVAILABLE_MESSAGE) ||
        (!activeServices.length && 'No hay servicios activos para agendar.') ||
        (selection.needsReview && SERVICE_TERMS_CHANGED_MESSAGE) ||
        (slotLocked && !selectedService && 'Elige otro servicio o cambia la fecha u hora.');
    const serviceError = isRescheduling
        ? !hasValidHistoricalSnapshot && 'La cita tiene datos históricos de servicio incompletos y no puede reprogramarse.'
        : catalogError;
    const dateError = !isValidISODate(date) ? 'Selecciona una fecha válida para la cita.' : '';
    const canCheckSlots = !dateError && (isRescheduling ? hasValidHistoricalSnapshot : selectedService);
    const activeCreateChannel = isWalkIn ? BOOKING_CHANNELS.WALK_IN : BOOKING_CHANNELS.PANEL;
    const availability = canCheckSlots
        ? isRescheduling
            ? getSlotsForDate(date, resolvedDuration, initialAppointmentId, now)
            : getSlotsForDate(date, resolvedDuration, null, now, activeCreateChannel)
        : null;
    const rawSlots = availability?.slots ?? [];
    const keepsStartedOriginalSlot = Boolean(
        isRescheduling &&
        date === initialDate &&
        initialStartTime &&
        startTime === initialStartTime &&
        hasAppointmentStarted(initialData, now)
    );
    const slots = keepsStartedOriginalSlot && !rawSlots.includes(initialStartTime)
        ? [initialStartTime, ...rawSlots]
        : rawSlots;
    const effectiveStartTime = slots.includes(startTime) ? startTime : '';
    const slotMessage = errors.slot || (block && !slotServices.length && 'La hora seleccionada ya no está disponible.') ||
        (!keepsStartedOriginalSlot && availability?.reason) ||
        (availability && startTime && !effectiveStartTime ? 'La hora seleccionada ya no está disponible.' : '');
    const canSave = !clientNameError && !clientPhoneError && !contactNameError && !needsClientChoice &&
        !serviceError && !dateError && Boolean(effectiveStartTime) && !errors.slot;

    function markTouched(field) {
        setTouched((previous) => ({ ...previous, [field]: true }));
    }

    const visibleNameError = touched.name && clientNameError;
    const visiblePhoneError = touched.phone && clientPhoneError;
    const visibleContactError = touched.contact && contactNameError;

    function chooseExistingClient(client) {
        setClientChoice({ clientId: client.id });
        setClientName(client.name);
        setContactName(client.contactName || '');
        setErrors((previous) => ({ ...previous, submit: '' }));
    }

    function handlePhoneChange(value) {
        if (clientChoice?.createNewClient && normalizePhoneToE164(value) !== normalizePhoneToE164(clientPhone)) setClientChoice(null);
        setClientPhone(value);
        setErrors((previous) => ({ ...previous, submit: '' }));
    }

    function chooseService(serviceId) {
        if (!slotLocked && serviceId !== primaryServiceId) setStartTime('');
        selection.selectService(serviceId);
        setErrors({});
    }

    function toggleExtraService(serviceId) {
        if (!slotLocked) setStartTime('');
        selection.toggleService(serviceId);
        setErrors({});
    }

    function acceptUpdatedServiceTerms() {
        if (typeof selection.acceptCurrentTerms === 'function') {
            selection.acceptCurrentTerms();
        } else if (primaryServiceId) {
            selection.selectService(primaryServiceId);
        }
        setErrors({});
    }

    function unlockSlot() {
        setSlotUnlocked(true);
        if (errors.slot) setStartTime('');
        setErrors({});
    }

    function handleToggleWalkIn(nextWalkIn) {
        setIsWalkIn(nextWalkIn);
        setErrors({});
        if (nextWalkIn) {
            setSlotUnlocked(true);
            if (resolvedDuration && isValidISODate(date)) {
                const walkInSlots = getSlotsForDate(date, resolvedDuration, null, now, BOOKING_CHANNELS.WALK_IN)?.slots ?? [];
                if (walkInSlots.length > 0 && !walkInSlots.includes(startTime)) {
                    setStartTime(walkInSlots[0]);
                }
            }
        } else if (startTime) {
            const panelSlots = resolvedDuration && isValidISODate(date)
                ? (getSlotsForDate(date, resolvedDuration, null, now, BOOKING_CHANNELS.PANEL)?.slots ?? [])
                : [];
            if (!panelSlots.includes(startTime)) {
                setStartTime('');
            }
        }
    }

    function applySaveResult(result) {
        if (result?.ok === true) {
            idempotencyKeyRef.current = createIdempotencyKey();
            return;
        }
        if (result?.ok === false) {
            if (result.code === 'SERVICE_UNAVAILABLE') {
                selection.clearUnavailable();
                setErrors({});
            } else if (result.code === 'SLOT_UNAVAILABLE') {
                if (!slotLocked) setStartTime('');
                setErrors({ slot: result.error || 'La hora seleccionada ya no está disponible.' });
                refreshClock();
            } else {
                if (result.code === 'CLIENT_SELECTION_REQUIRED') setClientChoice(null);
                setErrors({ submit: result.error || 'No se pudo guardar la cita.' });
            }
        }
    }

    function handleSubmit(event) {
        event.preventDefault();
        if (!canSave || submittingRef.current) return;

        const rawAccepted = isRescheduling ? {
            serviceId: historicalServiceId,
            serviceName: historicalServiceName,
            price: historicalPrice,
            durationMinutes: historicalDuration,
        } : selection.accepted;
        const { serviceIds: acceptedServiceIds, ...serviceTerms } = rawAccepted || {};

        idempotencyKeyRef.current ??= createIdempotencyKey();
        const payload = {
            clientName: isRescheduling && !canEditNameInReschedule ? initialClientName : checked.client.name,
            clientPhone: isRescheduling && !phoneChanged ? initialData?.clientPhone : checked.client.phone,
            ...((isRescheduling ? contactChanged : checked.client.contactName) ? { contactName: cleanPersonName(contactName) } : {}),
            ...(!isRescheduling && clientChoice),
            ...(!isRescheduling && isWalkIn ? { channel: BOOKING_CHANNELS.WALK_IN } : {}),
            ...(Array.isArray(acceptedServiceIds) && acceptedServiceIds.length > 1 ? { serviceIds: acceptedServiceIds } : {}),
            ...serviceTerms,
            date,
            startTime: effectiveStartTime,
            status: 'confirmed',
            notes: notes.trim(),
            idempotencyKey: idempotencyKeyRef.current,
        };

        submittingRef.current = true;
        setIsSubmitting(true);

        let pending;
        try {
            pending = onSave(payload);
        } catch (err) {
            submittingRef.current = false;
            setIsSubmitting(false);
            throw err;
        }

        if (pending && typeof pending.then === 'function') {
            pending
                .then((res) => applySaveResult(res))
                .finally(() => {
                    submittingRef.current = false;
                    setIsSubmitting(false);
                });
            return;
        }

        submittingRef.current = false;
        setIsSubmitting(false);
        applySaveResult(pending);
    }

    return (
        <div
            className="appointment-modal-backdrop"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                ref={dialogRef}
                className="appointment-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="appointment-modal-title"
            >
                <div className="appointment-modal__header">
                    <div>
                        <h2 id="appointment-modal-title" className="appointment-modal__title">
                            {isRescheduling ? 'Reprogramar cita' : 'Nueva cita'}
                        </h2>
                        <p className="appointment-modal__subtitle">
                            {isRescheduling
                                ? 'Modifica la fecha u horario conservando el servicio y su tarifa histórica.'
                                : 'La cita quedará confirmada automáticamente con tarifa y duración congeladas.'}
                        </p>
                    </div>

                    <button
                        type="button"
                        className="appointment-modal__close"
                        aria-label="Cerrar formulario de cita"
                        onClick={onClose}
                    >
                        ×
                    </button>
                </div>

                <form className="appointment-modal__form" onSubmit={handleSubmit} noValidate>
                    {!isRescheduling && (
                        <label className="appointment-walkin-toggle" htmlFor="appt-walk-in">
                            <input
                                id="appt-walk-in"
                                type="checkbox"
                                checked={isWalkIn}
                                onChange={(event) => handleToggleWalkIn(event.target.checked)}
                            />
                            <span className="appointment-walkin-toggle__copy">
                                <strong>Cliente presencial / Walk-in</strong>
                                <small>Permite iniciar en cualquier minuto libre y hace opcional el teléfono.</small>
                            </span>
                        </label>
                    )}

                    <div className="appointment-modal__row">
                        <div className="appointment-field">
                            <label htmlFor="appt-client-name" className="appointment-field__label">
                                Nombre de quien recibe el servicio *
                            </label>
                            <input
                                ref={nameInputRef}
                                id="appt-client-name"
                                type="text"
                                className="appointment-field__input"
                                placeholder="Ej. Carlos Pérez"
                                value={selectedClient?.name ?? clientName}
                                readOnly={(isRescheduling && !canEditNameInReschedule) || Boolean(selectedClient)}
                                aria-required="true"
                                aria-invalid={Boolean(visibleNameError)}
                                aria-describedby={visibleNameError ? 'appt-client-name-error' : undefined}
                                onBlur={() => markTouched('name')}
                                onChange={(event) => {
                                    setClientName(event.target.value);
                                    setErrors((previous) => ({ ...previous, submit: '' }));
                                }}
                            />
                            {visibleNameError && (
                                <span
                                    id="appt-client-name-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {visibleNameError}
                                </span>
                            )}
                        </div>

                        <div className="appointment-field">
                            <label htmlFor="appt-client-phone" className="appointment-field__label">
                                {phoneOptional ? 'WhatsApp / Teléfono de contacto (opcional)' : 'WhatsApp / Teléfono de contacto *'}
                            </label>
                            <input
                                id="appt-client-phone"
                                type="tel"
                                className="appointment-field__input"
                                placeholder="Ej. 8095550142 o +18095550142"
                                value={clientPhone}
                                aria-required={!phoneOptional}
                                aria-invalid={Boolean(visiblePhoneError)}
                                aria-describedby={visiblePhoneError ? 'appt-client-phone-error' : undefined}
                                onBlur={() => markTouched('phone')}
                                onChange={(event) => handlePhoneChange(event.target.value)}
                            />
                            {visiblePhoneError && (
                                <span
                                    id="appt-client-phone-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {visiblePhoneError}
                                </span>
                            )}
                        </div>
                    </div>

                    {!isRescheduling && (matches.length > 0 || selectedClient || needsClientChoice) && (
                        <fieldset className="appointment-field" aria-describedby={needsClientChoice ? 'appt-client-choice' : undefined}>
                            <legend>Identidad del cliente</legend>
                            {needsClientChoice && <p id="appt-client-choice" role="status">Selecciona una ficha o indica que es otra persona con ese teléfono.</p>}
                            {selectedClient && <p role="status">Ficha seleccionada: {selectedClient.name}</p>}
                            {matches.length > 0 && <p>Fichas con este teléfono</p>}
                            {matches.map((client) => (
                                <button key={client.id} type="button" className={`appointment-modal__btn ${selectedClient?.id === client.id ? 'appointment-modal__btn--primary' : 'appointment-modal__btn--secondary'}`}
                                    aria-pressed={selectedClient?.id === client.id} onClick={() => chooseExistingClient(client)}>
                                    {client.name}{client.contactName && ` · Contacto: ${client.contactName}`}
                                    {client.lastVisit && ` · Última visita: ${client.lastVisit}`}
                                </button>
                            ))}
                            <button type="button" className={`appointment-modal__btn ${clientChoice?.createNewClient ? 'appointment-modal__btn--primary' : 'appointment-modal__btn--secondary'}`}
                                aria-pressed={Boolean(clientChoice?.createNewClient)} onClick={() => {
                                    setClientChoice({ createNewClient: true });
                                    setErrors((previous) => ({ ...previous, submit: '' }));
                                }}>
                                Registrar otra persona
                            </button>
                            {possibleDuplicate && <p className="appointment-field__hint" role="status">Posible duplicado: ya existe una ficha con este nombre y teléfono.</p>}
                        </fieldset>
                    )}

                    <div className="appointment-field">
                        <label htmlFor="appt-contact-name" className="appointment-field__label">Nombre de contacto (opcional)</label>
                        <input id="appt-contact-name" className="appointment-field__input" value={contactName}
                            aria-invalid={Boolean(visibleContactError)} aria-describedby={visibleContactError ? 'appt-contact-error' : undefined}
                            onBlur={() => markTouched('contact')} onChange={(event) => {
                                setContactName(event.target.value);
                                setErrors((previous) => ({ ...previous, submit: '' }));
                            }} />
                        {visibleContactError && <span id="appt-contact-error" className="appointment-field__error" role="alert">{visibleContactError}</span>}
                    </div>

                    <div className="appointment-field">
                        <label htmlFor="appt-service" className="appointment-field__label">
                            Servicio *
                        </label>
                        {block && <span className="appointment-field__hint">
                            Los servicios disponibles dependen de la hora que elijas en este bloque.
                        </span>}
                        {isRescheduling ? (
                            <input
                                id="appt-service"
                                type="text"
                                className="appointment-field__input"
                                aria-invalid={Boolean(serviceError)}
                                aria-describedby={
                                    serviceError ? 'appt-service-error' : undefined
                                }
                                value={`${historicalServiceName || 'Dato no disponible'} — ${formatPriceRD(resolvedPrice)} (${resolvedDuration !== null ? `${resolvedDuration} min` : 'Dato no disponible'})`}
                                disabled
                                readOnly
                            />
                        ) : (
                            <select
                                id="appt-service"
                                className="appointment-field__input"
                                value={selectedService?.id || ''}
                                aria-required="true"
                                aria-invalid={Boolean(serviceError)}
                                aria-describedby={
                                    serviceError ? 'appt-service-error' : undefined
                                }
                                onChange={(event) => chooseService(event.target.value)}
                            >
                                {!selectedService && <option value="" disabled>Selecciona un servicio</option>}
                                {offeredServices.map((srv) => (
                                    <option key={srv.id} value={srv.id}>
                                        {srv.name} — {formatPriceRD(srv.price)} ({srv.durationMinutes} min)
                                    </option>
                                ))}
                            </select>
                        )}
                        {!isRescheduling && extraServiceCandidates.length > 0 && (
                            <div
                                className="appointment-extra-services"
                                role="group"
                                aria-label="Servicios adicionales para combinar"
                            >
                                <span className="appointment-extra-services__title">
                                    Combinar servicios adicionales (opcional)
                                </span>
                                {extraServiceCandidates.map((srv) => {
                                    const checkedExtra = selectedIds.includes(srv.id);
                                    return (
                                        <label key={srv.id} className="appointment-extra-services__item">
                                            <input
                                                type="checkbox"
                                                data-extra-service-id={srv.id}
                                                checked={checkedExtra}
                                                onChange={() => toggleExtraService(srv.id)}
                                            />
                                            <span>
                                                {srv.name} — +{formatPriceRD(srv.price)} (+{srv.durationMinutes} min)
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                        {serviceError && (
                            <span id="appt-service-error" className="appointment-field__error" role="alert">{serviceError}</span>
                        )}
                        {(isRescheduling || currentTerms) && (
                            <span className="appointment-field__hint" data-testid="appt-accumulated-summary">
                                {isRescheduling ? 'Tarifa histórica:' : `${currentTerms.serviceName}:`}{' '}
                                <strong>{formatPriceRD(resolvedPrice)}</strong> · Duración total:{' '}
                                <strong>
                                    {resolvedDuration !== null
                                        ? `${resolvedDuration} min`
                                        : 'Dato no disponible'}
                                </strong>
                            </span>
                        )}
                        {currentTerms?.serviceDescription && (
                            <span className="appointment-field__hint">{currentTerms.serviceDescription}</span>
                        )}
                        {selection.needsReview && (
                            <button type="button" className="appointment-modal__btn appointment-modal__btn--secondary"
                                onClick={acceptUpdatedServiceTerms}>
                                Aceptar condiciones actualizadas
                            </button>
                        )}
                    </div>

                    <div className="appointment-modal__row">
                        <div className="appointment-field">
                            <label htmlFor="appt-date" className="appointment-field__label">
                                Fecha *
                            </label>
                            <input
                                id="appt-date"
                                type="date"
                                min={today}
                                className="appointment-field__input"
                                value={date}
                                readOnly={slotLocked}
                                aria-required="true"
                                aria-invalid={Boolean(dateError)}
                                aria-describedby={dateError ? 'appt-date-error' : undefined}
                                onChange={(event) => {
                                    setDate(event.target.value);
                                    setStartTime('');
                                    setErrors({});
                                }}
                            />
                            {dateError && (
                                <span
                                    id="appt-date-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {dateError}
                                </span>
                            )}
                        </div>

                        <div className="appointment-field">
                            <label htmlFor="appt-start-time" className="appointment-field__label">
                                Hora de inicio *
                            </label>
                            {isWalkIn ? (
                                <input
                                    id="appt-start-time"
                                    type="time"
                                    step="60"
                                    className="appointment-field__input"
                                    value={startTime}
                                    aria-required="true"
                                    aria-invalid={Boolean(slotMessage)}
                                    aria-describedby={slotMessage ? 'appt-start-time-error' : undefined}
                                    onChange={(event) => {
                                        setStartTime(event.target.value);
                                        setErrors({});
                                    }}
                                />
                            ) : slotLocked && !block ? (
                                <input id="appt-start-time" className="appointment-field__input" value={startTime}
                                    readOnly aria-invalid={Boolean(slotMessage)}
                                    aria-describedby={slotMessage ? 'appt-start-time-error' : undefined} />
                            ) : (
                                <select id="appt-start-time" name={block ? 'startTime' : undefined} autoComplete={block ? 'off' : undefined}
                                    className="appointment-field__input" value={block && slotServices.length ? startTime : effectiveStartTime}
                                    aria-required="true" aria-invalid={Boolean(slotMessage)}
                                    aria-describedby={slotMessage ? 'appt-start-time-error' : undefined}
                                    onChange={(event) => {
                                        setStartTime(event.target.value);
                                        setErrors({});
                                    }}>
                                    <option value="" disabled>Selecciona una hora disponible</option>
                                    {(block ? block.map((row) => row.time) : slots).map((slot) => (
                                        <option key={slot} value={slot}>{formatSlot(slot)}</option>
                                    ))}
                                </select>
                            )}
                            {isWalkIn && slots.length > 0 && !effectiveStartTime && (
                                <span className="appointment-field__hint">
                                    Próximo minuto libre sugerido:{' '}
                                    <button
                                        type="button"
                                        className="appointment-modal__btn appointment-modal__btn--secondary"
                                        onClick={() => {
                                            setStartTime(slots[0]);
                                            setErrors({});
                                        }}
                                    >
                                        Usar {formatSlot(slots[0])}
                                    </button>
                                </span>
                            )}
                            {slotMessage && (
                                <span
                                    id="appt-start-time-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {slotMessage}
                                </span>
                            )}
                        </div>
                    </div>
                    {slotLocked && activeServices.length > 0 && (block || !selectedService || slotMessage) && (
                        <button type="button" className="appointment-modal__btn appointment-modal__btn--secondary"
                            onClick={unlockSlot}>
                            Cambiar fecha u hora
                        </button>
                    )}

                    <div className="appointment-field">
                        <label htmlFor="appt-notes" className="appointment-field__label">
                            Notas del corte o referencia (opcional)
                        </label>
                        <textarea
                            id="appt-notes"
                            rows={2}
                            className="appointment-field__textarea"
                            placeholder="Ej. Fade bajo con navaja, escribió por WhatsApp..."
                            value={notes}
                            onChange={(event) => setNotes(event.target.value)}
                        />
                    </div>

                    {errors.submit && errors.submit !== slotMessage && !serviceError && !needsClientChoice && (
                        <p className="appointment-field__error" role="alert">{errors.submit}</p>
                    )}
                    <div className="appointment-modal__footer">
                        <button
                            type="button"
                            className="appointment-modal__btn appointment-modal__btn--secondary"
                            onClick={onClose}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={!canSave || isSubmitting}
                            aria-busy={isSubmitting}
                            className="appointment-modal__btn appointment-modal__btn--primary"
                        >
                            {isSubmitting ? 'Guardando…' : isRescheduling ? 'Guardar cambios' : 'Agendar cita'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
