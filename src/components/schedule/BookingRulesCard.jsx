import './BookingRulesCard.css';

const BUFFER_OPTIONS = [
    { value: 0, label: 'Sin margen (0 min)' },
    { value: 5, label: '5 min' },
    { value: 10, label: '10 min' },
    { value: 15, label: '15 min' },
];

const LEAD_TIME_OPTIONS = [
    { value: 0, label: 'Al instante' },
    { value: 30, label: '30 min antes' },
    { value: 60, label: '1 hora antes' },
    { value: 120, label: '2 horas antes' },
];

export function BookingRulesCard({ rules, onUpdateRules, onToggleEmergency }) {
    return (
        <section className="rules-card" aria-labelledby="booking-rules-title">
            <div className="rules-card__header">
                <h2 id="booking-rules-title" className="rules-card__title">
                    Control y reglas de reserva
                </h2>
                <p className="rules-card__subtitle">
                    Ajusta el estado inmediato de tu silla y los tiempos automáticos entre turnos.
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
                <span id="buffer-group-label" className="rules-group__label">
                    Margen entre citas (buffer)
                </span>
                <p className="rules-group__help">
                    Tiempo automático que se bloquea después de cada corte para limpiar la estación.
                </p>
                <div className="rules-options" role="group" aria-labelledby="buffer-group-label">
                    {BUFFER_OPTIONS.map((option) => {
                        const isSelected = rules.bufferMinutes === option.value;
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
        </section>
    );
}
