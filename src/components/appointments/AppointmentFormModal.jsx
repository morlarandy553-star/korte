import { useEffect, useRef, useState } from 'react';
import {
    normalizePhoneToE164,
    sanitizePhoneTyping,
    validatePhoneInput,
} from '../../utils/phone';
import './AppointmentFormModal.css';

function getTodayISO() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatPriceRD(amount) {
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function timeToMinutes(timeStr) {
    const [hours, minutes] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
}

function minutesToTime(totalMinutes) {
    const endHours = Math.floor(totalMinutes / 60) % 24;
    const endMinutes = totalMinutes % 60;
    return `${String(endHours).padStart(2, '0')}:${String(endMinutes).padStart(2, '0')}`;
}

export function AppointmentFormModal({
    isOpen,
    onClose,
    onSave,
    initialData,
    services,
    existingAppointments,
}) {
    const isRescheduling = Boolean(initialData);
    const today = getTodayISO();

    const defaultService =
        services.find((srv) => srv.id === initialData?.serviceId) || services[0] || null;

    const [clientName, setClientName] = useState(initialData?.clientName || '');
    const [clientPhone, setClientPhone] = useState(initialData?.clientPhone || '');
    const [serviceId, setServiceId] = useState(defaultService?.id || '');
    const [date, setDate] = useState(initialData?.date || today);
    const [startTime, setStartTime] = useState(initialData?.startTime || '10:00');
    const [notes, setNotes] = useState(initialData?.notes || '');
    const [errors, setErrors] = useState({});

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

    const selectedService =
        services.find((srv) => srv.id === serviceId) || defaultService;

    const resolvedPrice =
        isRescheduling && initialData?.serviceId === selectedService?.id
            ? initialData.price
            : selectedService?.price ?? 0;

    const resolvedDuration =
        isRescheduling && initialData?.serviceId === selectedService?.id
            ? initialData.durationMinutes
            : selectedService?.durationMinutes ?? 30;

    function handleSubmit(event) {
        event.preventDefault();
        const nextErrors = {};

        const trimmedName = clientName.trim();
        if (!trimmedName) {
            nextErrors.clientName = 'Ingresa el nombre del cliente.';
        }

        const phoneError = validatePhoneInput(clientPhone);
        const normalizedPhone = normalizePhoneToE164(clientPhone);
        if (phoneError || !normalizedPhone) {
            nextErrors.clientPhone = phoneError || 'Número de teléfono inválido.';
        }

        if (!selectedService) {
            nextErrors.serviceId = 'Selecciona un servicio disponible.';
        }

        if (!date) {
            nextErrors.date = 'Selecciona una fecha para la cita.';
        } else if (date < today) {
            nextErrors.date = 'No puedes agendar citas en fechas pasadas.';
        }

        if (!startTime) {
            nextErrors.startTime = 'Selecciona la hora de inicio.';
        }

        if (
            date &&
            startTime &&
            selectedService &&
            !nextErrors.date &&
            !nextErrors.startTime
        ) {
            const newStart = timeToMinutes(startTime);
            const newEnd = newStart + Number(resolvedDuration);

            const overlapping = existingAppointments.find((item) => {
                if (item.id === initialData?.id) return false;
                if (item.date !== date) return false;
                if (item.status === 'cancelled') return false;

                const itemStart = timeToMinutes(item.startTime);
                const itemEnd = itemStart + Number(item.durationMinutes);
                return newStart < itemEnd && newEnd > itemStart;
            });

            if (overlapping) {
                const busyEnd = minutesToTime(
                    timeToMinutes(overlapping.startTime) + Number(overlapping.durationMinutes)
                );
                nextErrors.startTime = `Choca con la cita de ${overlapping.clientName} (${overlapping.startTime} – ${busyEnd}).`;
            }
        }

        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            return;
        }

        onSave({
            clientName: trimmedName,
            clientPhone: normalizedPhone,
            serviceId: selectedService.id,
            serviceName: selectedService.name,
            price: Number(resolvedPrice),
            durationMinutes: Number(resolvedDuration),
            date,
            startTime,
            status: 'confirmed',
            notes: notes.trim(),
        });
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
                                ? 'Actualiza el horario o servicio manteniendo el historial del cliente.'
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
                    <div className="appointment-modal__row">
                        <div className="appointment-field">
                            <label htmlFor="appt-client-name" className="appointment-field__label">
                                Nombre del cliente *
                            </label>
                            <input
                                ref={nameInputRef}
                                id="appt-client-name"
                                type="text"
                                className="appointment-field__input"
                                placeholder="Ej. Carlos Pérez"
                                value={clientName}
                                aria-invalid={Boolean(errors.clientName)}
                                aria-describedby={
                                    errors.clientName ? 'appt-client-name-error' : undefined
                                }
                                onChange={(event) => {
                                    setClientName(event.target.value);
                                    if (errors.clientName) {
                                        setErrors((prev) => ({ ...prev, clientName: '' }));
                                    }
                                }}
                            />
                            {errors.clientName && (
                                <span
                                    id="appt-client-name-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {errors.clientName}
                                </span>
                            )}
                        </div>

                        <div className="appointment-field">
                            <label htmlFor="appt-client-phone" className="appointment-field__label">
                                WhatsApp / Teléfono *
                            </label>
                            <input
                                id="appt-client-phone"
                                type="tel"
                                className="appointment-field__input"
                                placeholder="Ej. 8095550142 o +18095550142"
                                value={clientPhone}
                                aria-invalid={Boolean(errors.clientPhone)}
                                aria-describedby={
                                    errors.clientPhone ? 'appt-client-phone-error' : undefined
                                }
                                onChange={(event) => {
                                    setClientPhone(sanitizePhoneTyping(event.target.value));
                                    if (errors.clientPhone) {
                                        setErrors((prev) => ({ ...prev, clientPhone: '' }));
                                    }
                                }}
                            />
                            {errors.clientPhone && (
                                <span
                                    id="appt-client-phone-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {errors.clientPhone}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="appointment-field">
                        <label htmlFor="appt-service" className="appointment-field__label">
                            Servicio *
                        </label>
                        <select
                            id="appt-service"
                            className="appointment-field__input"
                            value={serviceId}
                            aria-invalid={Boolean(errors.serviceId)}
                            onChange={(event) => {
                                setServiceId(event.target.value);
                                if (errors.serviceId || errors.startTime) {
                                    setErrors((prev) => ({
                                        ...prev,
                                        serviceId: '',
                                        startTime: '',
                                    }));
                                }
                            }}
                        >
                            {services.map((srv) => (
                                <option key={srv.id} value={srv.id}>
                                    {srv.name} — {formatPriceRD(srv.price)} ({srv.durationMinutes} min)
                                </option>
                            ))}
                        </select>
                        {selectedService && (
                            <span className="appointment-field__hint">
                                Tarifa congelada para esta cita:{' '}
                                <strong>{formatPriceRD(resolvedPrice)}</strong> · Duración:{' '}
                                <strong>{resolvedDuration} min</strong>
                            </span>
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
                                aria-invalid={Boolean(errors.date)}
                                aria-describedby={errors.date ? 'appt-date-error' : undefined}
                                onChange={(event) => {
                                    setDate(event.target.value);
                                    if (errors.date || errors.startTime) {
                                        setErrors((prev) => ({ ...prev, date: '', startTime: '' }));
                                    }
                                }}
                            />
                            {errors.date && (
                                <span
                                    id="appt-date-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {errors.date}
                                </span>
                            )}
                        </div>

                        <div className="appointment-field">
                            <label htmlFor="appt-start-time" className="appointment-field__label">
                                Hora de inicio *
                            </label>
                            <input
                                id="appt-start-time"
                                type="time"
                                className="appointment-field__input"
                                value={startTime}
                                aria-invalid={Boolean(errors.startTime)}
                                aria-describedby={
                                    errors.startTime ? 'appt-start-time-error' : undefined
                                }
                                onChange={(event) => {
                                    setStartTime(event.target.value);
                                    if (errors.startTime) {
                                        setErrors((prev) => ({ ...prev, startTime: '' }));
                                    }
                                }}
                            />
                            {errors.startTime && (
                                <span
                                    id="appt-start-time-error"
                                    className="appointment-field__error"
                                    role="alert"
                                >
                                    {errors.startTime}
                                </span>
                            )}
                        </div>
                    </div>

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
                            className="appointment-modal__btn appointment-modal__btn--primary"
                        >
                            {isRescheduling ? 'Guardar cambios' : 'Agendar cita'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
