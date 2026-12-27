import { useCallback, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildBookingUrl, ROUTES } from '../constants/routes';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { validateShopSlug } from '../utils/shopProfile';
import { AppIcon } from '../components/icons/AppIcon';
import { CreateAction } from '../components/ui/PageHeader';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import { FinancialSummary } from '../components/appointments/FinancialSummary';
import { AppointmentPaymentStatus } from '../components/appointments/PaymentManagement';
import { useKorte } from '../context/useKorte';
import { useBusinessClock } from '../hooks/useBusinessClock';
import { formatTime12 } from '../utils/formatTime';
import { formatPhoneForDisplay } from '../utils/phone';
import { getHistoricalInterval, historicalText } from '../utils/appointmentHistory';
import { minutesToTime } from '../utils/availability';
import { PAYMENT_STATUSES } from '../utils/bookingPayment';
import { formatGroupBadge } from '../utils/groupBooking';
import { countdown, dateLabel, getInicioModel, money, paymentLabel } from './inicioModel';
import './Inicio.css';

const STATUS_LABELS = {
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
    held: 'Retenida',
    no_show: 'No asistió (No-show)',
};
const clientName = (item) => historicalText(item.clientName, 'Cliente no disponible');
const price = (item) => money(Math.round(item.price * 100));
const phone = (item) => formatPhoneForDisplay(historicalText(item.clientPhone));

function StartTime({ time }) {
    return <time className="inicio-time" dateTime={time}>{formatTime12(time)}</time>;
}

function Interval({ item }) {
    const { endMin } = getHistoricalInterval(item);
    return (
        <span>
            <StartTime time={item.startTime} /> – <StartTime time={minutesToTime(endMin)} />
            {endMin === 1440 && ' del día siguiente'} · <span className="inicio-duration">{item.durationMinutes} min</span>
        </span>
    );
}

function Header({ shop, today, booking, onCreate }) {
    const [feedback, setFeedback] = useState(null);
    const isRemoteEnvironment = isSupabaseConfigured && import.meta.env.MODE !== 'test';
    const hasConfiguredSlug = validateShopSlug(shop?.slug, { required: true }).valid;
    async function copyLink() {
        if (isRemoteEnvironment && !hasConfiguredSlug) {
            setFeedback({
                message: 'Configura tu identificador público (slug) en Configuración antes de compartir el enlace.',
            });
            return;
        }
        const url = buildBookingUrl(window.location.origin, shop.slug);
        try {
            await navigator.clipboard.writeText(url);
            setFeedback({ message: 'Enlace de reservas copiado.' });
        } catch {
            setFeedback({ message: 'No se pudo copiar el enlace. Puedes copiarlo manualmente.', url });
        }
    }
    return (
        <header className="inicio-header">
            <h1 translate="no">{shop.name}</h1>
            <div className="inicio-actions">
                <button type="button" className="inicio-copy" onClick={copyLink}
                    aria-label="Copiar enlace de reservas" title="Copiar enlace de reservas">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <path d="M10 13.9a4.8 4.8 0 0 0 6.8 0l3.1-3.1a4.8 4.8 0 0 0-6.8-6.8l-1.8 1.8M14 10.1a4.8 4.8 0 0 0-6.8 0L4.1 13.2a4.8 4.8 0 0 0 6.8 6.8l1.8-1.8" />
                    </svg>
                </button>
                <CreateAction label="Nueva cita" onClick={onCreate} />
            </div>
            <div className="inicio-day">
                <time dateTime={today}>{dateLabel(today, today)}</time>
                <span className="inicio-badge" data-open={Boolean(booking.slots)}>{booking.label}</span>
            </div>
            <div className="inicio-feedback" role="status">
                {feedback?.message}
                {feedback?.url && <input aria-label="Enlace de reservas" type="url" name="booking-url"
                    spellCheck={false} autoComplete="off" readOnly value={feedback.url}
                    onFocus={(event) => event.target.select()} />}
            </div>
        </header>
    );
}

function NextAppointment({ model, now, paymentIssues }) {
    const { today, upcoming: [next], started, upcomingIncomplete, agenda } = model;
    if (!next) {
        let title = 'Sin próximas citas';
        if (upcomingIncomplete) title = 'Sin próximas citas verificadas';
        else if (started.size) title = 'Hay citas por completar';
        else if (agenda.some((item) => item.status === 'held')) title = 'Sin citas confirmadas';
        return (
            <section className="inicio-empty" aria-label="Próxima cita">
                <h2>{title}</h2>
            </section>
        );
    }

    const group = formatGroupBadge(next);
    const amount = price(next);
    const when = countdown(next, now);
    return (
        <section aria-label="Próxima cita">
            <details key={next.id} className="inicio-hero">
                <summary>
                    <span className="inicio-eyebrow">
                        <span><span className="inicio-kicker">Próxima cita</span>{when && ' · ' + when}</span>
                        <AppIcon name="chevronRight" size={18} />
                    </span>
                    {next.date !== today && <time dateTime={next.date}>{dateLabel(next.date, today)}</time>}
                    <span className="inicio-hero-body">
                        <StartTime time={next.startTime} />
                        <span className="inicio-person">
                            <strong>{clientName(next)}</strong>
                            <span>{next.serviceName}</span>
                            {group && <span>{group}</span>}
                        </span>
                        <span className="inicio-price" data-long={amount.length > 9}>
                            <strong>{amount}</strong>
                            <span>{paymentLabel(next, model.payments.get(next.id), paymentIssues)}</span>
                        </span>
                    </span>
                </summary>
                <p>{STATUS_LABELS[next.status]} · <Interval item={next} />
                    {phone(next) && ' · ' + phone(next)}</p>
            </details>
        </section>
    );
}

function DailyMetrics({ model, paymentIssues }) {
    const { metrics, finances, unavailable } = model;
    const longest = Math.max(...metrics.map(([, value]) => value.length));
    const size = longest > 14 ? 'long' : longest > 10 ? 'medium' : 'short';
    return (
        <section className="inicio-totals" aria-label="Resumen del día">
            <dl data-size={size}>
                {metrics.map(([label, value]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            {!unavailable && !paymentIssues && finances.pendingTransfers !== 0 && (
                <p>Transferencias en verificación (saldo actual) · <strong>{money(finances.pendingTransfers)}</strong></p>
            )}
            {!unavailable && model.financialIssues &&
                <p role="status">Hay datos financieros sin verificar. Revisa el detalle financiero.</p>}
            {!unavailable && !paymentIssues && finances.undatedReceived !== 0 &&
                <p>Hay cobros sin fecha efectiva fuera del total de hoy.</p>}
        </section>
    );
}

function AppointmentRow({ item, payment, issues, started, onComplete }) {
    const summary = useRef(null);
    const amount = price(item);
    const group = formatGroupBadge(item);
    const label = paymentLabel(item, payment, issues);
    return (
        <li className="inicio-row" data-status={item.status}>
            <details>
                <summary ref={summary} data-long={amount.length > 11}>
                    <StartTime time={item.startTime} />
                    <span className="inicio-client">
                        <strong>{clientName(item)}</strong>
                        <span className="inicio-service">{item.serviceName}</span>
                        {group && <small>{group}</small>}
                        {started && <small>Hora de inicio alcanzada</small>}
                    </span>
                    <span className="inicio-row-meta">
                        <span className="inicio-state">{STATUS_LABELS[item.status]}</span>
                        <span className="inicio-amount">{amount}</span>
                    </span>
                    <AppIcon name="chevronRight" size={16} />
                </summary>
                <div className="inicio-row-detail">
                    <p><Interval item={item} /></p>
                    {label && <p>{item.paymentId && payment ? <AppointmentPaymentStatus appointment={item} /> : label}</p>}
                    {phone(item) && <p>{phone(item)}</p>}
                    {started && onComplete && (
                        <button type="button" className="ui-button ui-button--primary" onClick={() => {
                            if (onComplete(item.id)) summary.current?.focus();
                        }}>
                            {payment === PAYMENT_STATUSES.VERIFIED ? 'Completar cita pagada' : 'Completar sin registrar cobro'}
                        </button>
                    )}
                </div>
            </details>
        </li>
    );
}

function Agenda({ model, changeStatus, paymentIssues }) {
    const { agenda, started, payments, agendaMessage } = model;
    const [feedback, setFeedback] = useState(null);
    function complete(id) {
        const result = changeStatus(id, 'completed');
        setFeedback(result?.ok ? { ok: true, message: 'Cita completada.' }
            : { ok: false, message: result?.error || 'No se pudo actualizar la cita.' });
        return result?.ok;
    }
    return (
        <section className="inicio-agenda" aria-labelledby="inicio-agenda-heading">
            <div className="inicio-heading">
                <h2 id="inicio-agenda-heading">Agenda del día</h2>
                <Link to={ROUTES.CALENDARIO}>Ver agenda <AppIcon name="chevronRight" size={16} /></Link>
            </div>
            {feedback && <p role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
            {agendaMessage && <p>{agendaMessage}</p>}
            {agenda.length > 0 && (
                <ol>
                    {agenda.map((item) => (
                        <AppointmentRow key={item.id} item={item} started={started.has(item)}
                            payment={payments.get(item.id)} issues={paymentIssues} onComplete={model.canComplete ? complete : null} />
                    ))}
                </ol>
            )}
        </section>
    );
}

function Availability({ slots }) {
    const [first] = slots;
    const allCompatible = slots.every((slot) => !slot.partial);
    return (
        <details className="inicio-availability">
            <summary>
                <span>Próximo horario libre · <StartTime time={first.time} />
                    {first.partial && <small>Disponibilidad parcial · Ver servicios</small>}
                </span>
                <AppIcon name="chevronRight" size={18} />
            </summary>
            {allCompatible && <p>Todos los servicios están disponibles en estos horarios.</p>}
            <ul aria-label="Horas de inicio disponibles" data-compact={allCompatible}>
                {slots.map(({ time, services, partial }) => (
                    <li key={time}>
                        <StartTime time={time} />
                        {!allCompatible && ' · ' + (partial ? services.join(', ') : 'Todos los servicios')}
                    </li>
                ))}
            </ul>
        </details>
    );
}

function Secondary({ model }) {
    const { booking, upcoming, finances, financialIssues, upcomingIncomplete, unavailable } = model;
    return (
        <div className="inicio-secondary">
            {upcoming.length > 1 && (
                <details>
                    <summary>Siguientes citas confirmadas <AppIcon name="chevronRight" size={18} /></summary>
                    <ol>
                        {upcoming.slice(1).map((item) => (
                            <li key={item.id}>
                                <time dateTime={item.date}>{dateLabel(item.date, model.today)}</time> · <Interval item={item} />
                                <p><strong>{clientName(item)}</strong> · {item.serviceName}
                                    {formatGroupBadge(item) && ' · ' + formatGroupBadge(item)}</p>
                                <p>{phone(item) && phone(item) + ' · '}<strong>{price(item)}</strong></p>
                            </li>
                        ))}
                    </ol>
                </details>
            )}
            {booking.slots && <Availability slots={booking.slots} />}
            {!unavailable && (
                <details>
                    <summary>Detalle financiero <AppIcon name="chevronRight" size={18} /></summary>
                    <p><strong>Proyección del día · <span className="inicio-amount">{money(model.projection)}</span></strong></p>
                    <p>Suma el precio de los servicios completados y las citas confirmadas de hoy, aunque ya haya llegado su hora. Los anticipos y cobros no se suman otra vez.</p>
                    <p>Los cobros pendientes son servicios completados hoy sin cobro registrado. Una transferencia en verificación puede corresponder al mismo servicio.</p>
                    <FinancialSummary summary={finances} incomplete={financialIssues || upcomingIncomplete} />
                    <Link to={ROUTES.ESTADISTICAS}>Ver estadísticas <AppIcon name="chevronRight" size={16} /></Link>
                </details>
            )}
        </div>
    );
}

export function Inicio() {
    const context = useKorte();
    const [now, refreshClock] = useBusinessClock();
    const model = useMemo(() => getInicioModel(context, now), [context, now]);
    const { shop, changeAppointmentStatus, activeServices, clients, createAppointment, getSlotsForDate } = context;
    const paymentIssues = model.unavailable || context.paymentHistoryIssues;
    const [creating, setCreating] = useState(false);
    const [confirmation, setConfirmation] = useState('');
    const close = useCallback(() => setCreating(false), []);
    function open(event) {
        event.currentTarget.focus();
        setConfirmation('');
        setCreating(true);
    }
    function save(payload) {
        const applyResult = (result) => {
            if (result?.ok) {
                close();
                refreshClock();
                setConfirmation(`Cita confirmada para el ${dateLabel(payload.date, model.today)} a las ${formatTime12(payload.startTime)}.`);
            }
            return result;
        };
        const pending = createAppointment({ ...payload, source: 'panel' });
        if (pending && typeof pending.then === 'function') {
            return pending.then(applyResult);
        }
        return applyResult(pending);
    }
    return (<>
        <div className="inicio-page">
            <Header key={shop.slug} shop={shop} today={model.today} booking={model.booking} onCreate={open} />
            <div role="status" className="inicio-confirmation">{confirmation}</div>
            {model.incomplete && <p role="alert">Los totales de hoy no se pueden verificar. Revisa el historial en Reservas.</p>}
            {model.unavailable && <p role="status">Los datos pueden estar desactualizados. Recarga antes de hacer cambios.</p>}
            {!model.unavailable && model.upcomingIncomplete && <p role="status">Solo se muestran las próximas citas verificadas. Revisa el resto del historial en Reservas.</p>}
            <NextAppointment model={model} now={now} paymentIssues={paymentIssues} />
            <DailyMetrics model={model} paymentIssues={paymentIssues} />
            <div className="inicio-content">
                <Agenda key={model.today} model={model} changeStatus={changeAppointmentStatus} paymentIssues={paymentIssues} />
                <Secondary model={model} />
            </div>
        </div>
        {creating && <div className="inicio-form">
            <AppointmentFormModal isOpen mode="create" onClose={close} onSave={save}
                services={activeServices} clients={clients} getSlotsForDate={getSlotsForDate} formatSlot={formatTime12} />
        </div>}
    </>);
}
