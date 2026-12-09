import { useMemo, useState } from 'react';
import { useKorte } from '../context/useKorte';
import { getTodayISO } from '../utils/availability';
import {
    buildWhatsappUrl,
    formatPhoneForDisplay,
    normalizePhoneToE164,
    sanitizePhoneTyping,
    validatePhoneInput,
} from '../utils/phone';
import './Reservar.css';

function formatPriceRD(amount) {
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function addDaysISO(baseISO, daysToAdd) {
    const [year, month, day] = baseISO.split('-').map(Number);
    const date = new Date(year, month - 1, day + daysToAdd);
    return getTodayISO(date);
}

function formatDateReadable(dateISO) {
    if (!dateISO) return '';
    const [year, month, day] = dateISO.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('es-DO', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    }).format(date);
}

export function Reservar() {
    const {
        shop,
        activeServices,
        rules,
        getSlotsForDate,
        createAppointment,
    } = useKorte();

    const today = getTodayISO();
    const tomorrow = addDaysISO(today, 1);

    const [selectedServiceId, setSelectedServiceId] = useState(
        () => activeServices[0]?.id || ''
    );
    const [selectedDate, setSelectedDate] = useState(today);
    const [selectedTime, setSelectedTime] = useState('');
    const [clientName, setClientName] = useState('');
    const [clientPhone, setClientPhone] = useState('');
    const [notes, setNotes] = useState('');
    const [errors, setErrors] = useState({});
    const [confirmedBooking, setConfirmedBooking] = useState(null);

    const currentService = useMemo(() => {
        if (activeServices.length === 0) return null;
        return (
            activeServices.find((srv) => srv.id === selectedServiceId) ||
            activeServices[0]
        );
    }, [activeServices, selectedServiceId]);

    const availability = useMemo(() => {
        if (!currentService) {
            return { slots: [], reason: 'No hay servicios disponibles por el momento.' };
        }
        return getSlotsForDate(selectedDate, currentService.durationMinutes);
    }, [currentService, getSlotsForDate, selectedDate]);

    const effectiveSelectedTime = availability.slots.includes(selectedTime)
        ? selectedTime
        : '';

    function handleSelectService(serviceId) {
        setSelectedServiceId(serviceId);
        setSelectedTime('');
        if (errors.service) {
            setErrors((prev) => ({ ...prev, service: '' }));
        }
    }

    function handleSelectDate(nextDate) {
        setSelectedDate(nextDate);
        setSelectedTime('');
        if (errors.slot) {
            setErrors((prev) => ({ ...prev, slot: '' }));
        }
    }

    function handleSubmit(event) {
        event.preventDefault();
        const nextErrors = {};

        if (!currentService) {
            nextErrors.service = 'Selecciona un servicio.';
        }

        if (!effectiveSelectedTime) {
            nextErrors.slot = 'Elige una hora disponible para tu cita.';
        }

        const trimmedName = clientName.trim();
        if (!trimmedName) {
            nextErrors.clientName = 'Escribe tu nombre para la reserva.';
        }

        const phoneError = validatePhoneInput(clientPhone);
        const normalizedPhone = normalizePhoneToE164(clientPhone);
        if (phoneError || !normalizedPhone) {
            nextErrors.clientPhone = phoneError || 'Ingresa un WhatsApp válido.';
        }

        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            return;
        }

        const created = createAppointment({
            clientName: trimmedName,
            clientPhone: normalizedPhone,
            serviceId: currentService.id,
            serviceName: currentService.name,
            price: Number(currentService.price),
            durationMinutes: Number(currentService.durationMinutes),
            date: selectedDate,
            startTime: effectiveSelectedTime,
            status: 'confirmed',
            source: 'whatsapp_link',
            notes: notes.trim(),
        });

        setConfirmedBooking(created);
    }

    function handleResetBooking() {
        setConfirmedBooking(null);
        setSelectedTime('');
        setNotes('');
        setErrors({});
    }

    const barberWaUrl = buildWhatsappUrl(shop.whatsappPhone);
    const hasBarberWa = barberWaUrl !== 'https://wa.me/';

    if (confirmedBooking) {
        const confirmWaText = encodeURIComponent(
            `Hola ${shop.name}, acabo de agendar mi cita:\n• Servicio: ${confirmedBooking.serviceName}\n• Fecha: ${formatDateReadable(confirmedBooking.date)}\n• Hora: ${confirmedBooking.startTime}\n• Nombre: ${confirmedBooking.clientName}`
        );

        return (
            <div className="reservar-shell">
                <main className="reservar-container">
                    <header className="reservar-brand">
                        <span className="reservar-brand__badge">{shop.name}</span>
                        <h1 className="reservar-brand__title">¡Tu cita quedó confirmada!</h1>
                        <p className="reservar-brand__subtitle">
                            Tu turno ya quedó apartado en la agenda del barbero.
                        </p>
                    </header>

                    <section className="reservar-receipt" aria-label="Resumen de cita confirmada">
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Servicio</span>
                            <strong className="reservar-receipt__value">
                                {confirmedBooking.serviceName}
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Fecha</span>
                            <strong className="reservar-receipt__value reservar-receipt__value--cap">
                                {formatDateReadable(confirmedBooking.date)}
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Hora</span>
                            <strong className="reservar-receipt__value">
                                {confirmedBooking.startTime} ({confirmedBooking.durationMinutes} min)
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Tarifa</span>
                            <strong className="reservar-receipt__value">
                                {formatPriceRD(confirmedBooking.price)}
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Cliente</span>
                            <strong className="reservar-receipt__value">
                                {confirmedBooking.clientName} ·{' '}
                                {formatPhoneForDisplay(confirmedBooking.clientPhone)}
                            </strong>
                        </div>
                    </section>

                    <div className="reservar-receipt-actions">
                        {hasBarberWa && (
                            <a
                                href={`${barberWaUrl}?text=${confirmWaText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="reservar-btn reservar-btn--primary"
                            >
                                Enviar comprobante por WhatsApp
                            </a>
                        )}

                        <button
                            type="button"
                            className="reservar-btn reservar-btn--secondary"
                            onClick={handleResetBooking}
                        >
                            Agendar otra cita
                        </button>
                    </div>
                </main>
            </div>
        );
    }

    return (
        <div className="reservar-shell">
            <main className="reservar-container">
                <header className="reservar-brand">
                    <span className="reservar-brand__badge">{shop.name}</span>
                    <h1 className="reservar-brand__title">Agenda tu corte</h1>
                    <p className="reservar-brand__subtitle">
                        Consulta precios, elige tu horario disponible y confirma al instante.
                    </p>
                </header>

                {rules.isEmergencyPaused && (
                    <div className="reservar-alert" role="alert">
                        <strong>Agenda pausada temporalmente</strong>
                        <span>
                            {rules.emergencyNote?.trim()
                                ? rules.emergencyNote.trim()
                                : 'En este momento no estamos recibiendo reservas en línea. Escríbenos por WhatsApp.'}
                        </span>
                    </div>
                )}

                {activeServices.length === 0 ? (
                    <div className="reservar-empty">
                        <p>No hay servicios publicados en este momento.</p>
                    </div>
                ) : (
                    <form className="reservar-form" onSubmit={handleSubmit} noValidate>
                        <section className="reservar-card" aria-labelledby="step-service-title">
                            <h2 id="step-service-title" className="reservar-card__title">
                                1. Elige tu servicio
                            </h2>

                            <div className="reservar-services" role="radiogroup" aria-label="Servicios disponibles">
                                {activeServices.map((srv) => {
                                    const isSelected = currentService?.id === srv.id;
                                    return (
                                        <button
                                            key={srv.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={isSelected}
                                            className={`reservar-service-option ${isSelected ? 'reservar-service-option--selected' : ''
                                                }`}
                                            onClick={() => handleSelectService(srv.id)}
                                        >
                                            <div className="reservar-service-option__info">
                                                <span className="reservar-service-option__name">
                                                    {srv.name}
                                                </span>
                                                {srv.description && (
                                                    <span className="reservar-service-option__desc">
                                                        {srv.description}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="reservar-service-option__meta">
                                                <strong className="reservar-service-option__price">
                                                    {formatPriceRD(srv.price)}
                                                </strong>
                                                <span className="reservar-service-option__duration">
                                                    {srv.durationMinutes} min
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        <section className="reservar-card" aria-labelledby="step-slot-title">
                            <h2 id="step-slot-title" className="reservar-card__title">
                                2. Elige fecha y hora disponible
                            </h2>

                            <div className="reservar-date-row">
                                <button
                                    type="button"
                                    aria-pressed={selectedDate === today}
                                    className={`reservar-date-chip ${selectedDate === today ? 'reservar-date-chip--active' : ''
                                        }`}
                                    onClick={() => handleSelectDate(today)}
                                >
                                    Hoy
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={selectedDate === tomorrow}
                                    className={`reservar-date-chip ${selectedDate === tomorrow ? 'reservar-date-chip--active' : ''
                                        }`}
                                    onClick={() => handleSelectDate(tomorrow)}
                                >
                                    Mañana
                                </button>
                                <label className="reservar-date-input-wrap">
                                    <span className="reservar-date-input-wrap__label">Otra fecha:</span>
                                    <input
                                        type="date"
                                        min={today}
                                        className="reservar-date-input"
                                        value={selectedDate}
                                        onChange={(event) => handleSelectDate(event.target.value)}
                                    />
                                </label>
                            </div>

                            {availability.slots.length === 0 ? (
                                <p className="reservar-slots-empty">{availability.reason}</p>
                            ) : (
                                <div className="reservar-slots" role="radiogroup" aria-label="Horarios disponibles">
                                    {availability.slots.map((slot) => {
                                        const isSelected = effectiveSelectedTime === slot;
                                        return (
                                            <button
                                                key={slot}
                                                type="button"
                                                role="radio"
                                                aria-checked={isSelected}
                                                className={`reservar-slot ${isSelected ? 'reservar-slot--selected' : ''
                                                    }`}
                                                onClick={() => {
                                                    setSelectedTime(slot);
                                                    if (errors.slot) {
                                                        setErrors((prev) => ({ ...prev, slot: '' }));
                                                    }
                                                }}
                                            >
                                                {slot}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            {errors.slot && (
                                <span className="reservar-error" role="alert">
                                    {errors.slot}
                                </span>
                            )}
                        </section>

                        <section className="reservar-card" aria-labelledby="step-client-title">
                            <h2 id="step-client-title" className="reservar-card__title">
                                3. Tus datos de contacto
                            </h2>

                            <div className="reservar-fields">
                                <div className="reservar-field">
                                    <label htmlFor="pub-client-name" className="reservar-field__label">
                                        Tu nombre *
                                    </label>
                                    <input
                                        id="pub-client-name"
                                        type="text"
                                        className="reservar-field__input"
                                        placeholder="Ej. Carlos Pérez"
                                        value={clientName}
                                        aria-invalid={Boolean(errors.clientName)}
                                        onChange={(event) => {
                                            setClientName(event.target.value);
                                            if (errors.clientName) {
                                                setErrors((prev) => ({ ...prev, clientName: '' }));
                                            }
                                        }}
                                    />
                                    {errors.clientName && (
                                        <span className="reservar-error" role="alert">
                                            {errors.clientName}
                                        </span>
                                    )}
                                </div>

                                <div className="reservar-field">
                                    <label htmlFor="pub-client-phone" className="reservar-field__label">
                                        Tu WhatsApp *
                                    </label>
                                    <input
                                        id="pub-client-phone"
                                        type="tel"
                                        className="reservar-field__input"
                                        placeholder="Ej. 8095550142"
                                        value={clientPhone}
                                        aria-invalid={Boolean(errors.clientPhone)}
                                        onChange={(event) => {
                                            setClientPhone(sanitizePhoneTyping(event.target.value));
                                            if (errors.clientPhone) {
                                                setErrors((prev) => ({ ...prev, clientPhone: '' }));
                                            }
                                        }}
                                    />
                                    {errors.clientPhone && (
                                        <span className="reservar-error" role="alert">
                                            {errors.clientPhone}
                                        </span>
                                    )}
                                </div>

                                <div className="reservar-field">
                                    <label htmlFor="pub-client-notes" className="reservar-field__label">
                                        Nota para el barbero (opcional)
                                    </label>
                                    <input
                                        id="pub-client-notes"
                                        type="text"
                                        className="reservar-field__input"
                                        placeholder="Ej. Degradado medio con navaja"
                                        value={notes}
                                        onChange={(event) => setNotes(event.target.value)}
                                    />
                                </div>
                            </div>
                        </section>

                        <button
                            type="submit"
                            className="reservar-btn reservar-btn--primary reservar-btn--full"
                            disabled={rules.isEmergencyPaused}
                        >
                            {currentService && effectiveSelectedTime
                                ? `Confirmar ${currentService.name} · ${effectiveSelectedTime} (${formatPriceRD(currentService.price)})`
                                : 'Confirmar cita'}
                        </button>
                    </form>
                )}
            </main>
        </div>
    );
}
