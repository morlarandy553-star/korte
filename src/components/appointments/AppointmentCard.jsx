import { useEffect, useState } from 'react';
import { buildWhatsappUrl, formatPhoneForDisplay } from '../../utils/phone';
import './AppointmentCard.css';

const STATUS_META = {
    confirmed: { label: 'Confirmada', modifier: 'confirmed' },
    completed: { label: 'Completada', modifier: 'completed' },
    cancelled: { label: 'Cancelada', modifier: 'cancelled' },
};

function formatPriceRD(amount) {
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function formatDateLabel(dateISO) {
    if (!dateISO) return '';
    const [year, month, day] = dateISO.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('es-DO', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(date);
}

function addMinutesToTime(startTime, durationMinutes) {
    const [hours, minutes] = startTime.split(':').map(Number);
    const total = hours * 60 + minutes + Number(durationMinutes || 0);
    const endHours = Math.floor(total / 60) % 24;
    const endMinutes = total % 60;
    return `${String(endHours).padStart(2, '0')}:${String(endMinutes).padStart(2, '0')}`;
}

export function AppointmentCard({
    appointment,
    onChangeStatus,
    onReschedule,
}) {
    const [confirmCancel, setConfirmCancel] = useState(false);

    useEffect(() => {
        if (!confirmCancel) return undefined;
        const timer = window.setTimeout(() => setConfirmCancel(false), 3000);
        return () => window.clearTimeout(timer);
    }, [confirmCancel]);

    const statusInfo = STATUS_META[appointment.status] || STATUS_META.confirmed;
    const endTime = addMinutesToTime(appointment.startTime, appointment.durationMinutes);
    const baseWaUrl = buildWhatsappUrl(appointment.clientPhone);
    const waMessage = encodeURIComponent(
        `Hola ${appointment.clientName}, te escribo de Korte sobre tu cita de ${appointment.serviceName} el ${formatDateLabel(appointment.date)} a las ${appointment.startTime}.`
    );
    const hasWhatsApp = baseWaUrl !== 'https://wa.me/';

    const isActive = appointment.status === 'confirmed';

    function handleCancelClick() {
        if (!confirmCancel) {
            setConfirmCancel(true);
            return;
        }
        setConfirmCancel(false);
        onChangeStatus(appointment.id, 'cancelled');
    }

    return (
        <article
            className={`appointment-card appointment-card--${statusInfo.modifier}`}
            aria-label={`Cita de ${appointment.clientName} a las ${appointment.startTime}`}
        >
            <div className="appointment-card__top">
                <div className="appointment-card__time-block">
                    <span className="appointment-card__time">
                        {appointment.startTime} – {endTime}
                    </span>
                    <span className="appointment-card__date">
                        {formatDateLabel(appointment.date)} · {appointment.durationMinutes} min
                    </span>
                </div>

                <span
                    className={`appointment-card__status appointment-card__status--${statusInfo.modifier}`}
                >
                    {statusInfo.label}
                </span>
            </div>

            <div className="appointment-card__body">
                <div className="appointment-card__client">
                    <h3 className="appointment-card__client-name">{appointment.clientName}</h3>
                    <span className="appointment-card__phone">
                        {formatPhoneForDisplay(appointment.clientPhone)}
                    </span>
                </div>

                <div className="appointment-card__service">
                    <span className="appointment-card__service-name">
                        {appointment.serviceName}
                    </span>
                    <span className="appointment-card__price">
                        {formatPriceRD(appointment.price)}
                    </span>
                </div>
            </div>

            {appointment.notes && (
                <p className="appointment-card__notes">Nota: {appointment.notes}</p>
            )}

            <div className="appointment-card__actions">
                {hasWhatsApp && (
                    <a
                        href={`${baseWaUrl}?text=${waMessage}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="appointment-card__btn appointment-card__btn--whatsapp"
                        aria-label={`Escribir por WhatsApp a ${appointment.clientName}`}
                    >
                        WhatsApp
                    </a>
                )}

                {isActive && (
                    <button
                        type="button"
                        className="appointment-card__btn appointment-card__btn--primary"
                        aria-label={`Marcar como completada la cita de ${appointment.clientName}`}
                        onClick={() => onChangeStatus(appointment.id, 'completed')}
                    >
                        Completar
                    </button>
                )}

                {isActive && (
                    <button
                        type="button"
                        className="appointment-card__btn"
                        aria-label={`Reprogramar cita de ${appointment.clientName}`}
                        onClick={() => onReschedule(appointment)}
                    >
                        Reprogramar
                    </button>
                )}

                {isActive && (
                    <button
                        type="button"
                        className={`appointment-card__btn appointment-card__btn--danger ${confirmCancel ? 'appointment-card__btn--confirming' : ''
                            }`}
                        aria-label={
                            confirmCancel
                                ? `Confirmar cancelación de cita de ${appointment.clientName}`
                                : `Cancelar cita de ${appointment.clientName}`
                        }
                        onClick={handleCancelClick}
                    >
                        {confirmCancel ? '¿Confirmar?' : 'Cancelar'}
                    </button>
                )}

                {appointment.status === 'cancelled' && (
                    <button
                        type="button"
                        className="appointment-card__btn"
                        aria-label={`Reagendar cita cancelada de ${appointment.clientName}`}
                        onClick={() => onReschedule(appointment)}
                    >
                        Reagendar
                    </button>
                )}
            </div>
        </article>
    );
}
