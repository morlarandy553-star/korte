import { useState } from 'react';
import { BOOKING_PAYMENT_METHODS, formatCents, PAYMENT_STATUSES, PAYMENT_STATUS_LABELS } from '../../utils/bookingPayment';
import { formatBusinessInstant } from '../../utils/businessTime';
import { useBusinessNow } from '../../hooks/useBusinessClock';
import { PAYMENT_MODES } from '../../utils/paymentSettings';

function deadlineLabel(instant) {
    return `${formatBusinessInstant(instant)} (hora de Santo Domingo)`;
}

function TransferInstructions({ bankAccount, totalCents, deadlineAt, deadlineKind, policy, preview = false }) {
    const [feedback, setFeedback] = useState('');
    const amount = formatCents(totalCents);

    async function copy(label, value) {
        try {
            await navigator.clipboard.writeText(value);
            setFeedback(`${label} copiado.`);
        } catch {
            setFeedback('No se pudo copiar. Puedes seleccionar el texto para copiarlo.');
        }
    }

    return (
        <div className="reservar-transfer" aria-label="Instrucciones de transferencia">
            <dl>
                <dt>Banco</dt><dd>{bankAccount.bankName}</dd>
                <dt>Titular</dt><dd>{bankAccount.holderName}</dd>
                <dt>Tipo de cuenta</dt><dd>{bankAccount.accountType}</dd>
                <dt>Número de cuenta</dt><dd>{bankAccount.accountNumber}</dd>
                <dt>Importe completo</dt><dd>{amount} DOP</dd>
                {deadlineAt && <>
                    <dt>{preview && deadlineKind === 'last-minute' ? 'Vencimiento estimado' : 'Fecha y hora límite'}</dt>
                    <dd>{deadlineLabel(deadlineAt)}
                        {preview && deadlineKind === 'last-minute' && ` · ${policy.lastMinuteWindowMinutes} min desde el guardado`}
                    </dd>
                </>}
            </dl>
            <div className="reservar-receipt-actions">
                <button type="button" className="reservar-btn reservar-btn--secondary" onClick={() => copy('Número de cuenta', bankAccount.accountNumber)}>Copiar número de cuenta</button>
                <button type="button" className="reservar-btn reservar-btn--secondary" onClick={() => copy('Importe', amount)}>Copiar importe</button>
            </div>
            {feedback && <p role="status">{feedback}</p>}
        </div>
    );
}

export function BookingPaymentOptions({
    policy, method, accounts, accountId, accountChanged, onMethodChange, onAccountChange,
    quote, accepted, onAccept, previouslyAccepted, bookingReady, whatsappUrl,
}) {
    const isOptional = policy?.mode === PAYMENT_MODES.OPTIONAL_TRANSFER;
    const isRequired = policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER;
    const transfer = method === BOOKING_PAYMENT_METHODS.TRANSFER;
    const canChooseAccount = transfer && bookingReady && quote?.code !== 'PAYMENT_TOO_LATE';

    return (
        <section className="reservar-card" aria-labelledby="booking-payment-title">
            <h2 id="booking-payment-title" className="reservar-card__title">Modalidad de pago</h2>
            {isOptional ? (
                <label className="reservar-field">
                    <span className="reservar-field__label">Cómo quieres pagar</span>
                    <select id="booking-payment-method" className="reservar-field__input" value={method} onChange={(event) => onMethodChange(event.target.value)}>
                        <option value="">Selecciona una modalidad</option>
                        <option value={BOOKING_PAYMENT_METHODS.IN_PERSON}>Efectivo en la barbería</option>
                        <option value={BOOKING_PAYMENT_METHODS.TRANSFER}>Transferencia bancaria</option>
                    </select>
                </label>
            ) : policy && <p>{isRequired ? 'Transferencia anticipada obligatoria por el importe completo.' : 'Pago presencial.'}</p>}
            {canChooseAccount && accounts.length > 0 && (
                <label className="reservar-field">
                    <span className="reservar-field__label">Cuenta para la transferencia</span>
                    <select id="booking-bank-account" className="reservar-field__input" value={accountId} onChange={(event) => onAccountChange(event.target.value)}>
                        <option value="">Selecciona una cuenta bancaria</option>
                        {accounts.map((account) => (
                            <option key={account.id} value={account.id}>{account.bankName} · {account.accountType} · {account.accountNumber.slice(-4)}</option>
                        ))}
                    </select>
                </label>
            )}
            {accountChanged && transfer && <p className="reservar-error" role="alert">La cuenta elegida cambió o ya no está activa. Selecciona una cuenta válida y acepta sus datos.</p>}
            {quote?.ok && transfer && <>
                <p>Demostración local. Guarda la reserva para presentar un comprobante simulado.</p>
                <TransferInstructions {...quote.terms} preview />
            </>}
            {quote?.code === 'PAYMENT_TOO_LATE' ? (
                <p className="reservar-error" role="alert">
                    {quote.error}{whatsappUrl && <> <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a></>}
                </p>
            ) : (quote && !quote.ok && !['PAYMENT_ACCOUNT_UNAVAILABLE', 'PAYMENT_METHOD_REQUIRED'].includes(quote.code)) && (
                <p className="reservar-error" role="alert">{quote.error}</p>
            )}
            {canChooseAccount && accounts.length === 0 && <p className="reservar-error" role="alert">No hay cuentas de transferencia disponibles. Contacta al barbero.</p>}
            {quote?.ok && bookingReady && (
                <div className="reservar-field">
                    {previouslyAccepted && !accepted && <p role="status">Las condiciones de la reserva cambiaron. Revísalas antes de aceptar.</p>}
                    {isOptional && transfer && <p>Puedes transferir por adelantado o al llegar. El barbero debe verificar el dinero recibido antes de comenzar el servicio.</p>}
                    <label>
                        <input id="booking-accept-payment" type="checkbox" checked={accepted} onChange={(event) => onAccept(event.target.checked)} />{' '}
                        Acepto las condiciones de pago de esta reserva
                    </label>
                </div>
            )}
        </section>
    );
}

export function BookingPaymentReceipt({ bookingId, payment, onSubmitProof }) {
    const [feedback, setFeedback] = useState('');
    const now = useBusinessNow();
    const transfer = Boolean(payment);
    const label = transfer ? (payment.status === PAYMENT_STATUSES.VERIFIED ? 'Pago verificado (simulación)' : PAYMENT_STATUS_LABELS[payment.status]) : 'Sin cobro registrado';
    const correction = payment?.status === PAYMENT_STATUSES.REJECTED;
    const pending = payment?.status === PAYMENT_STATUSES.PENDING_PAYMENT || correction;
    const deadline = payment?.deadlineAt ? Date.parse(payment.deadlineAt) : Infinity;
    const timely = correction ? now.getTime() < deadline : now.getTime() <= deadline;
    const canSubmit = pending && timely && !payment.reservationChanged && !payment.reservationDecision;
    const proofLabel = !transfer || payment.cashSelected ? 'No requerido' : payment.proof ? 'Presentado (simulado)'
        : correction ? 'Último intento rechazado' : 'Sin presentar';
    const lines = [
        ['Identificador de reserva', bookingId],
        ['Modalidad de pago', !transfer || payment.cashSelected ? 'Pago presencial en efectivo' : payment.policy.mode === PAYMENT_MODES.REQUIRED_TRANSFER ? 'Transferencia obligatoria histórica' : 'Transferencia bancaria opcional'],
        ['Estado del pago', label],
        ['Comprobante de transferencia', proofLabel],
        ...(payment?.deadlineAt ? [['Fecha y hora límite', deadlineLabel(payment.deadlineAt)]] : []),
    ];

    function submitProof() {
        const result = onSubmitProof(payment.id, payment.rejectedAttempts ?? 0);
        setFeedback(result?.ok ? '' : result?.error || 'No se pudo presentar el comprobante simulado.');
    }

    return (
        <>
            {lines.map(([title, value]) => (
                <div className="reservar-receipt__row" key={title}>
                    <span className="reservar-receipt__label">{title}</span>
                    <strong className="reservar-receipt__value">{value}</strong>
                </div>
            ))}
            {canSubmit && <TransferInstructions {...payment} deadlineAt={null} />}
            {canSubmit && payment.policy.mode === PAYMENT_MODES.OPTIONAL_TRANSFER && <p>Si transfieres al llegar, confirma el pago con el barbero antes del servicio.</p>}
            {canSubmit && (
                <div className="reservar-field">
                    <p>Presenta un comprobante simulado. La demostración guarda solo la fecha de presentación y deja el pago pendiente de verificación.</p>
                    <button type="button" className="reservar-btn reservar-btn--secondary" onClick={submitProof}>
                        {correction ? 'Presentar otro comprobante simulado' : 'Presentar comprobante simulado'}
                    </button>
                </div>
            )}
            {correction && !timely && !payment.reservationDecision && <p role="status">El plazo terminó. Contacta al barbero para conocer su decisión.</p>}
            {pending && payment.reservationChanged && !payment.reservationDecision && <p role="status">La reserva cambió. Contacta al barbero para revisar el pago.</p>}
            {feedback && <p role="alert" className="reservar-error">{feedback}</p>}
        </>
    );
}
