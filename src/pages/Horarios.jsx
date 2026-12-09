import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { WeeklyScheduleCard } from '../components/schedule/WeeklyScheduleCard';
import { BookingRulesCard } from '../components/schedule/BookingRulesCard';
import { BlockedDatesCard } from '../components/schedule/BlockedDatesCard';
import './Horarios.css';

const INITIAL_SCHEDULE = [
    {
        key: 'monday',
        label: 'Lunes',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'tuesday',
        label: 'Martes',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'wednesday',
        label: 'Miércoles',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'thursday',
        label: 'Jueves',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'friday',
        label: 'Viernes',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'saturday',
        label: 'Sábado',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: false,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'sunday',
        label: 'Domingo',
        isOpen: false,
        openTime: '10:00',
        closeTime: '16:00',
        hasBreak: false,
        breakStart: '13:00',
        breakEnd: '14:00',
    },
];

const INITIAL_RULES = {
    isEmergencyPaused: false,
    emergencyNote: '',
    bufferMinutes: 5,
    minLeadMinutes: 30,
};

function hasDayError(day) {
    if (!day.isOpen) return false;
    if (day.closeTime <= day.openTime) return true;
    if (day.hasBreak) {
        if (day.breakEnd <= day.breakStart) return true;
        if (day.breakStart <= day.openTime || day.breakEnd >= day.closeTime) return true;
    }
    return false;
}

export function Horarios() {
    const [schedule, setSchedule] = useState(INITIAL_SCHEDULE);
    const [rules, setRules] = useState(INITIAL_RULES);
    const [blockedDates, setBlockedDates] = useState([]);
    const [feedback, setFeedback] = useState('');

    useEffect(() => {
        if (!feedback) return undefined;
        const timer = window.setTimeout(() => setFeedback(''), 3200);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    const openDaysCount = useMemo(
        () => schedule.filter((day) => day.isOpen).length,
        [schedule]
    );

    const invalidDaysCount = useMemo(
        () => schedule.filter((day) => hasDayError(day)).length,
        [schedule]
    );

    function handleUpdateDay(dayKey, patch) {
        setSchedule((prev) =>
            prev.map((day) => (day.key === dayKey ? { ...day, ...patch } : day))
        );
    }

    function handleCopyDayToActive(sourceDayKey) {
        const sourceDay = schedule.find((day) => day.key === sourceDayKey);
        if (!sourceDay || !sourceDay.isOpen) return;

        setSchedule((prev) =>
            prev.map((day) =>
                day.key !== sourceDayKey && day.isOpen
                    ? {
                        ...day,
                        openTime: sourceDay.openTime,
                        closeTime: sourceDay.closeTime,
                        hasBreak: sourceDay.hasBreak,
                        breakStart: sourceDay.breakStart,
                        breakEnd: sourceDay.breakEnd,
                    }
                    : day
            )
        );
        setFeedback(
            `Horario de ${sourceDay.label.toLowerCase()} aplicado a todos los días activos.`
        );
    }

    function handleUpdateRules(patch) {
        setRules((prev) => ({ ...prev, ...patch }));
    }

    function handleToggleEmergency() {
        setRules((prev) => {
            const nextPaused = !prev.isEmergencyPaused;
            setFeedback(
                nextPaused
                    ? 'Agenda pausada: no se recibirán nuevas reservas.'
                    : 'Agenda reanudada: ya puedes recibir citas.'
            );
            return { ...prev, isEmergencyPaused: nextPaused };
        });
    }

    function handleAddBlock(newBlock) {
        setBlockedDates((prev) => [
            { id: crypto.randomUUID(), ...newBlock },
            ...prev,
        ]);
        setFeedback('Bloqueo agregado a tu disponibilidad.');
    }

    function handleRemoveBlock(blockId) {
        setBlockedDates((prev) => prev.filter((item) => item.id !== blockId));
        setFeedback('Bloqueo eliminado.');
    }

    return (
        <div className="horarios-page">
            <PageHeader
                title="Horarios"
                description="Configura tu jornada laboral, tiempos entre citas, pausas de emergencia y días libres."
            />

            <div
                className={`horarios-status-bar ${rules.isEmergencyPaused ? 'horarios-status-bar--paused' : ''
                    }`}
            >
                <span className="horarios-status-bar__summary">
                    {rules.isEmergencyPaused ? (
                        <>
                            <strong>Agenda pausada temporalmente</strong> · No se reciben citas nuevas
                        </>
                    ) : invalidDaysCount > 0 ? (
                        <>
                            <strong>
                                Revisa {invalidDaysCount}{' '}
                                {invalidDaysCount === 1 ? 'día' : 'días'} con horario inválido
                            </strong>{' '}
                            en la jornada semanal
                        </>
                    ) : (
                        <>
                            Días laborales activos: <strong>{openDaysCount} de 7</strong> · Margen entre
                            citas: <strong>{rules.bufferMinutes} min</strong> · Bloqueos:{' '}
                            <strong>{blockedDates.length}</strong>
                        </>
                    )}
                </span>

                {feedback && (
                    <span className="horarios-status-bar__feedback" role="status">
                        {feedback}
                    </span>
                )}
            </div>

            <div className="horarios-grid">
                <WeeklyScheduleCard
                    schedule={schedule}
                    onUpdateDay={handleUpdateDay}
                    onCopyDayToActive={handleCopyDayToActive}
                />

                <div className="horarios-sidebar">
                    <BookingRulesCard
                        rules={rules}
                        onUpdateRules={handleUpdateRules}
                        onToggleEmergency={handleToggleEmergency}
                    />

                    <BlockedDatesCard
                        blockedDates={blockedDates}
                        onAddBlock={handleAddBlock}
                        onRemoveBlock={handleRemoveBlock}
                    />
                </div>
            </div>

            <p className="horarios-note">
                Nota técnica: La disponibilidad se gestiona actualmente en memoria de sesión para
                validar la interfaz antes de conectar la base de datos en Supabase.
            </p>
        </div>
    );
}
