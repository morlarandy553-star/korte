import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookingCalendarDownload } from '../components/booking/BookingCalendarDownload';
import { useKorte } from '../context/useKorte';
import { useBusinessNow } from '../hooks/useBusinessClock';
import { describeManagementLead } from '../utils/bookingManagement';
import { BUSINESS_TIME_LABEL, formatCivilDate, getTodayISO } from '../utils/businessTime';
import './Reservar.css';

const STATUS = {
    confirmed: 'Confirmada',
    cancelled: 'Cancelada',
    completed: 'Completada',
    held: 'Retenida',
};
const MANUAL_REFUND = 'Si corresponde una devolución, la barbería debe gestionarla manualmente según su política.';
const PRICE = new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP' });

function ManagedAppointment({ member, today, getSlots, onChange }) {
    const [form, setForm] = useState(null);
    const [date, setDate] = useState('');
    const [startTime, setStartTime] = useState('');
    const [feedback, setFeedback] = useState(null);
    const rescheduling = form?.action === 'reschedule';
    const cancelling = form?.action === 'cancel';
    const availability = rescheduling ? getSlots(date) : null;

    function open(action) {
        setForm({ action, revision: member.revision });
        setDate(member.date);
        setStartTime('');
        setFeedback(null);
    }

    function confirm(event) {
        event.preventDefault();
        if (!form) return;
        const result = onChange({ ...form, confirm: true, ...(rescheduling ? { date, startTime } : {}) });
        setFeedback(result.ok
            ? { message: cancelling ? 'La cita quedó cancelada.' : 'La cita quedó reprogramada.' }
            : { message: result.error, error: true });
        if (result.ok || result.code === 'MANAGEMENT_STALE') setForm(null);
    }

    return (
        <section className="reservar-card">
            <h2 className="reservar-card__title">{member.name} · {member.service}</h2>
            <p>{formatCivilDate(member.date, { dateStyle: 'long' })} · {member.startTime} ({BUSINESS_TIME_LABEL}) · {member.durationMinutes} min</p>
            <p>{PRICE.format(member.price)} · {STATUS[member.status]} · {member.paymentLabel}</p>
            {member.status === 'cancelled' && member.manualRefund && <p className="reservar-card__note">{MANUAL_REFUND}</p>}
            <div className="reservar-receipt-actions">
                <button type="button" className="reservar-btn reservar-btn--secondary" disabled={Boolean(member.cancelReason)} onClick={() => open('cancel')}>Cancelar cita</button>
                <button type="button" className="reservar-btn reservar-btn--secondary" disabled={Boolean(member.rescheduleReason)} onClick={() => open('reschedule')}>Reprogramar cita</button>
            </div>
            {member.cancelReason && <p className="reservar-card__note">
                {member.cancelReason === member.rescheduleReason ? 'Acciones no disponibles' : 'Cancelación'} · {member.cancelReason}
            </p>}
            {member.rescheduleReason && member.rescheduleReason !== member.cancelReason &&
                <p className="reservar-card__note">Reprogramación: {member.rescheduleReason}</p>}

            {form && (
                <form className="reservar-fields" onSubmit={confirm}>
                    {cancelling && <p>¿Confirmas la cancelación de esta cita?{member.manualRefund && ` ${MANUAL_REFUND}`}</p>}
                    {rescheduling && (
                        <>
                            <label className="reservar-field">
                                Nueva fecha
                                <input className="reservar-field__input" type="date" min={today} required value={date} onChange={(event) => {
                                    setDate(event.target.value);
                                    setStartTime('');
                                }} />
                            </label>
                            <label className="reservar-field">
                                Nuevo horario
                                <select className="reservar-field__input" required value={availability.slots.includes(startTime) ? startTime : ''}
                                    onChange={(event) => setStartTime(event.target.value)}>
                                    <option value="">Elige una hora</option>
                                    {availability.slots.map((time) => <option key={time} value={time}>{time}</option>)}
                                </select>
                            </label>
                            {availability.reason && <p role="status">{availability.reason}</p>}
                        </>
                    )}
                    <div className="reservar-receipt-actions">
                        <button type="submit" className="reservar-btn reservar-btn--primary"
                            disabled={cancelling ? Boolean(member.cancelReason) : !availability.slots.includes(startTime)}>
                            {cancelling ? 'Confirmar cancelación' : 'Confirmar reprogramación'}
                        </button>
                        <button type="button" className="reservar-btn reservar-btn--secondary" onClick={() => setForm(null)}>Volver</button>
                    </div>
                </form>
            )}
            {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
        </section>
    );
}

export function GestionarReserva() {
    const token = useLocation().hash.slice(1);
    const { getPublicBookingManagement, getPublicRescheduleSlots, changePublicBooking } = useKorte();
    const now = useBusinessNow();
    const booking = getPublicBookingManagement(token, now);
    return (
        <div className="reservar-shell">
            <main className="reservar-container">
                <header className="reservar-brand">
                    {booking.ok && <span className="reservar-brand__badge">{booking.shopName}</span>}
                    <h1 className="reservar-brand__title">Gestiona tu reserva</h1>
                    <p className="reservar-demo-note">Demostración local en este navegador. El enlace depende de localStorage y no proporciona autenticación ni autorización segura.</p>
                </header>
                {!booking.ok ? <p role="alert">{booking.error}</p> : (
                    <>
                        <p className="reservar-card__note">
                            Tus condiciones al reservar permiten cancelar {describeManagementLead(booking.policy.cancelLeadMinutes)}
                            {' '}y reprogramar {describeManagementLead(booking.policy.rescheduleLeadMinutes)}.
                        </p>
                        <BookingCalendarDownload token={token} booking={booking} />
                        {booking.members.map((member, index) => <ManagedAppointment key={`${token}:${index}`} member={member} today={getTodayISO(now)}
                            getSlots={(date) => getPublicRescheduleSlots(token, index, date, now)}
                            onChange={(input) => changePublicBooking(token, index, input)} />)}
                    </>
                )}
            </main>
        </div>
    );
}
