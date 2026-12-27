import { useEffect, useId, useRef, useState } from 'react';
import { useKorte } from '../../context/useKorte';
import { hasAppointmentStarted, historicalText } from '../../utils/appointmentHistory';
import { PAYMENT_STATUSES } from '../../utils/bookingPayment';
import { AppointmentCollection } from './AppointmentCollection';
import './AppointmentCard.css';

export function AppointmentActions({ appointment, historyEntry, now, onReschedule, onStatusSaved, compact = false, formatTime }) {
    const { changeAppointmentStatus, managedPayments } = useKorte();
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState('');
    const cancelButton = useRef(null);
    const backButton = useRef(null);
    const confirmationId = useId();
    const promptId = useId();

    useEffect(() => {
        if (confirming) backButton.current?.focus();
    }, [confirming]);

    if (!['confirmed', 'held', 'completed'].includes(appointment.status) || historyEntry?.messages.length) return null;

    const name = historicalText(appointment.clientName, 'Cliente no disponible');
    const buttonClass = compact ? 'calendario-mini-btn' : 'appointment-card__btn';
    const canComplete = hasAppointmentStarted(appointment, now);
    const entry = managedPayments?.find(({ payment }) => payment.id === appointment.paymentId);
    const paid = entry?.payment.status === PAYMENT_STATUSES.VERIFIED;
    const canChange = appointment.status !== 'completed';

    function changeStatus(status) {
        const applyResult = (result) => {
            if (!result?.ok) {
                setError(result?.error || 'No se pudo actualizar la cita.');
                return;
            }
            setError('');
            setConfirming(false);
            onStatusSaved(appointment, status);
        };
        const pending = changeAppointmentStatus(appointment.id, status);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    function goBack() {
        setConfirming(false);
        setError('');
        cancelButton.current?.focus();
    }

    return (
        <div className="appointment-actions" onKeyDown={(event) => {
            if (confirming && event.key === 'Escape') {
                event.stopPropagation();
                goBack();
            }
        }}>
            {appointment.status === 'confirmed' && <button type="button" className={buttonClass}
                aria-label={`${compact ? 'Completar' : 'Marcar como completada la'} cita de ${name}`}
                disabled={confirming || !canComplete} title={!canComplete ? 'Disponible a partir de la hora de inicio' : undefined}
                onClick={() => changeStatus('completed')}>
                {paid ? 'Completar cita pagada' : 'Completar sin registrar cobro'}
            </button>}
            {appointment.status === 'confirmed' && canComplete && <button type="button" className={buttonClass}
                aria-label={`Marcar inasistencia (No-show) de ${name}`}
                disabled={confirming}
                onClick={() => changeStatus('no_show')}>
                No asistió (No-show)
            </button>}
            {canChange && <button type="button" className={buttonClass} aria-label={`Reprogramar cita de ${name}`}
                disabled={confirming}
                onClick={() => onReschedule(appointment)}>
                Reprogramar
            </button>}
            {canChange && <button type="button" className={buttonClass} ref={cancelButton}
                aria-label={`Cancelar cita de ${name}`} aria-expanded={confirming}
                aria-controls={confirming ? confirmationId : undefined}
                onClick={() => {
                    if (confirming) {
                        goBack();
                    } else {
                        setError('');
                        setConfirming(true);
                    }
                }}>
                Cancelar
            </button>}
            <AppointmentCollection key={`${entry?.payment.status ?? appointment.status}:${entry?.payment.proofHistory?.length ?? 0}`}
                appointment={appointment} entry={entry} now={now} buttonClass={buttonClass}
                disabled={confirming} onSaved={(completed) => { if (completed) onStatusSaved?.(appointment, 'completed'); }} />
            {confirming && (
                <div id={confirmationId} className="appointment-actions__confirmation" role="group" aria-labelledby={promptId}>
                    <span id={promptId}>¿Cancelar la cita de {name} a las {formatTime ? formatTime(appointment.startTime) : appointment.startTime}?</span>
                    <button type="button" className={buttonClass} ref={backButton} onClick={goBack}>Volver</button>
                    <button type="button" className={`${buttonClass} appointment-card__btn--confirming`}
                        aria-label={`Confirmar cancelación de cita de ${name}`}
                        onClick={() => changeStatus('cancelled')}>
                        Confirmar cancelación
                    </button>
                </div>
            )}
            {error && <span className="appointment-actions__error" role="alert">{error}</span>}
        </div>
    );
}
