import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import { AppointmentActions } from '../components/appointments/AppointmentActions';
import { AppointmentPaymentStatus } from '../components/appointments/PaymentManagement';
import { ROUTES } from '../constants/routes';
import { DayHeader, AgendaDiaria } from './AgendaDiaria.jsx';
import { useKorte } from '../context/useKorte';
import { useBusinessNow } from '../hooks/useBusinessClock';
import {
    BOOKING_SLOT_STEP_MINUTES,
    firstBookingStartMinute,
    getBlocksCoveringDate,
    getDayKeyFromISO,
    getSlotEvaluations,
    isBlockingAppointment,
    isValidTime24,
    minutesToTime,
    timeToMinutes,
} from '../utils/availability';
import { addCivilDays, formatCivilDate, getCivilWeekday, getTodayISO } from '../utils/businessTime';
import { formatTime12 } from '../utils/formatTime';
import './Calendario.css';
import { getHistoricalInterval, historicalText, historyTotalsUnavailable } from '../utils/appointmentHistory';
import { formatGroupBadge } from '../utils/groupBooking';

function getMondayOfWeekISO(baseISO) {
    const weekday = getCivilWeekday(baseISO);
    return addCivilDays(baseISO, weekday === 0 ? -6 : 1 - weekday);
}

function formatDateLong(dateISO) {
    return formatCivilDate(dateISO, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}

function formatDayShort(dateISO) {
    return formatCivilDate(dateISO, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

function getCalendarDay(dateISO, { schedule, blockedDates, appointmentsByDate, rules, integrity, activeServices, appointmentHistory, now }) {
    const daySchedule = integrity.scheduleValid
        ? schedule.find((day) => day.key === getDayKeyFromISO(dateISO))
        : null;
    const rawDayAppointments = appointmentsByDate.get(dateISO) ?? [];
    const dayAppointments = rawDayAppointments
        .filter((appt) => appt.status !== 'cancelled' && appt.status !== 'no_show' && isValidTime24(appt.startTime))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const blocks = getBlocksCoveringDate(blockedDates, dateISO);
    const unverifiable = integrity.status !== 'healthy' || !!appointmentHistory.availabilityError(dateISO);
    const partialHistory = historyTotalsUnavailable(appointmentHistory, integrity, (date) => date === dateISO);
    const fullBlock = blocks.find((block) => block.mode === 'full-day');
    const evaluationsByDuration = new Map();
    if (!unverifiable && daySchedule?.isOpen && !fullBlock) {
        for (const service of activeServices) {
            const duration = Number(service.durationMinutes);
            if (evaluationsByDuration.has(duration)) continue;
            const { evaluations } = getSlotEvaluations({
                dateISO, durationMinutes: duration, schedule, rules, blockedDates, appointmentHistory, now,
            });
            evaluationsByDuration.set(duration, new Map(evaluations.map((slot) => [slot.time, slot])));
        }
    }

    const open = daySchedule?.isOpen ? timeToMinutes(daySchedule.openTime) : null;
    const close = daySchedule?.isOpen ? timeToMinutes(daySchedule.closeTime) : null;
    const firstStart = open === null ? null : firstBookingStartMinute(open);
    const step = BOOKING_SLOT_STEP_MINUTES;
    const rows = [];
    for (let start = firstStart; start !== null && close !== null && start < close; start += step) {
        const time = minutesToTime(start);
        const evaluations = activeServices.map((service) => ({
            service,
            result: evaluationsByDuration.get(Number(service.durationMinutes))?.get(time),
        }));
        const compatibleServices = evaluations.filter(({ result }) => result?.valid).map(({ service }) => service);
        const containsStart = ({ startTime, endTime }) =>
            timeToMinutes(startTime) <= start && start < timeToMinutes(endTime);
        const currentBreak = daySchedule.breaks.find(containsStart);
        const currentBlock = fullBlock || blocks.find(containsStart);
        const occupied = dayAppointments.some((appt) => isBlockingAppointment(appt) &&
            timeToMinutes(appt.startTime) <= start && getHistoricalInterval(appt)?.endMin > start);
        const display = getSlotDisplay({
            compatibleCount: compatibleServices.length,
            serviceCount: activeServices.length,
            occupied,
            currentBlock,
            currentBreak,
            evaluations,
            paused: rules.isEmergencyPaused,
            unverifiable,
        });
        rows.push({ time, ...display, compatibleServices });
    }

    return { dateISO, daySchedule, fullBlock, blocks, dayAppointments, rows, unverifiable, partialHistory };
}

function getSlotDisplay({ compatibleCount, serviceCount, occupied, currentBlock, currentBreak, evaluations, paused, unverifiable }) {
    if (compatibleCount) {
        return {
            type: 'free',
            label: compatibleCount === serviceCount
                ? 'Disponible'
                : `Disponible para ${compatibleCount} de ${serviceCount} servicios`,
        };
    }
    if (occupied) return { type: 'occupied' };
    if (currentBlock) return { type: 'blocked', label: currentBlock.reason ? `Bloqueado · ${currentBlock.reason}` : 'Bloqueado' };
    if (currentBreak) return { type: 'break', label: currentBreak.label ? `Descanso · ${currentBreak.label}` : 'Descanso' };
    if (unverifiable) return { type: 'unavailable', label: 'Disponibilidad sin verificar' };
    if (!serviceCount) return { type: 'unavailable', label: 'No disponible', reason: 'Sin servicios activos' };
    if (paused) return { type: 'unavailable', label: 'No disponible', reason: 'Agenda pausada' };

    const shortest = evaluations.reduce((best, entry) => {
        if (!entry.result) return best;
        if (!best || Number(entry.service.durationMinutes) < Number(best.service.durationMinutes)) return entry;
        return best;
    }, null);
    const result = shortest?.result;
    if (result?.restriction === 'buffer') return { type: 'buffer', label: 'Margen entre citas' };
    if (result?.restriction === 'break') return { type: 'break', label: 'Descanso', reason: result.reason };
    if (result?.restriction === 'blocked') return { type: 'blocked', label: 'Bloqueado', reason: result.reason };
    return {
        type: 'unavailable',
        label: 'No disponible',
        reason: result?.restriction === 'appointment' ? 'Se solapa con una cita registrada' : result?.reason,
    };
}

function formatAppointmentTimeRange(appointment, interval) {
    return Number.isInteger(interval?.endMin)
        ? `${appointment.startTime} – ${minutesToTime(interval.endMin)}`
        : appointment.startTime;
}

export function Calendario() {
    const {
        appointments,
        clients,
        schedule,
        blockedDates,
        rules,
        activeServices,
        getSlotsForDate,
        createAppointment,
        updateAppointment,
        integrity,
        appointmentHistory,
    } = useKorte();

    const now = useBusinessNow();
    const today = getTodayISO(now);
    const [viewMode, setViewMode] = useState('day');
    const [dailyView, setDailyView] = useState('appointments');
    const [chosenDate, setChosenDate] = useState(null);
    const selectedDate = chosenDate ?? today;
    const [booking, setBooking] = useState(null);
    const [feedback, setFeedback] = useState('');
    const closeBooking = useCallback(() => setBooking(null), []);

    const days = useMemo(() => {
        const appointmentsByDate = new Map();
        for (const appt of appointments) {
            if (!appt || typeof appt.date !== 'string') continue;
            const list = appointmentsByDate.get(appt.date);
            if (list) list.push(appt);
            else appointmentsByDate.set(appt.date, [appt]);
        }
        const inputs = { schedule, blockedDates, appointmentsByDate, rules, integrity, activeServices, appointmentHistory, now };
        if (viewMode === 'day') return [getCalendarDay(selectedDate, inputs)];
        const monday = getMondayOfWeekISO(selectedDate);
        return Array.from({ length: 7 }, (_, index) => getCalendarDay(addCivilDays(monday, index), inputs));
    }, [viewMode, selectedDate, schedule, blockedDates, appointments, rules, integrity, activeServices, appointmentHistory, now]);

    const day = days.find((item) => item.dateISO === selectedDate);
    const blockSlots = booking?.times
        ? day.rows.filter((row) => booking.date === day.dateISO && booking.times.includes(row.time) && row.compatibleServices.length)
        : undefined;

    function openBooking(event, slots) {
        event.currentTarget.focus();
        setFeedback('');
        setBooking({ date: selectedDate, time: slots?.[0].time, times: slots?.map((slot) => slot.time) });
    }

    function handleSaveAppointment(payload) {
        const applyResult = (result) => {
            if (result?.ok) {
                const time = viewMode === 'day' ? formatTime12(payload.startTime) : payload.startTime;
                closeBooking();
                setFeedback(booking.appointment
                    ? `Cita de ${payload.clientName} reprogramada para las ${time}.`
                    : `Cita confirmada para ${payload.clientName} (${time}).`);
            }
            return result;
        };
        const pending = booking.appointment
            ? updateAppointment(booking.appointment.id, payload)
            : createAppointment({ ...payload, source: 'calendar' });
        if (pending && typeof pending.then === 'function') {
            return pending.then(applyResult);
        }
        return applyResult(pending);
    }

    function handleReschedule(appointment) {
        setFeedback('');
        setBooking({ appointment });
    }

    function handleStatusSaved(appointment, status) {
        const label = status === 'completed'
            ? 'completada'
            : status === 'no_show'
                ? 'registrada como inasistencia (No-show)'
                : 'cancelada';
        setFeedback(`Cita de ${appointment.clientName} ${label}.`);
    }

    const appointmentActions = { now, today, onReschedule: handleReschedule, onStatusSaved: handleStatusSaved };

    useEffect(() => {
        if (!feedback) return undefined;
        const timer = window.setTimeout(() => setFeedback(''), 3400);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    return (
        <div className={viewMode === 'day' ? 'calendario-page agenda-daily' : 'calendario-page'}>
            {viewMode === 'day' ? (
                <DayHeader date={selectedDate} today={today} monday={getMondayOfWeekISO(selectedDate)}
                    appointments={appointments} onDate={setChosenDate} onCreate={openBooking} />
            ) : (<>
                <PageHeader
                    title="Agenda"
                    actions={<a className="ui-button ui-button--quiet" href={`${ROUTES.CITAS}#pagos`}>Gestionar pagos</a>}
                    toolbar={
                        <div className="page-header__options" role="group" aria-label="Modo de vista">
                            <button
                                type="button"
                                aria-pressed={viewMode === 'day'}
                                className="ui-button"
                                onClick={() => setViewMode('day')}
                            >
                                Vista diaria
                            </button>
                            <button
                                type="button"
                                aria-pressed={viewMode === 'week'}
                                className="ui-button"
                                onClick={() => setViewMode('week')}
                            >
                                Vista semanal
                            </button>
                        </div>
                    }
                />

                <div className="calendario-nav">
                    <div className="calendario-nav__controls">
                        <button
                            type="button"
                            className="calendario-nav__btn"
                            onClick={() => setChosenDate(addCivilDays(selectedDate, -7))}
                        >
                            ← Anterior
                        </button>
                        <button
                            type="button"
                            className="calendario-nav__btn"
                            onClick={() => setChosenDate(null)}
                        >
                            Hoy
                        </button>
                        <button
                            type="button"
                            className="calendario-nav__btn"
                            onClick={() => setChosenDate(addCivilDays(selectedDate, 7))}
                        >
                            Siguiente →
                        </button>
                    </div>

                    <div className="calendario-nav__current">
                        <strong className="calendario-nav__date-label">
                            {formatDateLong(selectedDate)}
                        </strong>
                        <input
                            type="date"
                            aria-label="Seleccionar fecha en calendario"
                            className="calendario-nav__date-input"
                            value={selectedDate}
                            onChange={(event) => {
                                if (event.target.value) setChosenDate(event.target.value);
                            }}
                        />
                    </div>
                </div>

            </>)}
            {integrity.status !== 'healthy' && (
                <div className="calendario-alert" role="alert">
                    No se pueden reservar horas. {integrity.reason}
                </div>
            )}
            {integrity.status === 'healthy' && days.some((day) => day.partialHistory) && (
                <div className="calendario-alert" role="alert">
                    Hay datos del historial por revisar. Los horarios sin verificar quedan bloqueados. Consulta Reservas para ver los registros afectados.
                </div>
            )}
            {rules.isEmergencyPaused && (
                <div className="calendario-alert" role="status">
                    Agenda pausada temporalmente desde Horarios.
                </div>
            )}

            {feedback && (
                <div className="calendario-feedback" role="status">
                    {feedback}
                </div>
            )}

            {viewMode === 'day' ? (
                <AgendaDiaria day={day} today={today} actions={appointmentActions}
                    view={dailyView} onView={setDailyView}
                    onBook={openBooking} onWeek={() => setViewMode('week')} />
            ) : (
                <section className="calendario-week-grid" aria-label="Vista semanal">
                    {days.map((day) => {
                        const isSelected = day.dateISO === selectedDate;
                        const isToday = day.dateISO === today;
                        const availableCount = day.rows.filter((row) => row.compatibleServices.length > 0).length;
                        return (
                            <article
                                key={day.dateISO}
                                className={`calendario-week-col ${isSelected ? 'calendario-week-col--selected' : ''
                                    }`}
                            >
                                <button
                                    type="button"
                                    className="calendario-week-col__head"
                                    onClick={() => {
                                        setChosenDate(isToday ? null : day.dateISO);
                                        setViewMode('day');
                                    }}
                                >
                                    <span className="calendario-week-col__title">
                                        {formatDayShort(day.dateISO)}
                                    </span>
                                    {isToday && (
                                        <span className="calendario-week-col__today">Hoy</span>
                                    )}
                                </button>

                                <p className="calendario-week-col__empty">
                                    {day.unverifiable ? 'Disponibilidad sin verificar'
                                        : day.fullBlock ? day.fullBlock.reason || 'Día bloqueado'
                                        : !day.daySchedule?.isOpen ? 'Cerrado'
                                        : availableCount ? `${availableCount} ${availableCount === 1 ? 'hora disponible' : 'horas disponibles'}`
                                        : 'Sin horas reservables'}
                                </p>
                                {day.dayAppointments.length > 0 && (
                                    <ul className="calendario-week-col__list">
                                        {day.dayAppointments.map((appt) => (
                                            <li key={appointmentHistory.entries.get(appt).key}
                                                className={`calendario-week-item${appt.status === 'confirmed' ? ' calendario-week-item--confirmed' : ''}`}>
                                                <strong>{formatAppointmentTimeRange(appt, getHistoricalInterval(appt))}{formatGroupBadge(appt) ? ` · ${formatGroupBadge(appt)}` : ''}</strong>
                                                <span>{historicalText(appt.clientName, 'Cliente no disponible')}</span>
                                                <small>{historicalText(appt.serviceName, 'Servicio no disponible')} · {getHistoricalInterval(appt) ? `${appt.durationMinutes} min` : 'Duración no disponible'}</small>
                                                {appt.status === 'held' && <small>Retenida por pago</small>}
                                                <AppointmentPaymentStatus appointment={appt} />
                                                <AppointmentActions compact appointment={appt} historyEntry={appointmentHistory.entries.get(appt)}
                                                    {...appointmentActions} />
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </article>
                        );
                    })}
                </section>
            )}

            {booking && (
                <AppointmentFormModal
                    isOpen
                    onClose={closeBooking}
                    onSave={handleSaveAppointment}
                    mode={booking.appointment ? 'reschedule' : 'create'}
                    lockSlot={Boolean(booking.times)}
                    blockSlots={blockSlots}
                    formatSlot={viewMode === 'day' ? formatTime12 : undefined}
                    initialData={booking.appointment ?? { date: booking.date, startTime: booking.time }}
                    services={activeServices}
                    activeServices={activeServices}
                    getSlotsForDate={getSlotsForDate}
                    clients={clients}
                />
            )}
        </div>
    );
}
