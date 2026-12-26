import { useState } from 'react';
import { isValidManagementLead } from '../../utils/bookingManagement';
import './BookingRulesCard.css';

const LEAD_TIME_OPTIONS = [
    { value: 0, label: 'Al instante' },
    { value: 30, label: '30 min antes' },
    { value: 60, label: '1 hora antes' },
    { value: 120, label: '2 horas antes' },
];

const BUFFER_TIME_OPTIONS = [
    { value: 0, label: 'Sin margen (0 min)' },
    { value: 5, label: '5 min' },
    { value: 10, label: '10 min' },
    { value: 15, label: '15 min' },
];

function ManagementPolicyFields({ cancelLeadMinutes, rescheduleLeadMinutes, onUpdateRules }) {
    const [cancel, setCancel] = useState(String(cancelLeadMinutes));
    const [reschedule, setReschedule] = useState(String(rescheduleLeadMinutes));
    const [error, setError] = useState('');

    function submit(event) {
        event.preventDefault();
        const cancelMinutes = Number(cancel);
        const rescheduleMinutes = Number(reschedule);
        if (!cancel.trim() || !reschedule.trim() || !isValidManagementLead(cancelMinutes) || !isValidManagementLead(rescheduleMinutes)) {
            setError('Indica una anticipación entera y no negativa para ambas opciones.');
            return;
        }
        const result = onUpdateRules({ cancelLeadMinutes: cancelMinutes, rescheduleLeadMinutes: rescheduleMinutes });
        setError(result?.ok ? '' : result?.error || 'No se pudo guardar la anticipación de autogestión.');
    }

    return (
        <form id="booking-management-policy" className="rules-group" onSubmit={submit} noValidate>
            <h3 className="rules-group__label">Autogestión de reservas</h3>
            <p className="rules-group__help">Los cambios se aplican a reservas nuevas. Con 0, la acción se permite hasta antes del inicio.</p>
            <div className="emergency-box__note-group">
                <label className="emergency-box__note-label" htmlFor="cancel-lead">Anticipación para cancelar (minutos)</label>
                <input id="cancel-lead" className="emergency-box__note-input" type="number" min="0" step="1" required value={cancel} onChange={(event) => { setCancel(event.target.value); setError(''); }} />
            </div>
            <div className="emergency-box__note-group">
                <label className="emergency-box__note-label" htmlFor="reschedule-lead">Anticipación para reprogramar (minutos)</label>
                <input id="reschedule-lead" className="emergency-box__note-input" type="number" min="0" step="1" required value={reschedule} onChange={(event) => { setReschedule(event.target.value); setError(''); }} />
            </div>
            {error && <p className="day-row__error" role="alert">{error}</p>}
            <button type="submit" className="rules-option-btn" disabled={cancel === String(cancelLeadMinutes) && reschedule === String(rescheduleLeadMinutes)}>
                Guardar anticipación de autogestión
            </button>
        </form>
    );
}

export function BookingRulesCard({ rules, onUpdateRules, onUpdateManagementPolicy, onToggleEmergency }) {
    const { cancelLeadMinutes = 0, rescheduleLeadMinutes = 0 } = rules;
    return (
        <section className="rules-card" aria-labelledby="booking-rules-title">
            <div className="rules-card__header">
                <h2 id="booking-rules-title" className="rules-card__title">
                    Control y reglas de reserva
                </h2>
                <p className="rules-card__subtitle">
                    Pausa la agenda o ajusta la anticipación mínima para reservar.
                </p>
            </div>

            <div
                className={`emergency-box ${rules.isEmergencyPaused ? 'emergency-box--paused' : ''
                    }`}
            >
                <div className="emergency-box__top">
                    <div className="emergency-box__info">
                        <div className="emergency-box__title-row">
                            <h3 className="emergency-box__title">Agenda del día</h3>
                            <span
                                className={`emergency-box__badge ${rules.isEmergencyPaused
                                    ? 'emergency-box__badge--paused'
                                    : 'emergency-box__badge--open'
                                    }`}
                            >
                                {rules.isEmergencyPaused ? 'Pausada' : 'Recibiendo citas'}
                            </span>
                        </div>
                        <p className="emergency-box__desc">
                            {rules.isEmergencyPaused
                                ? 'Las nuevas reservas están detenidas hasta que vuelvas a activar la agenda.'
                                : 'Si debes salir de emergencia o almorzar sin hora fija de regreso, pausa las reservas con un toque.'}
                        </p>
                    </div>

                    <button
                        type="button"
                        className={`emergency-box__btn ${rules.isEmergencyPaused ? 'emergency-box__btn--resume' : ''
                            }`}
                        aria-pressed={rules.isEmergencyPaused}
                        onClick={onToggleEmergency}
                    >
                        {rules.isEmergencyPaused ? 'Reanudar agenda' : 'Pausar ahora'}
                    </button>
                </div>

                {rules.isEmergencyPaused && (
                    <div className="emergency-box__note-group">
                        <label htmlFor="emergency-note" className="emergency-box__note-label">
                            Motivo o aviso rápido (opcional)
                        </label>
                        <input
                            id="emergency-note"
                            type="text"
                            className="emergency-box__note-input"
                            placeholder="Ej. En almuerzo, vuelvo en breve."
                            value={rules.emergencyNote}
                            onChange={(event) =>
                                onUpdateRules({ emergencyNote: event.target.value })
                            }
                        />
                    </div>
                )}
            </div>

            <div className="rules-group">
                <span id="lead-time-group-label" className="rules-group__label">
                    Anticipación mínima para agendar
                </span>
                <p className="rules-group__help">
                    Evita que un cliente reserve un turno con pocos minutos de diferencia sin avisar.
                </p>
                <div
                    className="rules-options"
                    role="group"
                    aria-labelledby="lead-time-group-label"
                >
                    {LEAD_TIME_OPTIONS.map((option) => {
                        const isSelected = rules.minLeadMinutes === option.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={isSelected}
                                className={`rules-option-btn ${isSelected ? 'rules-option-btn--selected' : ''}`}
                                onClick={() => onUpdateRules({ minLeadMinutes: option.value })}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="rules-group">
                <span id="buffer-time-group-label" className="rules-group__label">
                    Tiempo de limpieza / descanso entre citas
                </span>
                <p className="rules-group__help">
                    Bloquea automáticamente un margen (0 a 60 min) al finalizar cada cita nueva.
                </p>
                <div
                    className="rules-options"
                    role="group"
                    aria-labelledby="buffer-time-group-label"
                >
                    {BUFFER_TIME_OPTIONS.map((option) => {
                        const currentBuffer = Number(rules.bufferMinutes ?? 0);
                        const isSelected = currentBuffer === option.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={isSelected}
                                className={`rules-option-btn ${isSelected ? 'rules-option-btn--selected' : ''}`}
                                onClick={() => onUpdateRules({ bufferMinutes: option.value })}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                </div>
            </div>
            <ManagementPolicyFields key={`${cancelLeadMinutes}:${rescheduleLeadMinutes}`}
                cancelLeadMinutes={cancelLeadMinutes} rescheduleLeadMinutes={rescheduleLeadMinutes} onUpdateRules={onUpdateManagementPolicy} />
        </section>
    );
}
