import { useState } from 'react';
import { buildWhatsappUrl, formatPhoneForDisplay } from '../../utils/phone';
import { isValidTime24, minutesToTime } from '../../utils/availability';
import { formatCivilDate, isValidISODate } from '../../utils/businessTime';
import './AppointmentCard.css';
import { AppointmentClientLink } from './AppointmentClientLink';
import { AppointmentActions } from './AppointmentActions';
import { AppointmentPaymentStatus } from './PaymentManagement';
import { getHistoricalInterval, historicalText, isHistoricalPrice } from '../../utils/appointmentHistory';
import { formatGroupBadge } from '../../utils/groupBooking';

const STATUS_META = {
    held: { label: 'Retenida por pago', modifier: 'unknown' },
    confirmed: { label: 'Confirmada', modifier: 'confirmed' },
    completed: { label: 'Completada', modifier: 'completed' },
    cancelled: { label: 'Cancelada', modifier: 'cancelled' },
    no_show: { label: 'No asistió (No-show)', modifier: 'no-show' },
};

function formatPriceRD(amount) {
    if (!isHistoricalPrice(amount)) return 'Precio no disponible';
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function formatDateLabel(dateISO) {
    return formatCivilDate(dateISO, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }) || 'Fecha no disponible';
}

export function AppointmentCard({
    appointment,
    onStatusSaved,
    onReschedule,
    now,
    clients,
    onLinkClient,
    historyEntry,
}) {
    const [showClientLink, setShowClientLink] = useState(false);

    const statusInfo = typeof appointment.status === 'string' && Object.hasOwn(STATUS_META, appointment.status)
        ? STATUS_META[appointment.status] : { label: 'Estado no disponible', modifier: 'unknown' };
    const interval = getHistoricalInterval(appointment);
    const startLabel = isValidTime24(appointment.startTime) ? appointment.startTime : 'Hora no disponible';
    const dateLabel = formatDateLabel(appointment.date);
    const durationLabel = interval ? `${appointment.durationMinutes} min` : 'Duración no disponible';
    const clientName = historicalText(appointment.clientName, 'Cliente no disponible');
    const serviceName = historicalText(appointment.serviceName, 'Servicio no disponible');
    const contactName = historicalText(appointment.contactName);
    const phone = historicalText(appointment.clientPhone);
    const needsReview = Boolean(historyEntry?.messages.length);
    const groupBadge = formatGroupBadge(appointment);
    const baseWaUrl = buildWhatsappUrl(phone);
    const waMessage = encodeURIComponent(
        `Hola ${contactName || clientName}, te escribo de Korte sobre la cita de ${clientName} para ${serviceName} el ${dateLabel} a las ${startLabel}.`
    );
    const hasWhatsApp = !needsReview && baseWaUrl !== 'https://wa.me/' && isValidISODate(appointment.date) && isValidTime24(appointment.startTime);

    const canLink = historyEntry?.canRepairReference || (!needsReview && appointment.clientId === null);

    return (
        <article
            className={`appointment-card appointment-card--${statusInfo.modifier}`}
            aria-label={`Cita de ${clientName} · ${startLabel}`}
        >
            <div className="appointment-card__top">
                <div className="appointment-card__time-block">
                    <span className="appointment-card__time">
                        {startLabel}{interval && ` – ${minutesToTime(interval.endMin)}`}
                    </span>
                    <span className="appointment-card__date">
                        {dateLabel} · {durationLabel}
                    </span>
                </div>

                <div className="appointment-card__badges">
                    {groupBadge && (
                        <span className="appointment-card__group-badge" aria-label={`Reserva familiar ${groupBadge}`}>
                            {groupBadge}
                        </span>
                    )}
                    <span
                        className={`appointment-card__status appointment-card__status--${statusInfo.modifier}`}
                    >
                        {statusInfo.label}
                    </span>
                    <AppointmentPaymentStatus appointment={appointment} />
                </div>
            </div>

            <div className="appointment-card__body">
                <div className="appointment-card__client">
                    <h3 className="appointment-card__client-name">{clientName}</h3>
                    <span className="appointment-card__phone">
                        {formatPhoneForDisplay(phone)}
                    </span>
                    {contactName && <span className="appointment-card__phone">Contacto: {contactName}</span>}
                </div>

                <div className="appointment-card__service">
                    <span className="appointment-card__service-name">
                        {serviceName}
                    </span>
                    <span className="appointment-card__price">
                        {formatPriceRD(appointment.price)}
                    </span>
                </div>
            </div>

            {historicalText(appointment.notes) && (
                <p className="appointment-card__notes">Nota: {appointment.notes}</p>
            )}

            {needsReview && <ul aria-label="Datos de la cita por revisar">{historyEntry.messages.map((message) => <li key={message}>{message}</li>)}</ul>}

            {canLink && onLinkClient && (
                showClientLink ? (
                    <AppointmentClientLink appointment={appointment} clients={clients} onLink={onLinkClient} repair={historyEntry?.canRepairReference}
                        onClose={() => setShowClientLink(false)} />
                ) : (
                    <button type="button" className="appointment-card__btn" onClick={() => setShowClientLink(true)}>
                        {historyEntry?.canRepairReference ? 'Corregir referencia a cliente' : 'Resolver cliente pendiente'}
                    </button>
                )
            )}

            <div className="appointment-card__actions">
                {hasWhatsApp && (
                    <a
                        href={`${baseWaUrl}?text=${waMessage}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="appointment-card__btn appointment-card__btn--whatsapp"
                        aria-label={`Escribir por WhatsApp a ${contactName || clientName}`}
                    >
                        WhatsApp
                    </a>
                )}

                <AppointmentActions appointment={appointment} historyEntry={historyEntry} now={now}
                    onReschedule={onReschedule} onStatusSaved={onStatusSaved} />

                {!needsReview && appointment.status === 'cancelled' && (
                    <button
                        type="button"
                        className="appointment-card__btn"
                        aria-label={`Reagendar cita cancelada de ${clientName}`}
                        onClick={() => onReschedule(appointment)}
                    >
                        Reagendar
                    </button>
                )}
            </div>
        </article>
    );
}
