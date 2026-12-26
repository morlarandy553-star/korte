import { useMemo, useRef } from 'react';
import { AppointmentActions } from '../components/appointments/AppointmentActions';
import { AppointmentPaymentStatus } from '../components/appointments/PaymentManagement';
import { AppIcon } from '../components/icons/AppIcon';
import { CreateAction, PageHeader } from '../components/ui/PageHeader';
import { ROUTES } from '../constants/routes';
import { useKorte } from '../context/useKorte';
import { getHistoricalInterval, hasAppointmentStarted, historicalText, isHistoricalPrice } from '../utils/appointmentHistory';
import { minutesToTime, timeToMinutes } from '../utils/availability';
import { addCivilDays, formatCivilDate } from '../utils/businessTime';
import { formatTime12 } from '../utils/formatTime';
import { formatGroupBadge } from '../utils/groupBooking';
import { formatPhoneForDisplay } from '../utils/phone';
import { countdown, dateLabel, money, paymentLabel } from './inicioModel';
import { dailyTimeline, restrictedStarts } from './agendaDiaria.js';

const labels = {
    confirmed: 'Confirmada',
    completed: 'Completada',
    held: 'Retenida por pago',
    cancelled: 'Cancelada',
    no_show: 'No asistió (No-show)',
};
const views = { appointments: 'Solo citas', agenda: 'Agenda', available: 'Disponibles' };

export function DayHeader({ date, monday, today, appointments, onDate, onCreate }) {
    const marked = useMemo(() => new Set(appointments.filter((item) => item && item.status !== 'cancelled')
        .map((item) => item.date)), [appointments]);
    return (
        <>
            <PageHeader title="Agenda" actions={<CreateAction label="Nueva cita" onClick={onCreate} />} />
            <div className="agenda-period">
                <label className="agenda-month">
                    <span>{formatCivilDate(date, { month: 'long' })} {date.slice(0, 4)}</span>
                    <AppIcon name="chevronRight" size={18} />
                    <input className="calendario-nav__date-input" type="date" name="agendaDate" autoComplete="off"
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && event.currentTarget.showPicker) {
                                event.preventDefault();
                                event.currentTarget.showPicker();
                            }
                        }}
                        aria-label="Seleccionar fecha en calendario" value={date}
                        onChange={(event) => { if (event.target.value) onDate(event.target.value); }} />
                </label>
                <button type="button" onClick={() => onDate(null)}>Hoy</button>
                {[-1, 1].map((step) => (
                    <button key={step} type="button" aria-label={step < 0 ? 'Semana anterior' : 'Semana siguiente'}
                        onClick={() => onDate(addCivilDays(date, step * 7))}>
                        <AppIcon name="chevronRight" size={20} />
                    </button>
                ))}
            </div>
            <div className="agenda-strip" role="group" aria-label="Seleccionar día de la semana">
                {Array.from({ length: 7 }, (_, index) => {
                    const value = addCivilDays(monday, index);
                    const hasItems = marked.has(value);
                    return (
                        <button key={value} type="button" onClick={() => onDate(value === today ? null : value)}
                            aria-pressed={date === value} aria-current={today === value ? 'date' : undefined}
                            aria-label={dateLabel(value, today) + (hasItems ? ', con citas' : '')}>
                            <span>{formatCivilDate(value, { weekday: 'short' }).replace('.', '')}</span>
                            <strong>{Number(value.slice(-2))}</strong>
                            {hasItems && <i aria-hidden="true" />}
                        </button>
                    );
                })}
            </div>
        </>
    );
}

function Time({ minute }) {
    const value = minutesToTime(minute);
    return <time dateTime={value}>{formatTime12(value)}{minute === 1440 && ' (+1 día)'}</time>;
}

function Range({ start, end }) {
    if (start === null) return <span className="agenda-range">Hora sin verificar</span>;
    return <span className="agenda-range"><Time minute={start} />
        {Number.isInteger(end) && <><span className="agenda-dash"> – </span><Time minute={end} /></>}</span>;
}

function Appointment({ item, history, next, actions, payment, issues }) {
    const entry = history.entries.get(item);
    const interval = getHistoricalInterval(item);
    const group = formatGroupBadge(item);
    const phone = formatPhoneForDisplay(historicalText(item.clientPhone));
    const amount = isHistoricalPrice(item.price) ? money(Math.round(item.price * 100)) : 'Precio no disponible';
    const financial = entry.messages.length ? 'Pago sin verificar' : paymentLabel(item, payment, issues);
    const verified = !entry.messages.length;
    return (
        <details className="agenda-appointment" data-status={historicalText(item.status)} data-next={next}>
            <summary>
                {next && <span className="agenda-next">Próxima · {countdown(item, actions.now) || dateLabel(item.date, actions.today)}</span>}
                <Range start={timeToMinutes(item.startTime)} end={interval?.endMin} />
                <span className="agenda-person">
                    <strong>{verified && item.status === 'completed' && <AppIcon name="check" size={15} />}
                        {historicalText(item.clientName, 'Cliente no disponible')}</strong>
                    <span>{historicalText(item.serviceName, 'Servicio no disponible')}</span>
                    <span className="calendario-status-pill" data-compact={verified && ['confirmed', 'completed'].includes(item.status)}>
                        {verified ? labels[item.status] : 'Historial por revisar'}
                    </span>
                    {group && <small className="agenda-member">{group}</small>}
                </span>
                <span className="agenda-value" data-long={amount.length > 11}>
                    <strong>{amount}</strong>
                    {financial && <span className="agenda-payment">{payment && item.paymentId && verified
                        ? <AppointmentPaymentStatus appointment={item} /> : financial}</span>}
                </span>
                <AppIcon name="chevronRight" size={16} />
            </summary>
            <div className="agenda-actions">
                <p>{verified && labels[item.status] + ' · '}{interval ? item.durationMinutes + ' min' : 'Duración no disponible'}{phone && ' · ' + phone}</p>
                <AppointmentActions compact appointment={item} historyEntry={entry} formatTime={formatTime12} {...actions} />
            </div>
        </details>
    );
}

function CompatibleServices({ slots }) {
    const groups = [];
    for (const { time, compatibleServices } of slots) {
        const last = groups.at(-1);
        if (last && last.services.length === compatibleServices.length &&
            last.services.every((service, index) => service.id === compatibleServices[index].id)) {
            last.end = time;
        } else {
            groups.push({ start: time, end: time, services: compatibleServices });
        }
    }
    return (
        <details className="agenda-compatible">
            <summary>Servicios compatibles <AppIcon name="chevronRight" size={14} /></summary>
            {groups.map(({ start, end, services }) => (
                <p key={start}>
                    <Range start={timeToMinutes(start)} end={start === end ? null : timeToMinutes(end)} />
                    {' · '}{services.map((service) => service.name).join(', ')}
                </p>
            ))}
        </details>
    );
}

function Space({ event, onBook, showServices }) {
    const { type, start, end, slots, label } = event;
    if (type === 'now') return <div className="agenda-now" aria-label="Hora actual"><Time minute={start} /></div>;
    if (type !== 'free') return (
        <div className="agenda-interruption">
            <Range start={start} end={end} />
            <AppIcon name={type === 'break' ? 'pause' : 'lock'} size={16} />
            <span>{label}</span>
        </div>
    );
    return (
        <div className="agenda-free">
            <Range start={start} end={end} />
            <span>{Math.floor(end - start)} min libres</span>
            <button type="button" onClick={(event) => onBook(event, slots)}
                aria-label={`Agendar de ${formatTime12(slots[0].time)} a ${formatTime12(minutesToTime(end))}`}>
                <span aria-hidden="true">+</span> Agendar
            </button>
            {showServices && <CompatibleServices slots={slots} />}
        </div>
    );
}

export function AgendaDiaria({ day, today, actions, onBook, onWeek, view, onView }) {
    const { appointmentHistory: history, appointments, activeServices, managedPayments, paymentHistoryIssues } = useKorte();
    const { now } = actions;
    const events = useMemo(() => dailyTimeline(day, history, now), [day, history, now]);
    const availableButton = useRef(null);
    // La ocupación, los márgenes y las familias ya se resolvieron con el día completo.
    const visible = view === 'agenda' ? events :
        events.filter((event) => event.type === (view === 'available' ? 'free' : 'appointment'));
    const cancelled = appointments.filter((item) => item?.date === day.dateISO && item.status === 'cancelled')
        .sort((a, b) => historicalText(a.startTime).localeCompare(historicalText(b.startTime)));
    const noShows = appointments.filter((item) => item?.date === day.dateISO && item.status === 'no_show')
        .sort((a, b) => historicalText(a.startTime).localeCompare(historicalText(b.startTime)));
    const next = day.dayAppointments.find((item) => item.status === 'confirmed' &&
        !history.entries.get(item).messages.length && !hasAppointmentStarted(item, now));
    const completed = day.dayAppointments.filter((item) => item.status === 'completed').length;
    const total = day.dayAppointments.length;
    const payments = new Map(managedPayments.map(({ payment }) => [payment.id, payment.status]));
    const renderItem = (item) => <Appointment item={item} next={item === next} actions={actions} history={history}
        payment={payments.get(item.paymentId)} issues={paymentHistoryIssues} />;
    const reasons = view === 'agenda' ? restrictedStarts(day.rows) : [];
    const open = day.daySchedule?.isOpen;
    return (
        <section className="agenda-day" aria-label="Agenda del día">
            <div className="agenda-views" role="group" aria-label="Vista del día">
                {Object.entries(views).map(([key, label]) => (
                    <button key={key} type="button" ref={key === 'available' ? availableButton : null}
                        aria-pressed={view === key} onClick={() => onView(key)}>{label}</button>
                ))}
            </div>
            <div className="agenda-progress">
                <details>
                    <summary>
                        <span>{day.partialHistory ? 'Turnos del día: Sin verificar' :
                            `${completed} de ${total} ${total === 1 ? 'cita completada' : 'citas completadas'}`}</span>
                        <AppIcon name="chevronRight" size={16} />
                    </summary>
                    {open && <p>Jornada · <Range start={timeToMinutes(day.daySchedule.openTime)}
                        end={timeToMinutes(day.daySchedule.closeTime)} /></p>}
                    {reasons.length > 0 && <p>Inicios no disponibles</p>}
                    {reasons.map(({ start, end, reason }) => (
                        <p className="agenda-reason" key={start}>
                            <Time minute={start} />{end !== start && <> a <Time minute={end} /></>} · {reason}
                        </p>
                    ))}
                </details>
                <button type="button" onClick={onWeek}>Vista semanal</button>
            </div>
            {view === 'appointments' && !total && (
                <div className="agenda-empty">
                    <p>{day.partialHistory ? 'No hay citas verificables para esta fecha.' : 'No hay citas activas para esta fecha.'}</p>
                    <button type="button" onClick={onBook}>Nueva cita</button>
                    <button type="button" onClick={() => {
                        onView('available');
                        availableButton.current?.focus();
                    }}>Ver disponibles</button>
                </div>
            )}
            {view !== 'appointments' && day.fullBlock && <p className="agenda-notice">Día bloqueado{day.fullBlock.reason && ' · ' + day.fullBlock.reason}</p>}
            {view !== 'appointments' && !day.fullBlock && day.daySchedule && !open && <p className="agenda-notice">Día cerrado</p>}
            {view !== 'appointments' && open && !day.fullBlock && !day.unverifiable && !events.some((event) => event.type === 'free') &&
                <p className="agenda-notice">{!activeServices.length ? 'Sin servicios activos' :
                    day.dateISO < today ? 'Jornada finalizada' : 'Sin horarios disponibles'}</p>}
            <ol className="agenda-timeline">
                {visible.map((event) => {
                    const { item, family } = event;
                    return (
                        <li key={item ? history.entries.get(item).key : event.type + event.start}
                            data-kind={event.type} data-joined={event.joined} data-start={minutesToTime(event.start)}>
                            {family && <div className="agenda-family">
                                <strong>Familia · {family.count} personas</strong>
                                <span>{family.count === item.bookingGroupSize ? 'Total' : 'Subtotal'} · {money(family.cents)}</span>
                            </div>}
                            {item ? renderItem(item) : <Space event={event} onBook={onBook} showServices={view === 'available'} />}
                        </li>
                    );
                })}
            </ol>
            {view !== 'available' && noShows.length > 0 && <details className="agenda-cancelled agenda-noshow">
                <summary>Inasistencias ({noShows.length}) <AppIcon name="chevronRight" size={16} /></summary>
                {noShows.map((item) => <div key={history.entries.get(item).key}>{renderItem(item)}</div>)}
            </details>}
            {view !== 'available' && cancelled.length > 0 && <details className="agenda-cancelled">
                <summary>Canceladas ({cancelled.length}) <AppIcon name="chevronRight" size={16} /></summary>
                {cancelled.map((item) => <div key={history.entries.get(item).key}>{renderItem(item)}</div>)}
            </details>}
            <a className="agenda-payments" href={ROUTES.CITAS + '#pagos'}>Gestionar pagos<AppIcon name="chevronRight" size={16} /></a>
        </section>
    );
}
