import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { WeeklyScheduleCard } from '../components/schedule/WeeklyScheduleCard';
import { BookingRulesCard } from '../components/schedule/BookingRulesCard';
import { BlockedDatesCard } from '../components/schedule/BlockedDatesCard';
import { useKorte } from '../context/useKorte';
import './Horarios.css';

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
    const {
        schedule,
        rules,
        blockedDates,
        updateScheduleDay,
        copyScheduleDayToActive,
        updateBookingRules,
        toggleEmergencyPause,
        addBlockedDate,
        removeBlockedDate,
    } = useKorte();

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

    function handleCopyDayToActive(sourceDayKey) {
        const sourceDay = schedule.find((day) => day.key === sourceDayKey);
        if (!sourceDay || !sourceDay.isOpen) return;

        copyScheduleDayToActive(sourceDayKey);
        setFeedback(
            `Horario de ${sourceDay.label.toLowerCase()} aplicado a todos los días activos.`
        );
    }

    function handleToggleEmergency() {
        const nextPaused = !rules.isEmergencyPaused;
        toggleEmergencyPause();
        setFeedback(
            nextPaused
                ? 'Agenda pausada: no se recibirán nuevas reservas.'
                : 'Agenda reanudada: ya puedes recibir citas.'
        );
    }

    function handleAddBlock(newBlock) {
        addBlockedDate(newBlock);
        setFeedback('Bloqueo agregado a tu disponibilidad.');
    }

    function handleRemoveBlock(blockId) {
        removeBlockedDate(blockId);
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
                    onUpdateDay={updateScheduleDay}
                    onCopyDayToActive={handleCopyDayToActive}
                />

                <div className="horarios-sidebar">
                    <BookingRulesCard
                        rules={rules}
                        onUpdateRules={updateBookingRules}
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
                Cualquier ajuste en tu jornada, descansos, bloqueos o pausa de emergencia actualiza al
                instante las horas disponibles para tus clientes.
            </p>
        </div>
    );
}
