import { useRef, useState } from 'react';
import { useKorte } from '../../context/useKorte';
import { BOOKING_PAYMENT_METHODS, bookingPaymentAmounts, effectivePaymentMethod, formatCents, paymentTermsKey, PAYMENT_STATUSES, snapshotAccount } from '../../utils/bookingPayment';
import { hasAppointmentStarted } from '../../utils/appointmentHistory';
import { isGroupAppointment } from '../../utils/groupBooking';
import { movementTimeInput, parseAmountCents } from '../../utils/paymentLifecycle';
import { PAYMENT_MODES } from '../../utils/paymentSettings';
import { MovementTimeFields } from './MovementTimeFields';

const { IN_PERSON, TRANSFER } = BOOKING_PAYMENT_METHODS;

function createIdempotencyKey() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `collect-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function AppointmentCollection({ appointment, entry, now, buttonClass, onSaved, disabled }) {
    const { appointments, paymentSettings, collectAppointmentPayment, switchTransferToCash } = useKorte();
    const payment = entry?.payment;
    const [open, setOpen] = useState(false);
    const [draftMethod, setMethod] = useState(IN_PERSON);
    const [accountSnapshot, setAccountSnapshot] = useState(null);
    const [amount, setAmount] = useState('');
    const [receivedAt, setReceivedAt] = useState(null);
    const [confirmed, setConfirmed] = useState(false);
    const [reconciled, setReconciled] = useState(false);
    const [complete, setComplete] = useState(false);
    const [exceptionReason, setExceptionReason] = useState('');
    const [switching, setSwitching] = useState(false);
    const [result, setResult] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submittingRef = useRef(false);
    const idempotencyKeyRef = useRef(null);

    if (!collectAppointmentPayment || !['confirmed', 'completed'].includes(appointment.status) ||
        payment?.status === PAYMENT_STATUSES.VERIFIED || (appointment.paymentId && !entry) ||
        payment?.policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER) return null;

    const group = isGroupAppointment(appointment);
    const participants = entry?.participants.map((participant) => participant.appointment)
        ?? (group ? appointments.filter((item) => item?.bookingGroupId === appointment.bookingGroupId) : [appointment]);
    const expected = payment?.totalCents ?? bookingPaymentAmounts(participants)?.totalCents;
    if (!expected) return null;

    const method = payment ? effectivePaymentMethod(payment) : draftMethod;
    const accounts = paymentSettings?.bankAccounts.filter((item) => item.isActive) ?? [];
    const currentAccount = accounts.find(({ id }) => id === accountSnapshot?.id);
    const accountChanged = accountSnapshot && paymentTermsKey({ bankAccount: accountSnapshot }) !== paymentTermsKey({ bankAccount: currentAccount });
    const cancelledMember = participants.some((member) => member.status === 'cancelled');
    const late = method === TRANSFER && participants.some((member) => member.status !== 'cancelled' && hasAppointmentStarted(member, now));
    const canComplete = appointment.status !== 'completed' && hasAppointmentStarted(appointment, now);
    const canSwitch = payment?.policy?.mode === PAYMENT_MODES.OPTIONAL_TRANSFER && method === TRANSFER &&
        [PAYMENT_STATUSES.PENDING_PAYMENT, PAYMENT_STATUSES.REJECTED].includes(payment.status);

    function applyResponse(response) {
        setResult(response);
        if (response?.ok === true) {
            idempotencyKeyRef.current = createIdempotencyKey();
            if (!switching) onSaved?.(canComplete && complete);
            setOpen(false);
            setSwitching(false);
            setReconciled(false);
        }
    }

    function submit(event) {
        event.preventDefault();
        if (submittingRef.current || disabled) return;

        submittingRef.current = true;
        setIsSubmitting(true);

        idempotencyKeyRef.current ??= createIdempotencyKey();
        const currentKey = idempotencyKeyRef.current;
        let pending;
        try {
            pending = switching
                ? switchTransferToCash(payment.id, { reconciled, idempotencyKey: currentKey })
                : collectAppointmentPayment(appointment.id, {
                    method,
                    accountId: accountSnapshot?.id,
                    accountSnapshot,
                    amountCents: parseAmountCents(amount),
                    ...movementTimeInput(receivedAt),
                    proofSubmittedAt: payment?.proof?.submittedAt,
                    proofAttempt: payment?.proofHistory?.length ?? 0,
                    confirmedManually: confirmed,
                    confirmCancelledAllocations: reconciled,
                    exceptionReason,
                    complete: canComplete && complete,
                    idempotencyKey: currentKey,
                });
        } catch (err) {
            submittingRef.current = false;
            setIsSubmitting(false);
            throw err;
        }

        if (pending && typeof pending.then === 'function') {
            pending
                .then((res) => applyResponse(res))
                .finally(() => {
                    submittingRef.current = false;
                    setIsSubmitting(false);
                });
            return;
        }

        submittingRef.current = false;
        setIsSubmitting(false);
        applyResponse(pending);
    }

    return <>
        <button type="button" className={buttonClass} disabled={disabled || isSubmitting} onClick={() => {
            setOpen(!open); setSwitching(false); setResult(null);
        }}>Registrar cobro{group ? ' familiar' : ''}</button>
        {canSwitch && <button type="button" className={buttonClass} disabled={disabled || isSubmitting} onClick={() => {
            setOpen(true); setSwitching(true); setResult(null); setReconciled(false);
        }}>Cambiar a efectivo</button>}
        {open && !disabled && <form className="payment-form" noValidate onSubmit={submit} aria-label={switching ? 'Cambiar a efectivo' : 'Registrar cobro'}>
            {switching ? (
                <label><input type="checkbox" checked={reconciled} onChange={(event) => setReconciled(event.target.checked)} /> Confirmo que no hay transferencia en curso ni dinero recibido sin conciliar.</label>
            ) : <>
                <p>Importe {group ? 'total familiar' : 'esperado'}: RD$ {formatCents(expected)}</p>
                {payment ? <p>{method === TRANSFER ? `Transferencia · ${payment.bankAccount.bankName} · ${payment.bankAccount.accountNumber}` : 'Efectivo'}</p> :
                    <label>Método recibido<select value={method} onChange={(event) => {
                        setMethod(event.target.value);
                        setConfirmed(false);
                    }}>
                        <option value={IN_PERSON}>Efectivo</option>
                        {accounts.length > 0 && <option value={TRANSFER}>Transferencia bancaria</option>}
                    </select></label>}
                {!payment && method === TRANSFER && <label>Cuenta donde se recibió el dinero
                    <select value={accountChanged ? '' : accountSnapshot?.id ?? ''} onChange={(event) => {
                        const account = accounts.find(({ id }) => id === event.target.value);
                        setAccountSnapshot(account ? snapshotAccount(account) : null);
                        setConfirmed(false);
                    }}>
                        <option value="">Selecciona una cuenta</option>
                        {accounts.map((account) => <option key={account.id} value={account.id}>{account.bankName} · {account.accountNumber}</option>)}
                    </select>
                </label>}
                {!payment && method === TRANSFER && accountChanged && <p role="alert">La cuenta cambió. Selecciona el destino nuevamente.</p>}
                <label>Importe completo recibido (RD$)<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
                <MovementTimeFields value={receivedAt} onChange={setReceivedAt} />
                <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo que recibí el importe completo{method === TRANSFER ? ' y lo comprobé en la cuenta bancaria' : ' en efectivo'}.</label>
                {cancelledMember && <label><input type="checkbox" checked={reconciled} onChange={(event) => setReconciled(event.target.checked)} /> Concilié el importe íntegro con las citas canceladas.</label>}
                {late && <label>Motivo de verificación después de la hora de inicio<textarea value={exceptionReason} onChange={(event) => setExceptionReason(event.target.value)} /></label>}
                {canComplete && <label><input type="checkbox" checked={complete} onChange={(event) => setComplete(event.target.checked)} /> Completar esta cita y guardar el cobro en la misma operación.</label>}
            </>}
            <button type="submit" className={buttonClass} disabled={isSubmitting} aria-busy={isSubmitting}>
                {isSubmitting ? 'Guardando…' : switching ? 'Confirmar cambio a efectivo' : 'Guardar cobro'}
            </button>
            {result?.error && <p role="alert">{result.error}</p>}
        </form>}
        {!open && result?.ok && <span role="status">{switching ? 'Cambio registrado.' : 'Registro guardado.'}</span>}
    </>;
}
