import { useRef, useState } from 'react';
import { useKorte } from '../../context/useKorte';
import { useBusinessNow } from '../../hooks/useBusinessClock';
import { BOOKING_PAYMENT_METHODS, effectivePaymentMethod, formatCents, PAYMENT_STATUSES, PAYMENT_STATUS_LABELS } from '../../utils/bookingPayment';
import { formatBusinessInstant } from '../../utils/businessTime';
import { getHistoricalInterval, hasAppointmentStarted } from '../../utils/appointmentHistory';
import { minutesToTime } from '../../utils/availability';
import { movementTimeInput, needsRejectedPaymentDecision, parseAmountCents, REFUND_STATUSES, REFUND_STATUS_LABELS } from '../../utils/paymentLifecycle';
import { PAYMENT_MODES } from '../../utils/paymentSettings';
import { MovementTimeFields } from './MovementTimeFields';

const money = (cents) => `RD$ ${formatCents(cents)}`;
const actionClass = 'citas-btn citas-btn--secondary';

function ResultMessage({ result }) {
    if (!result) return null;
    return <p role={result.ok ? 'status' : 'alert'}>{result.ok ? 'Registro guardado.' : result.error}</p>;
}

export function AppointmentPaymentStatus({ appointment }) {
    const { managedPayments, managedRefunds } = useKorte();
    if (!appointment.paymentId) return appointment.status === 'completed' ? <span className="payment-state">Sin cobro registrado</span> : null;
    const payment = managedPayments?.find((entry) => entry.payment.id === appointment.paymentId)?.payment;
    const refunds = managedRefunds?.filter((refund) => refund.appointmentId === appointment.id) ?? [];
    const latest = refunds.find((refund) => refund.status === REFUND_STATUSES.PENDING) ?? refunds.at(-1);
    return <span className="payment-state">
        {payment ? PAYMENT_STATUS_LABELS[payment.status] : 'Pago por revisar'}
        {latest && ` · ${REFUND_STATUS_LABELS[latest.status]}`}
    </span>;
}

function ReviewPayment({ payment, cancelledMember, late, onVerify, onReject }) {
    const [action, setAction] = useState('');
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [reconciled, setReconciled] = useState(false);
    const [receivedAt, setReceivedAt] = useState(null);
    const [exceptionReason, setExceptionReason] = useState('');
    const [result, setResult] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submittingRef = useRef(false);
    const idempotencyKeyRef = useRef(crypto.randomUUID());
    const proof = { proofAttempt: payment.proofHistory?.length ?? 0, proofSubmittedAt: payment.proof.submittedAt };

    return (
        <div className="payment-form">
            <div className="payment-actions">
                <button type="button" className={actionClass} disabled={isSubmitting} onClick={() => { setAction('verify'); setResult(null); }}>Verificar comprobante</button>
                <button type="button" className={actionClass} disabled={isSubmitting} onClick={() => { setAction('reject'); setResult(null); }}>Rechazar comprobante</button>
            </div>
            {action && <form className="payment-form" noValidate onSubmit={(event) => {
                event.preventDefault();
                if (submittingRef.current) return;
                submittingRef.current = true;
                setIsSubmitting(true);
                try {
                    const response = action === 'verify'
                        ? onVerify(payment.id, { ...proof, amountCents: parseAmountCents(amount), confirmedManually: confirmed, confirmCancelledAllocations: reconciled, ...movementTimeInput(receivedAt), exceptionReason, idempotencyKey: idempotencyKeyRef.current })
                        : onReject(payment.id, { ...proof, reason, idempotencyKey: idempotencyKeyRef.current });
                    if (response?.ok === true) idempotencyKeyRef.current = crypto.randomUUID();
                    setResult(response);
                } finally {
                    submittingRef.current = false;
                    setIsSubmitting(false);
                }
            }}>
                {action === 'verify' ? <>
                    <label>Importe completo recibido (RD$)<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
                    <MovementTimeFields value={receivedAt} onChange={setReceivedAt} />
                    <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo que comprobé la recepción del importe completo en la cuenta bancaria.</label>
                    {cancelledMember && <label><input type="checkbox" checked={reconciled} onChange={(event) => setReconciled(event.target.checked)} /> Revisé las citas canceladas y la distribución del importe original.</label>}
                    {late && <label>Motivo de verificación después de la hora de inicio<textarea value={exceptionReason} onChange={(event) => setExceptionReason(event.target.value)} /></label>}
                </> : <label>Motivo del rechazo<textarea value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
                <div className="payment-actions">
                    <button type="submit" className={actionClass} disabled={isSubmitting} aria-busy={isSubmitting}>{action === 'verify' ? 'Registrar verificación simulada' : 'Confirmar rechazo'}</button>
                    <button type="button" className={actionClass} disabled={isSubmitting} onClick={() => { setAction(''); setResult(null); }}>Volver</button>
                </div>
                <ResultMessage result={result} />
            </form>}
        </div>
    );
}

function RejectedDecision({ payment, onDecide }) {
    const [action, setAction] = useState('');
    const [reason, setReason] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [result, setResult] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submittingRef = useRef(false);
    const idempotencyKeyRef = useRef(crypto.randomUUID());
    return <form className="payment-form" noValidate onSubmit={(event) => {
        event.preventDefault();
        if (submittingRef.current) return;
        submittingRef.current = true;
        setIsSubmitting(true);
        try {
            const response = onDecide(payment.id, { action, reason, confirmed, idempotencyKey: idempotencyKeyRef.current });
            if (response?.ok === true) idempotencyKeyRef.current = crypto.randomUUID();
            setResult(response);
        } finally {
            submittingRef.current = false;
            setIsSubmitting(false);
        }
    }}>
        <p>El plazo terminó. Decide qué hacer con las citas que siguen retenidas.</p>
        <label>Decisión
            <select value={action} onChange={(event) => { setAction(event.target.value); setConfirmed(false); }}>
                <option value="">Selecciona una decisión</option>
                <option value="keep">Conservar la reserva</option>
                <option value="cancel">Cancelar las citas retenidas</option>
            </select>
        </label>
        <label>Motivo de la decisión<textarea value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo la decisión sobre la reserva.</label>
        <button type="submit" className={actionClass} disabled={isSubmitting} aria-busy={isSubmitting}>Guardar decisión</button>
        <ResultMessage result={result} />
    </form>;
}

function RefundControls({ paymentId, appointmentId, amountCents, refunds, enabled }) {
    const { recordBookingRefund, completeBookingRefund } = useKorte();
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [status, setStatus] = useState(REFUND_STATUSES.PENDING);
    const [confirmed, setConfirmed] = useState(false);
    const [refundedAt, setRefundedAt] = useState(null);
    const requestId = useRef(null);
    const [result, setResult] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submittingRef = useRef(false);
    const pending = refunds.find((refund) => refund.status === REFUND_STATUSES.PENDING);
    const waived = refunds.some((refund) => refund.status === REFUND_STATUSES.WAIVED);
    const balance = amountCents - refunds.reduce((sum, refund) => sum + refund.amountCents, 0);
    const needsConfirmation = Boolean(pending) || status === REFUND_STATUSES.RECORDED;

    function changeDraft(setter, value) {
        requestId.current = null;
        setResult(null);
        setter(value);
    }

    function submit(event) {
        event.preventDefault();
        if (submittingRef.current) return;
        submittingRef.current = true;
        setIsSubmitting(true);
        try {
            requestId.current ??= crypto.randomUUID();
            const response = pending
                ? completeBookingRefund(pending.id, { confirmedManually: confirmed, ...movementTimeInput(refundedAt), idempotencyKey: requestId.current })
                : recordBookingRefund(paymentId, appointmentId, {
                    requestId: requestId.current, status, reason,
                    amountCents: status === REFUND_STATUSES.WAIVED ? 0 : parseAmountCents(amount),
                    confirmedManually: confirmed,
                    ...movementTimeInput(refundedAt),
                });
            setResult(response);
            if (response.ok) {
                setAmount('');
                setReason('');
                setConfirmed(false);
                setRefundedAt(null);
                setStatus(REFUND_STATUSES.PENDING);
            }
        } finally {
            submittingRef.current = false;
            setIsSubmitting(false);
        }
    }

    return <div className="payment-form">
        {refunds.length > 0 && <ul className="payment-list">
            {refunds.map((refund) => <li key={refund.id}>
                <strong>{REFUND_STATUS_LABELS[refund.status]}</strong> · {money(refund.amountCents)} · {formatBusinessInstant(refund.recordedAt ?? refund.createdAt)}
                {refund.refundedAt && <span> · Efectiva el {formatBusinessInstant(refund.refundedAt)}</span>}
                <div>{refund.reason}</div>
            </li>)}
        </ul>}
        {enabled && !waived && (pending || balance > 0) && <form className="payment-form" noValidate onSubmit={submit}>
            <p>Saldo atribuible disponible: {money(balance)}</p>
            {!pending && <>
                <label>Decisión de devolución
                    <select value={status} onChange={(event) => { changeDraft(setStatus, event.target.value); setConfirmed(false); }}>
                        {Object.entries(REFUND_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </label>
                {status !== REFUND_STATUSES.WAIVED && <label>Importe a devolver (RD$)<input inputMode="decimal" value={amount} onChange={(event) => changeDraft(setAmount, event.target.value)} /></label>}
                <label>Motivo de la devolución o decisión<textarea value={reason} onChange={(event) => changeDraft(setReason, event.target.value)} /></label>
            </>}
            {needsConfirmation && <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo que realicé manualmente la devolución de {pending ? money(pending.amountCents) : 'este importe'}.</label>}
            {needsConfirmation && <MovementTimeFields refund value={refundedAt} onChange={setRefundedAt} />}
            <button type="submit" className={actionClass} disabled={isSubmitting} aria-busy={isSubmitting}>{pending ? 'Registrar devolución manual' : 'Guardar decisión de devolución'}</button>
        </form>}
        <ResultMessage result={result} />
    </div>;
}

function PaymentRecord({ entry, refunds, refundsEnabled, now, verifyBookingPayment, rejectBookingProof, decideRejectedPayment }) {
    const { payment, participants } = entry;
    const bank = payment.bankAccount;
    const cancelledMember = participants.some(({ appointment }) => appointment.status === 'cancelled');
    const late = participants.some(({ appointment }) => appointment.status !== 'cancelled' && hasAppointmentStarted(appointment, now));
    const cash = effectivePaymentMethod(payment) === BOOKING_PAYMENT_METHODS.IN_PERSON;
    const attempts = payment.proofHistory ?? [];
    return <article className="citas-note payment-record">
        <h3>Reserva {payment.bookingGroupId ?? payment.appointmentId}</h3>
        <strong>{PAYMENT_STATUS_LABELS[payment.status]} · {money(payment.totalCents)}</strong>
        <p>{cash ? 'Efectivo' : payment.policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER ? 'Transferencia obligatoria histórica' : 'Transferencia bancaria'}</p>
        {bank && <p>{bank.bankName} · {bank.holderName} · {bank.accountType} · {bank.accountNumber}</p>}
        {payment.cashSwitch && <p>Cambio a efectivo conciliado el {formatBusinessInstant(payment.cashSwitch.at)}.</p>}
        {payment.deadlineAt && <p>Vencimiento: {formatBusinessInstant(payment.deadlineAt)} (hora de Santo Domingo)</p>}
        {payment.expiredAt && <p>Vencimiento procesado el {formatBusinessInstant(payment.expiredAt)}.</p>}
        {payment.verification && <p>Verificación simulada el {formatBusinessInstant(payment.verification.verifiedAt)} por {money(payment.verification.amountCents)}.</p>}
        {payment.verification?.receivedAt && <p>Recepción efectiva: {formatBusinessInstant(payment.verification.receivedAt)}.</p>}
        {payment.verification?.exceptionReason && <p>Motivo de excepción: {payment.verification.exceptionReason}</p>}
        {payment.resolution && <p>Reserva {payment.resolution.action === 'keep' ? 'conservada' : 'cancelada'} · {formatBusinessInstant(payment.resolution.decidedAt)} · {payment.resolution.reason}</p>}
        <h4>Participantes y distribución</h4>
        <ul className="payment-list">
            {participants.map(({ appointment, amountCents }) => {
                const interval = getHistoricalInterval(appointment);
                return <li key={appointment.id}>
                    <strong>{appointment.clientName}</strong> · {appointment.serviceName} · {appointment.date} · {appointment.startTime}
                    {interval && ` – ${minutesToTime(interval.endMin)}`} · {money(amountCents)}
                    {appointment.status === 'cancelled' && ' · Cancelada'}
                    {appointment.status === 'cancelled' && payment.status === PAYMENT_STATUSES.VERIFIED &&
                        <RefundControls paymentId={payment.id} appointmentId={appointment.id} amountCents={amountCents}
                            refunds={refunds.filter((refund) => refund.appointmentId === appointment.id)} enabled={refundsEnabled} />}
                </li>;
            })}
        </ul>
        <h4>Historial de comprobantes</h4>
        {attempts.length || payment.proof ? <ol className="payment-list">
            {attempts.map((attempt, index) => <li key={index}>
                {formatBusinessInstant(attempt.submittedAt)} · Rechazado el {formatBusinessInstant(attempt.rejectedAt)} · {attempt.reason}
            </li>)}
            {payment.proof && <li>{formatBusinessInstant(payment.proof.submittedAt)} · Comprobante simulado</li>}
        </ol> : <p>Aún no se ha presentado un comprobante.</p>}
        {cancelledMember && [PAYMENT_STATUSES.PENDING_PAYMENT, PAYMENT_STATUSES.PENDING_VERIFICATION, PAYMENT_STATUSES.REJECTED].includes(payment.status) &&
            <p role="status">Hay citas canceladas. Conserva el importe original y concilia manualmente cualquier transferencia iniciada.</p>}
        {payment.status === PAYMENT_STATUSES.PENDING_VERIFICATION &&
            <ReviewPayment key={`${attempts.length}-${payment.proof.submittedAt}`} payment={payment} cancelledMember={cancelledMember} late={late} onVerify={verifyBookingPayment} onReject={rejectBookingProof} />}
        {needsRejectedPaymentDecision(payment, now) && <RejectedDecision payment={payment} onDecide={decideRejectedPayment} />}
    </article>;
}

export function PaymentManagement() {
    const {
        managedPayments = [], managedRefunds = [], paymentHistoryIssues, paymentDeadlineError, refundsVerifiable,
        verifyBookingPayment, rejectBookingProof, decideRejectedPayment,
    } = useKorte();
    const [filter, setFilter] = useState('');
    const now = useBusinessNow();
    const visible = managedPayments.filter(({ payment }) => !filter || payment.status === filter ||
        managedRefunds.some((refund) => refund.paymentId === payment.id && `refund:${refund.status}` === filter));
    return (
        <section id="pagos" className="citas-note payment-admin" aria-labelledby="payments-heading">
            <h2 id="payments-heading">Pagos y devoluciones</h2>
            <p>Demostración local. Las verificaciones y devoluciones registran decisiones del barbero, sin mover dinero.</p>
            {paymentHistoryIssues && <p role="alert">Hay pagos ambiguos o dañados. Esos registros se conservan y requieren revisión.</p>}
            {refundsVerifiable === false && <p role="alert">El historial de devoluciones requiere revisión antes de registrar otra.</p>}
            {paymentDeadlineError && <p role="alert">{paymentDeadlineError}</p>}
            <label className="payment-form">Filtrar pagos por estado
                <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                    <option value="">Todos los estados</option>
                    {Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    {Object.entries(REFUND_STATUS_LABELS).map(([value, label]) => <option key={value} value={`refund:${value}`}>{label}</option>)}
                </select>
            </label>
            {visible.length ? visible.map((entry) => (
                <PaymentRecord key={entry.payment.id} entry={entry} now={now} refunds={managedRefunds}
                    refundsEnabled={refundsVerifiable} {...{ verifyBookingPayment, rejectBookingProof, decideRejectedPayment }} />
            )) : <p>{filter ? 'No hay pagos con ese estado.' : 'Las reservas con transferencia aparecerán aquí.'}</p>}
        </section>
    );
}
