import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookingCalendarDownload } from '../components/booking/BookingCalendarDownload';
import { useKorte } from '../context/useKorte';
import { useBusinessNow } from '../hooks/useBusinessClock';
import { cancelPublicAppointmentByToken } from '../lib/supabase/bookingApi';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { describeManagementLead } from '../utils/bookingManagement';
import { BUSINESS_TIME_LABEL, formatCivilDate, getTodayISO } from '../utils/businessTime';
import './Reservar.css';

const STATUS = {
    confirmed: 'Confirmada',
    cancelled: 'Cancelada',
    completed: 'Completada',
    held: 'Retenida',
    no_show: 'No asistió',
};
const MANUAL_REFUND = 'Si corresponde una devolución, la barbería debe gestionarla manualmente según su política.';
const PRICE = new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP' });

function RemoteCancellationCard({ token }) {
    const [confirming, setConfirming] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [cancelled, setCancelled] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const submittingRef = useRef(false);

    async function handleConfirmCancel(event) {
        event.preventDefault();
        if (submittingRef.current || cancelled) return;

        submittingRef.current = true;
        setIsSubmitting(true);
        setFeedback(null);

        try {
            const result = await cancelPublicAppointmentByToken(token);
            if (!result.ok) {
                setFeedback({ error: true, message: result.error });
                return;
            }
            setCancelled(true);
            setConfirming(false);
            setFeedback({ error: false, message: 'La cita quedó cancelada y el horario fue liberado.' });
        } finally {
            submittingRef.current = false;
            setIsSubmitting(false);
        }
    }

    return (
        <section className="reservar-card">
            <h2 className="reservar-card__title">Cancelar reserva</h2>
            <p className="reservar-card__note">
                Usa este enlace seguro para cancelar tu cita si ya no podrás asistir.
            </p>

            {!cancelled && !confirming && (
                <div className="reservar-receipt-actions">
                    <button
                        type="button"
                        className="reservar-btn reservar-btn--secondary"
                        onClick={() => {
                            setConfirming(true);
                            setFeedback(null);
                        }}
                    >
                        Cancelar cita
                    </button>
                </div>
            )}

            {!cancelled && confirming && (
                <form className="reservar-fields" onSubmit={handleConfirmCancel}>
                    <p>¿Confirmas la cancelación de esta cita? Esta acción liberará tu horario de inmediato.</p>
                    <div className="reservar-receipt-actions">
                        <button
                            type="submit"
                            className="reservar-btn reservar-btn--primary"
                            disabled={isSubmitting}
                            aria-busy={isSubmitting}
                        >
                            {isSubmitting ? 'Cancelando…' : 'Confirmar cancelación'}
                        </button>
                        <button
                            type="button"
                            className="reservar-btn reservar-btn--secondary"
                            disabled={isSubmitting}
                            onClick={() => setConfirming(false)}
                        >
                            Volver
                        </button>
                    </div>
                </form>
            )}

            {feedback && (
                <p role={feedback.error ? 'alert' : 'status'}>
                    {feedback.message}
                </p>
            )}
        </section>
    );
}

function ManagedAppointment({ member, today, getSlots, onChange }) {
    const [form, setForm] = useState(null);
    const [date, setDate] = useState('');
    const [startTime, setStartTime] = useState('');
    const [feedback, setFeedback] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submittingRef = useRef(false);
    const rescheduling = form?.action === 'reschedule';
    const cancelling = form?.action === 'cancel';
    const availability = rescheduling ? getSlots(date) : null;

    function open(action) {
        setForm({ action, revision: member.revision });
        setDate(member.date);
        setStartTime('');
        setFeedback(null);
    }

    function applyResult(result) {
        setFeedback(result.ok
            ? { message: cancelling ? 'La cita quedó cancelada.' : 'La cita quedó reprogramada.' }
            : { message: result.error, error: true });
        if (result.ok || result.code === 'MANAGEMENT_STALE') setForm(null);
    }

    function confirm(event) {
        event.preventDefault();
        if (!form || submittingRef.current) return;
        const pending = onChange({ ...form, confirm: true, ...(rescheduling ? { date, startTime } : {}) });
        if (pending && typeof pending.then === 'function') {
            submittingRef.current = true;
            setIsSubmitting(true);
            pending.then(applyResult).finally(() => {
                submittingRef.current = false;
                setIsSubmitting(false);
            });
            return;
        }
        applyResult(pending);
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
                            disabled={isSubmitting || (cancelling ? Boolean(member.cancelReason) : !availability.slots.includes(startTime))}>
                            {isSubmitting ? 'Guardando…' : cancelling ? 'Confirmar cancelación' : 'Confirmar reprogramación'}
                        </button>
                        <button type="button" className="reservar-btn reservar-btn--secondary" disabled={isSubmitting} onClick={() => setForm(null)}>Volver</button>
                    </div>
                </form>
            )}
            {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
        </section>
    );
}

export function GestionarReserva() {
    const location = useLocation();
    const hashToken = location.hash.slice(1).trim();
    const queryToken = new URLSearchParams(location.search).get('token')?.trim() || '';
    const token = hashToken || queryToken;

    const { getPublicBookingManagement, getPublicRescheduleSlots, changePublicBooking } = useKorte();
    const now = useBusinessNow();
    const booking = getPublicBookingManagement(token, now);
    const useRemoteCancelOnly = isSupabaseConfigured && Boolean(token) && !booking.ok;

    function handleMemberChange(index, input) {
        if (isSupabaseConfigured && input.action === 'cancel') {
            return cancelPublicAppointmentByToken(token).then((remote) => {
                if (!remote.ok) {
                    return remote;
                }
                changePublicBooking(token, index, input);
                return { ok: true };
            });
        }
        return changePublicBooking(token, index, input);
    }

    return (
        <div className="reservar-shell">
            <main className="reservar-container">
                <header className="reservar-brand">
                    {booking.ok && <span className="reservar-brand__badge">{booking.shopName}</span>}
                    <h1 className="reservar-brand__title">Gestiona tu reserva</h1>
                    {!isSupabaseConfigured && (
                        <p className="reservar-demo-note">Demostración local en este navegador. El enlace depende de localStorage y no proporciona autenticación ni autorización segura.</p>
                    )}
                </header>
                {useRemoteCancelOnly ? (
                    <RemoteCancellationCard token={token} />
                ) : !booking.ok ? (
                    <p role="alert">{booking.error}</p>
                ) : (
                    <>
                        <p className="reservar-card__note">
                            Tus condiciones al reservar permiten cancelar {describeManagementLead(booking.policy.cancelLeadMinutes)}
                            {' '}y reprogramar {describeManagementLead(booking.policy.rescheduleLeadMinutes)}.
                        </p>
                        <BookingCalendarDownload token={token} booking={booking} />
                        {booking.members.map((member, index) => <ManagedAppointment key={`${token}:${index}`} member={member} today={getTodayISO(now)}
                            getSlots={(date) => getPublicRescheduleSlots(token, index, date, now)}
                            onChange={(input) => handleMemberChange(index, input)} />)}
                    </>
                )}
            </main>
        </div>
    );
}
