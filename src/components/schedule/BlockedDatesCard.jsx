import { useEffect, useState } from 'react';
import './BlockedDatesCard.css';

function getTodayISO() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatDateLabel(dateISO) {
    if (!dateISO) return '';
    const [year, month, day] = dateISO.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('es-DO', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    }).format(date);
}

function BlockedItem({ item, onRemove }) {
    const [confirming, setConfirming] = useState(false);

    useEffect(() => {
        if (!confirming) return undefined;
        const timer = window.setTimeout(() => setConfirming(false), 3000);
        return () => window.clearTimeout(timer);
    }, [confirming]);

    function handleClick() {
        if (!confirming) {
            setConfirming(true);
            return;
        }
        onRemove(item.id);
    }

    const titleLabel =
        item.mode === 'hours'
            ? `${formatDateLabel(item.startDate)} · ${item.startTime} a ${item.endTime}`
            : item.endDate && item.endDate !== item.startDate
                ? `${formatDateLabel(item.startDate)} al ${formatDateLabel(item.endDate)} (Todo el día)`
                : `${formatDateLabel(item.startDate)} (Todo el día)`;

    return (
        <li className="blocked-item">
            <div className="blocked-item__info">
                <span className="blocked-item__date">{titleLabel}</span>
                <span className="blocked-item__reason">
                    {item.reason || 'Sin motivo especificado'}
                </span>
            </div>

            <button
                type="button"
                className={`blocked-item__remove-btn ${confirming ? 'blocked-item__remove-btn--confirming' : ''
                    }`}
                aria-label={
                    confirming
                        ? `Confirmar eliminación de bloqueo ${titleLabel}`
                        : `Quitar bloqueo ${titleLabel}`
                }
                onClick={handleClick}
            >
                {confirming ? '¿Confirmar?' : 'Quitar'}
            </button>
        </li>
    );
}

export function BlockedDatesCard({ blockedDates, onAddBlock, onRemoveBlock }) {
    const today = getTodayISO();
    const [mode, setMode] = useState('full-day');
    const [startDate, setStartDate] = useState(today);
    const [endDate, setEndDate] = useState('');
    const [startTime, setStartTime] = useState('14:00');
    const [endTime, setEndTime] = useState('15:00');
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');

    const sortedBlocks = [...blockedDates].sort((a, b) => {
        const keyA = `${a.startDate}-${a.startTime || '00:00'}`;
        const keyB = `${b.startDate}-${b.startTime || '00:00'}`;
        return keyA.localeCompare(keyB);
    });

    function handleSubmit(event) {
        event.preventDefault();
        setError('');

        if (!startDate) {
            setError('Selecciona una fecha para el bloqueo.');
            return;
        }

        if (startDate < today) {
            setError('No puedes bloquear fechas que ya pasaron.');
            return;
        }

        if (mode === 'full-day') {
            const resolvedEndDate = endDate || startDate;

            if (resolvedEndDate < startDate) {
                setError('La fecha final no puede ser anterior a la fecha de inicio.');
                return;
            }

            const isDuplicate = blockedDates.some(
                (item) =>
                    item.mode === 'full-day' &&
                    item.startDate === startDate &&
                    (item.endDate || item.startDate) === resolvedEndDate
            );

            if (isDuplicate) {
                setError('Ya tienes un bloqueo registrado para esa misma fecha.');
                return;
            }

            onAddBlock({
                mode: 'full-day',
                startDate,
                endDate: resolvedEndDate,
                reason: reason.trim(),
            });
        } else {
            if (!startTime || !endTime || endTime <= startTime) {
                setError('La hora de fin debe ser posterior a la hora de inicio.');
                return;
            }

            const isDuplicate = blockedDates.some(
                (item) =>
                    item.mode === 'hours' &&
                    item.startDate === startDate &&
                    item.startTime === startTime &&
                    item.endTime === endTime
            );

            if (isDuplicate) {
                setError('Ya existe un bloqueo idéntico en ese horario.');
                return;
            }

            onAddBlock({
                mode: 'hours',
                startDate,
                startTime,
                endTime,
                reason: reason.trim(),
            });
        }

        setEndDate('');
        setReason('');
    }

    return (
        <section className="blocked-card" aria-labelledby="blocked-dates-title">
            <div className="blocked-card__header">
                <h2 id="blocked-dates-title" className="blocked-card__title">
                    Bloqueos y días libres
                </h2>
                <p className="blocked-card__subtitle">
                    Cierra fechas completas por feriados o bloquea horas específicas si debes salir o almorzar.
                </p>
            </div>

            <form className="blocked-form" onSubmit={handleSubmit} noValidate>
                <div className="blocked-form__modes" role="group" aria-label="Tipo de bloqueo">
                    <button
                        type="button"
                        className={`blocked-form__mode-btn ${mode === 'full-day' ? 'blocked-form__mode-btn--active' : ''
                            }`}
                        aria-pressed={mode === 'full-day'}
                        onClick={() => {
                            setMode('full-day');
                            setError('');
                        }}
                    >
                        Todo el día
                    </button>
                    <button
                        type="button"
                        className={`blocked-form__mode-btn ${mode === 'hours' ? 'blocked-form__mode-btn--active' : ''
                            }`}
                        aria-pressed={mode === 'hours'}
                        onClick={() => {
                            setMode('hours');
                            setError('');
                        }}
                    >
                        Por horas
                    </button>
                </div>

                <p className="blocked-form__hint">
                    {mode === 'hours'
                        ? 'Solo cierra esa franja horaria; el resto del día sigue abierto para recibir citas.'
                        : 'Cierra la fecha completa desde la apertura hasta el cierre.'}
                </p>

                {mode === 'full-day' ? (
                    <div className="blocked-form__row">
                        <div className="blocked-field">
                            <label htmlFor="block-start-date" className="blocked-field__label">
                                Desde fecha *
                            </label>
                            <input
                                id="block-start-date"
                                type="date"
                                min={today}
                                className="blocked-field__input"
                                value={startDate}
                                aria-invalid={Boolean(error)}
                                onChange={(event) => setStartDate(event.target.value)}
                            />
                        </div>

                        <div className="blocked-field">
                            <label htmlFor="block-end-date" className="blocked-field__label">
                                Hasta fecha (opcional)
                            </label>
                            <input
                                id="block-end-date"
                                type="date"
                                min={startDate || today}
                                className="blocked-field__input"
                                value={endDate}
                                aria-invalid={Boolean(error)}
                                onChange={(event) => setEndDate(event.target.value)}
                            />
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="blocked-field">
                            <label htmlFor="block-hours-date" className="blocked-field__label">
                                Fecha *
                            </label>
                            <input
                                id="block-hours-date"
                                type="date"
                                min={today}
                                className="blocked-field__input"
                                value={startDate}
                                aria-invalid={Boolean(error)}
                                onChange={(event) => setStartDate(event.target.value)}
                            />
                        </div>

                        <div className="blocked-form__row">
                            <div className="blocked-field">
                                <label htmlFor="block-start-time" className="blocked-field__label">
                                    Desde hora *
                                </label>
                                <input
                                    id="block-start-time"
                                    type="time"
                                    className="blocked-field__input"
                                    value={startTime}
                                    aria-invalid={Boolean(error)}
                                    onChange={(event) => setStartTime(event.target.value)}
                                />
                            </div>

                            <div className="blocked-field">
                                <label htmlFor="block-end-time" className="blocked-field__label">
                                    Hasta hora *
                                </label>
                                <input
                                    id="block-end-time"
                                    type="time"
                                    className="blocked-field__input"
                                    value={endTime}
                                    aria-invalid={Boolean(error)}
                                    onChange={(event) => setEndTime(event.target.value)}
                                />
                            </div>
                        </div>
                    </>
                )}

                <div className="blocked-field">
                    <label htmlFor="block-reason" className="blocked-field__label">
                        Motivo (opcional)
                    </label>
                    <input
                        id="block-reason"
                        type="text"
                        className="blocked-field__input"
                        placeholder="Ej. Almuerzo, Día feriado, Diligencia personal..."
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                    />
                </div>

                {error && (
                    <p className="blocked-form__error" role="alert">
                        {error}
                    </p>
                )}

                <button type="submit" className="blocked-form__submit">
                    + Agregar bloqueo
                </button>
            </form>

            {sortedBlocks.length === 0 ? (
                <p className="blocked-empty">
                    No hay bloqueos programados. Tu disponibilidad se rige por tu jornada semanal.
                </p>
            ) : (
                <ul className="blocked-list">
                    {sortedBlocks.map((item) => (
                        <BlockedItem key={item.id} item={item} onRemove={onRemoveBlock} />
                    ))}
                </ul>
            )}
        </section>
    );
}
