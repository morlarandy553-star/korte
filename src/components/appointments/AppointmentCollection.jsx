import { useRef, useState } from 'react';
import { useKorte } from '../../context/useKorte';
import { BOOKING_PAYMENT_METHODS, bookingPaymentAmounts, effectivePaymentMethod, formatCents, paymentTermsKey, PAYMENT_STATUSES, snapshotAccount } from '../../utils/bookingPayment';
import { hasAppointmentStarted } from '../../utils/appointmentHistory';
import { calculateAppointmentBalance, PAYMENT_TYPES } from '../../utils/financeUtils';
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
    const { appointments, paymentSettings, payments = [], collectAppointmentPayment, recordFlexiblePayment, switchTransferToCash } = useKorte();
    const payment = entry?.payment;
    const [open, setOpen] = useState(false);
    const [draftMethod, setMethod] = useState(IN_PERSON);
    const [paymentType, setPaymentType] = useState(PAYMENT_TYPES.FULL);
    const [accountSnapshot, setAccountSnapshot] = useState(null);
    const [amount, setAmount] = useState('');
    const [tipAmount, setTipAmount] = useState('');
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

    const group = isGroupAppointment(appointment);
    const balance = calculateAppointmentBalance(appointment, payments);
    const hasFlexibleFlow = typeof recordFlexiblePayment === 'function' && !group;
    const allowPostPaymentAction = hasFlexibleFlow && balance.paidCents > 0 && !payment?.policy?.mode;

    if (!collectAppointmentPayment || !['confirmed', 'completed'].includes(appointment.status) ||
        (payment?.status === PAYMENT_STATUSES.VERIFIED && !allowPostPaymentAction) ||
        (appointment.paymentId && !entry && !allowPostPaymentAction) ||
        payment?.policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER) return null;

    const participants = entry?.participants.map((participant) => participant.appointment)
        ?? (group ? appointments.filter((item) => item?.bookingGroupId === appointment.bookingGroupId) : [appointment]);
    const expected = payment?.totalCents ?? bookingPaymentAmounts(participants)?.totalCents;
    if (!expected) return null;

    const method = payment && !hasFlexibleFlow ? effectivePaymentMethod(payment) : draftMethod;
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
        const parsedAmountCents = parseAmountCents(amount);
        const parsedTipCents = tipAmount.trim() ? (parseAmountCents(tipAmount) ?? 0) : 0;
        const useFlexiblePayment = hasFlexibleFlow && (
            paymentType !== PAYMENT_TYPES.FULL
            || parsedTipCents > 0
            || method === 'card'
            || balance.paidCents > 0
        );
        let pending;
        try {
            pending = switching
                ? switchTransferToCash(payment.id, { reconciled, idempotencyKey: currentKey })
                : useFlexiblePayment
                    ? recordFlexiblePayment(appointment.id, {
                        method,
                        paymentType,
                        accountId: accountSnapshot?.id,
                        accountSnapshot,
                        amountCents: parsedAmountCents,
                        tipCents: parsedTipCents,
                        ...movementTimeInput(receivedAt),
                        complete: canComplete && complete,
                        idempotencyKey: currentKey,
                    })
                    : collectAppointmentPayment(appointment.id, {
                        method,
                        accountId: accountSnapshot?.id,
                        accountSnapshot,
                        amountCents: parsedAmountCents,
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

    const toggleOpen = () => {
        const nextOpen = !open;
        setOpen(nextOpen);
        setSwitching(false);
        setResult(null);
        if (nextOpen && hasFlexibleFlow) {
            const defaultType = balance.paidCents > 0
                ? (balance.remainingCents > 0 ? PAYMENT_TYPES.BALANCE : PAYMENT_TYPES.REFUND)
                : PAYMENT_TYPES.FULL;
            setPaymentType(defaultType);
            if (defaultType === PAYMENT_TYPES.BALANCE && balance.remainingCents > 0) {
                setAmount((balance.remainingCents / 100).toFixed(2));
            } else if (defaultType === PAYMENT_TYPES.REFUND) {
                setAmount(((balance.paidCents - balance.refundedCents) / 100).toFixed(2));
            }
        }
    };

    const actionLabel = hasFlexibleFlow && balance.paidCents > 0
        ? (balance.remainingCents > 0 ? 'Registrar saldo / devolución' : 'Registrar devolución')
        : `Registrar cobro${group ? ' familiar' : ''}`;

    return <>
        <button type="button" className={buttonClass} disabled={disabled || isSubmitting} onClick={toggleOpen}>{actionLabel}</button>
        {canSwitch && <button type="button" className={buttonClass} disabled={disabled || isSubmitting} onClick={() => {
            setOpen(true); setSwitching(true); setResult(null); setReconciled(false);
        }}>Cambiar a efectivo</button>}
        {open && !disabled && <form className="payment-form" noValidate onSubmit={submit} aria-label={switching ? 'Cambiar a efectivo' : 'Registrar cobro'}>
            {switching ? (
                <label><input type="checkbox" checked={reconciled} onChange={(event) => setReconciled(event.target.checked)} /> Confirmo que no hay transferencia en curso ni dinero recibido sin conciliar.</label>
            ) : <>
                <p>Importe {group ? 'total familiar' : 'esperado'}: RD$ {formatCents(expected)}</p>
                {hasFlexibleFlow && (
                    <p>
                        Total del servicio: RD$ {formatCents(balance.totalCents)} · Abonado: RD$ {formatCents(balance.paidCents)} · Pendiente: RD$ {formatCents(balance.remainingCents)}
                        {balance.tipCents > 0 ? ` · Propina: RD$ ${formatCents(balance.tipCents)}` : ''}
                    </p>
                )}
                {hasFlexibleFlow && (
                    <label>Tipo de movimiento
                        <select value={paymentType} onChange={(event) => {
                            const nextType = event.target.value;
                            setPaymentType(nextType);
                            if (nextType === PAYMENT_TYPES.BALANCE && balance.remainingCents > 0) {
                                setAmount((balance.remainingCents / 100).toFixed(2));
                            } else if (nextType === PAYMENT_TYPES.FULL && balance.remainingCents > 0) {
                                setAmount((balance.remainingCents / 100).toFixed(2));
                            } else if (nextType === PAYMENT_TYPES.REFUND && balance.paidCents > balance.refundedCents) {
                                setAmount(((balance.paidCents - balance.refundedCents) / 100).toFixed(2));
                            } else if (nextType === PAYMENT_TYPES.DEPOSIT) {
                                setAmount('');
                            }
                        }}>
                            <option value={PAYMENT_TYPES.FULL}>Pago completo</option>
                            <option value={PAYMENT_TYPES.DEPOSIT}>Seña / Depósito</option>
                            <option value={PAYMENT_TYPES.BALANCE}>Saldo</option>
                            {balance.paidCents - balance.refundedCents > 0 && (
                                <option value={PAYMENT_TYPES.REFUND}>Devolución</option>
                            )}
                        </select>
                    </label>
                )}
                {payment && !hasFlexibleFlow ? <p>{method === TRANSFER ? `Transferencia · ${payment.bankAccount.bankName} · ${payment.bankAccount.accountNumber}` : 'Efectivo'}</p> :
                    <label>Método recibido<select value={method} onChange={(event) => {
                        setMethod(event.target.value);
                        setConfirmed(false);
                    }}>
                        <option value={IN_PERSON}>Efectivo</option>
                        {hasFlexibleFlow && <option value="card">Tarjeta</option>}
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
                {hasFlexibleFlow && paymentType !== PAYMENT_TYPES.REFUND && (
                    <label>Propina (RD$, opcional)<input type="number" min="0" step="0.01" value={tipAmount} onChange={(event) => setTipAmount(event.target.value)} /></label>
                )}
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
