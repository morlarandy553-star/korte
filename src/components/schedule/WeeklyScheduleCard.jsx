import './WeeklyScheduleCard.css';

function getDayValidationError(day) {
    if (!day.isOpen) return '';
    if (day.closeTime <= day.openTime) {
        return 'La hora de cierre debe ser posterior a la hora de apertura.';
    }
    if (day.hasBreak) {
        if (day.breakEnd <= day.breakStart) {
            return 'El fin del descanso debe ser posterior al inicio.';
        }
        if (day.breakStart <= day.openTime || day.breakEnd >= day.closeTime) {
            return 'El descanso debe estar dentro de la jornada laboral.';
        }
    }
    return '';
}

export function WeeklyScheduleCard({ schedule, onUpdateDay, onCopyDayToActive }) {
    const openDaysCount = schedule.filter((item) => item.isOpen).length;

    return (
        <section className="weekly-card" aria-labelledby="weekly-schedule-title">
            <div className="weekly-card__header">
                <div>
                    <h2 id="weekly-schedule-title" className="weekly-card__title">
                        Jornada semanal
                    </h2>
                    <p className="weekly-card__subtitle">
                        Define tus días laborales, horario de atención y bloques de descanso.
                    </p>
                </div>
            </div>

            <div className="weekly-list">
                {schedule.map((day) => {
                    const error = getDayValidationError(day);
                    const errorId = `${day.key}-schedule-error`;

                    return (
                        <div
                            key={day.key}
                            className={`day-row ${!day.isOpen ? 'day-row--closed' : ''} ${error ? 'day-row--invalid' : ''}`}
                        >
                            <div className="day-row__top">
                                <label className="day-row__toggle">
                                    <input
                                        type="checkbox"
                                        checked={day.isOpen}
                                        onChange={(event) =>
                                            onUpdateDay(day.key, { isOpen: event.target.checked })
                                        }
                                    />
                                    <span className="day-row__day-name">{day.label}</span>
                                </label>

                                {!day.isOpen ? (
                                    <span className="day-row__closed-badge">Cerrado</span>
                                ) : (
                                    <div className="day-row__controls">
                                        <div className="day-row__time-group">
                                            <label htmlFor={`${day.key}-open`} className="day-row__label">
                                                Abre
                                            </label>
                                            <input
                                                id={`${day.key}-open`}
                                                type="time"
                                                className="day-row__time-input"
                                                value={day.openTime}
                                                aria-invalid={Boolean(error)}
                                                aria-describedby={error ? errorId : undefined}
                                                onChange={(event) =>
                                                    onUpdateDay(day.key, { openTime: event.target.value })
                                                }
                                            />
                                        </div>

                                        <div className="day-row__time-group">
                                            <label htmlFor={`${day.key}-close`} className="day-row__label">
                                                Cierra
                                            </label>
                                            <input
                                                id={`${day.key}-close`}
                                                type="time"
                                                className="day-row__time-input"
                                                value={day.closeTime}
                                                aria-invalid={Boolean(error)}
                                                aria-describedby={error ? errorId : undefined}
                                                onChange={(event) =>
                                                    onUpdateDay(day.key, { closeTime: event.target.value })
                                                }
                                            />
                                        </div>

                                        <button
                                            type="button"
                                            className={`day-row__break-toggle ${day.hasBreak ? 'day-row__break-toggle--active' : ''}`}
                                            aria-pressed={day.hasBreak}
                                            aria-label={
                                                day.hasBreak
                                                    ? `Quitar descanso del ${day.label.toLowerCase()}`
                                                    : `Agregar descanso el ${day.label.toLowerCase()}`
                                            }
                                            onClick={() =>
                                                onUpdateDay(day.key, { hasBreak: !day.hasBreak })
                                            }
                                        >
                                            {day.hasBreak ? 'Descanso activo' : '+ Descanso'}
                                        </button>

                                        {openDaysCount > 1 && !error && (
                                            <button
                                                type="button"
                                                className="weekly-card__copy-btn"
                                                aria-label={`Aplicar horario de ${day.label.toLowerCase()} a todos los días activos`}
                                                onClick={() => onCopyDayToActive(day.key)}
                                            >
                                                Aplicar a días activos
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            {day.isOpen && day.hasBreak && (
                                <div className="day-row__break-bar">
                                    <span className="day-row__label">Bloque de descanso:</span>
                                    <div className="day-row__time-group">
                                        <label htmlFor={`${day.key}-break-start`} className="day-row__label">
                                            Desde
                                        </label>
                                        <input
                                            id={`${day.key}-break-start`}
                                            type="time"
                                            className="day-row__time-input"
                                            value={day.breakStart}
                                            aria-invalid={Boolean(error)}
                                            aria-describedby={error ? errorId : undefined}
                                            onChange={(event) =>
                                                onUpdateDay(day.key, { breakStart: event.target.value })
                                            }
                                        />
                                    </div>

                                    <div className="day-row__time-group">
                                        <label htmlFor={`${day.key}-break-end`} className="day-row__label">
                                            Hasta
                                        </label>
                                        <input
                                            id={`${day.key}-break-end`}
                                            type="time"
                                            className="day-row__time-input"
                                            value={day.breakEnd}
                                            aria-invalid={Boolean(error)}
                                            aria-describedby={error ? errorId : undefined}
                                            onChange={(event) =>
                                                onUpdateDay(day.key, { breakEnd: event.target.value })
                                            }
                                        />
                                    </div>
                                </div>
                            )}

                            {error && (
                                <p id={errorId} className="day-row__error" role="alert">
                                    {error}
                                </p>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
