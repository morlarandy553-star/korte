import { useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import { useKorte } from '../context/useKorte';
import { getTodayISO, minutesToTime, timeToMinutes } from '../utils/availability';
import { formatPhoneForDisplay } from '../utils/phone';
import './Calendario.css';

const DAY_KEYS_BY_INDEX = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
];

const STATUS_LABELS = {
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
};

function parseISODate(dateISO) {
    const [year, month, day] = dateISO.split('-').map(Number);
    return new Date(year, month - 1, day);
}

function addDaysISO(baseISO, days) {
    const date = parseISODate(baseISO);
    date.setDate(date.getDate() + days);
    return getTodayISO(date);
}

function getMondayOfWeekISO(baseISO) {
    const date = parseISODate(baseISO);
    const dayOfWeek = date.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    date.setDate(date.getDate() + diffToMonday);
    return getTodayISO(date);
}

function formatDateLong(dateISO) {
    const date = parseISODate(dateISO);
    return new Intl.DateTimeFormat('es-DO', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(date);
}

function formatDayShort(dateISO) {
    const date = parseISODate(dateISO);
    return new Intl.DateTimeFormat('es-DO', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(date);
}

function formatPriceRD(amount) {
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

export function Calendario() {
    const {
        appointments,
        schedule,
        blockedDates,
        rules,
        activeServices,
        services,
        createAppointment,
        changeAppointmentStatus,
    } = useKorte();

    const today = getTodayISO();
    const [viewMode, setViewMode] = useState('day');
    const [selectedDate, setSelectedDate] = useState(today);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [presetTime, setPresetTime] = useState('10:00');
    const [feedback, setFeedback] = useState('');

    const dayKey = DAY_KEYS_BY_INDEX[parseISODate(selectedDate).getDay()];
    const currentDaySchedule = useMemo(
        () => schedule.find((item) => item.key === dayKey),
        [schedule, dayKey]
    );

    const dayBlocks = useMemo(
        () => blockedDates.filter((block) => block.date === selectedDate),
        [blockedDates, selectedDate]
    );

    const dayAppointments = useMemo(() => {
        return appointments
            .filter((appt) => appt.date === selectedDate && appt.status !== 'cancelled')
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
    }, [appointments, selectedDate]);

    const timelineRows = useMemo(() => {
        if (!currentDaySchedule || !currentDaySchedule.isOpen) return [];
        const fullBlock = dayBlocks.find((block) => block.allDay);
        if (fullBlock) return [];

        const openMin = timeToMinutes(currentDaySchedule.openTime);
        const closeMin = timeToMinutes(currentDaySchedule.closeTime);
        const breakStart = currentDaySchedule.hasBreak
            ? timeToMinutes(currentDaySchedule.breakStart)
            : -1;
        const breakEnd = currentDaySchedule.hasBreak
            ? timeToMinutes(currentDaySchedule.breakEnd)
            : -1;

        const rows = [];
        for (let cursor = openMin; cursor < closeMin; cursor += 30) {
            const slotStart = cursor;
            const slotEnd = cursor + 30;
            const timeLabel = minutesToTime(slotStart);

            const matchingAppt = dayAppointments.find((appt) => {
                const apptStart = timeToMinutes(appt.startTime);
                const apptEnd = apptStart + Number(appt.durationMinutes || 30);
                return slotStart < apptEnd && slotEnd > apptStart;
            });

            if (matchingAppt) {
                const isFirstBlock =
                    timeToMinutes(matchingAppt.startTime) >= slotStart &&
                    timeToMinutes(matchingAppt.startTime) < slotEnd;
                rows.push({
                    time: timeLabel,
                    type: 'appointment',
                    appointment: matchingAppt,
                    isFirstBlock,
                });
                continue;
            }

            const isBreak =
                currentDaySchedule.hasBreak &&
                slotStart < breakEnd &&
                slotEnd > breakStart;

            if (isBreak) {
                rows.push({
                    time: timeLabel,
                    type: 'break',
                    label: 'Descanso / Almuerzo',
                });
                continue;
            }

            const partialBlock = dayBlocks.find((block) => {
                if (block.allDay) return true;
                const bStart = timeToMinutes(block.startTime);
                const bEnd = timeToMinutes(block.endTime);
                return slotStart < bEnd && slotEnd > bStart;
            });

            if (partialBlock) {
                rows.push({
                    time: timeLabel,
                    type: 'blocked',
                    label: partialBlock.reason || 'Horario bloqueado',
                });
                continue;
            }

            rows.push({
                time: timeLabel,
                type: 'free',
            });
        }

        return rows;
    }, [currentDaySchedule, dayBlocks, dayAppointments]);

    const weekDays = useMemo(() => {
        const mondayISO = getMondayOfWeekISO(selectedDate);
        return Array.from({ length: 7 }, (_, index) => {
            const dateISO = addDaysISO(mondayISO, index);
            const key = DAY_KEYS_BY_INDEX[parseISODate(dateISO).getDay()];
            const daySched = schedule.find((item) => item.key === key);
            const dayAppts = appointments
                .filter((appt) => appt.date === dateISO && appt.status !== 'cancelled')
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
            const fullBlock = blockedDates.find(
                (block) => block.date === dateISO && block.allDay
            );

            return {
                dateISO,
                label: daySched?.label || '',
                isOpen: Boolean(daySched?.isOpen) && !fullBlock,
                fullBlockReason: fullBlock?.reason || '',
                appointments: dayAppts,
            };
        });
    }, [selectedDate, schedule, appointments, blockedDates]);

    function handleStepPeriod(direction) {
        const offset = viewMode === 'week' ? 7 * direction : direction;
        setSelectedDate((prev) => addDaysISO(prev, offset));
    }

    function handleOpenQuickBook(timeStr) {
        setPresetTime(timeStr);
        setIsModalOpen(true);
    }

    function handleSaveNewAppointment(payload) {
        createAppointment({ ...payload, source: 'calendar' });
        setIsModalOpen(false);
        setFeedback(`Cita confirmada para ${payload.clientName} (${payload.startTime}).`);
        window.setTimeout(() => setFeedback(''), 3400);
    }

    const fullDayBlock = dayBlocks.find((block) => block.allDay);
    const modalServices = activeServices.length > 0 ? activeServices : services;

    return (
        <div className="calendario-page">
            <PageHeader
                title="Calendario"
                description="Visualiza tu agenda por día y semana, detecta huecos libres y agenda turnos al instante."
                actions={
                    <div className="calendario-view-switch" role="group" aria-label="Modo de vista">
                        <button
                            type="button"
                            aria-pressed={viewMode === 'day'}
                            className={`calendario-switch-btn ${viewMode === 'day' ? 'calendario-switch-btn--active' : ''
                                }`}
                            onClick={() => setViewMode('day')}
                        >
                            Vista diaria
                        </button>
                        <button
                            type="button"
                            aria-pressed={viewMode === 'week'}
                            className={`calendario-switch-btn ${viewMode === 'week' ? 'calendario-switch-btn--active' : ''
                                }`}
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
                        onClick={() => handleStepPeriod(-1)}
                    >
                        ← Anterior
                    </button>
                    <button
                        type="button"
                        className="calendario-nav__btn"
                        onClick={() => setSelectedDate(today)}
                    >
                        Hoy
                    </button>
                    <button
                        type="button"
                        className="calendario-nav__btn"
                        onClick={() => handleStepPeriod(1)}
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
                            if (event.target.value) setSelectedDate(event.target.value);
                        }}
                    />
                </div>
            </div>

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
                <section className="calendario-day-card" aria-label="Agenda del día">
                    <div className="calendario-day-card__header">
                        <span className="calendario-day-card__summary">
                            Turnos activos hoy: <strong>{dayAppointments.length}</strong>
                        </span>
                        {currentDaySchedule?.isOpen && !fullDayBlock && (
                            <span className="calendario-day-card__hours">
                                Jornada: {currentDaySchedule.openTime} – {currentDaySchedule.closeTime}
                            </span>
                        )}
                    </div>

                    {!currentDaySchedule?.isOpen ? (
                        <div className="calendario-closed">
                            <strong>Día cerrado</strong>
                            <p>Tu jornada semanal marca este día como no laboral.</p>
                        </div>
                    ) : fullDayBlock ? (
                        <div className="calendario-closed">
                            <strong>Día bloqueado</strong>
                            <p>{fullDayBlock.reason || 'Bloqueo completo registrado en Horarios.'}</p>
                        </div>
                    ) : (
                        <div className="calendario-timeline">
                            {timelineRows.map((row) => {
                                if (row.type === 'appointment') {
                                    const appt = row.appointment;
                                    return (
                                        <div
                                            key={row.time}
                                            className={`calendario-slot-row calendario-slot-row--${appt.status}`}
                                        >
                                            <span className="calendario-slot-row__time">{row.time}</span>
                                            <div className="calendario-slot-row__content">
                                                <div className="calendario-appt-info">
                                                    <strong>{appt.clientName}</strong>
                                                    <span>
                                                        {appt.serviceName} · {appt.startTime} ({appt.durationMinutes} min) ·{' '}
                                                        {formatPriceRD(appt.price)}
                                                    </span>
                                                    <span className="calendario-appt-phone">
                                                        {formatPhoneForDisplay(appt.clientPhone)}
                                                    </span>
                                                </div>

                                                <div className="calendario-appt-actions">
                                                    <span className="calendario-status-pill">
                                                        {STATUS_LABELS[appt.status] || 'Confirmada'}
                                                    </span>
                                                    {row.isFirstBlock && appt.status === 'confirmed' && (
                                                        <button
                                                            type="button"
                                                            className="calendario-mini-btn"
                                                            onClick={() =>
                                                                changeAppointmentStatus(appt.id, 'completed')
                                                            }
                                                        >
                                                            Completar
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                }

                                if (row.type === 'break' || row.type === 'blocked') {
                                    return (
                                        <div
                                            key={row.time}
                                            className="calendario-slot-row calendario-slot-row--muted"
                                        >
                                            <span className="calendario-slot-row__time">{row.time}</span>
                                            <span className="calendario-slot-row__muted-label">
                                                {row.label}
                                            </span>
                                        </div>
                                    );
                                }

                                return (
                                    <div
                                        key={row.time}
                                        className="calendario-slot-row calendario-slot-row--free"
                                    >
                                        <span className="calendario-slot-row__time">{row.time}</span>
                                        <span className="calendario-slot-row__free-label">Disponible</span>
                                        {selectedDate >= today && (
                                            <button
                                                type="button"
                                                className="calendario-mini-btn"
                                                onClick={() => handleOpenQuickBook(row.time)}
                                            >
                                                + Agendar
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            ) : (
                <section className="calendario-week-grid" aria-label="Vista semanal">
                    {weekDays.map((day) => {
                        const isSelected = day.dateISO === selectedDate;
                        const isToday = day.dateISO === today;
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
                                        setSelectedDate(day.dateISO);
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

                                {!day.isOpen ? (
                                    <p className="calendario-week-col__closed">
                                        {day.fullBlockReason || 'Cerrado'}
                                    </p>
                                ) : day.appointments.length === 0 ? (
                                    <p className="calendario-week-col__empty">Sin turnos</p>
                                ) : (
                                    <ul className="calendario-week-col__list">
                                        {day.appointments.map((appt) => (
                                            <li
                                                key={appt.id}
                                                className={`calendario-week-item calendario-week-item--${appt.status}`}
                                            >
                                                <strong>{appt.startTime}</strong>
                                                <span>{appt.clientName}</span>
                                                <small>{appt.serviceName}</small>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </article>
                        );
                    })}
                </section>
            )}

            {isModalOpen && (
                <AppointmentFormModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    onSave={handleSaveNewAppointment}
                    initialData={{
                        clientName: '',
                        clientPhone: '',
                        serviceId: modalServices[0]?.id || '',
                        date: selectedDate,
                        startTime: presetTime,
                        notes: '',
                    }}
                    services={modalServices}
                    existingAppointments={appointments}
                />
            )}
        </div>
    );
}
