import { getDayScheduleValidationError } from '../../utils/availability';
import './WeeklyScheduleCard.css';

export function WeeklyScheduleCard({ schedule, onUpdateDay, onCopyDayToActive, onSave, saving, error, dirty }) {
    const openDaysCount = schedule.filter((day) => day.isOpen).length;
    return <section className="weekly-card" aria-labelledby="weekly-schedule-title">
        <div className="weekly-card__header"><div><h2 id="weekly-schedule-title" className="weekly-card__title">Jornada semanal</h2>
            <p className="weekly-card__subtitle">Define tus días laborales, horario de atención y descansos.</p></div>
            <button type="button" className="weekly-card__save" disabled={!dirty || saving} onClick={onSave}>{saving ? 'Guardando…' : 'Guardar horario'}</button>
        </div>
        {error && <div className="weekly-card__alert" role="alert">{error}</div>}
        <div className="weekly-list">{schedule.map((day) => {
            const validationError = getDayScheduleValidationError(day);
            const errorId = `${day.key}-schedule-error`;
            return <div key={day.key} className={`day-row ${day.isOpen ? '' : 'day-row--closed'} ${validationError ? 'day-row--invalid' : ''}`}>
                <div className="day-row__top"><label className="day-row__toggle"><input type="checkbox" checked={day.isOpen} onChange={(event) => onUpdateDay(day.key, { isOpen: event.target.checked })}/><span className="day-row__day-name">{day.label}</span></label>
                    {!day.isOpen ? <span className="day-row__closed-badge">Cerrado</span> : <div className="day-row__controls">
                        {['openTime', 'closeTime'].map((field) => <label className="day-row__time-group" key={field}><span className="day-row__label">{field === 'openTime' ? 'Abre' : 'Cierra'}</span><input aria-label={`${field === 'openTime' ? 'Apertura' : 'Cierre'} ${day.label}`} type="time" className="day-row__time-input" value={day[field]} aria-invalid={Boolean(validationError)} aria-describedby={validationError ? errorId : undefined} onChange={(event) => onUpdateDay(day.key, { [field]: event.target.value })}/></label>)}
                        {openDaysCount > 1 && <button type="button" className="weekly-card__copy-btn" onClick={() => onCopyDayToActive(day.key)}>Copiar a días activos</button>}
                    </div>}
                </div>
                {day.isOpen && <div className="day-row__breaks"><div className="day-row__breaks-heading"><strong>Descansos</strong><button type="button" className="weekly-card__copy-btn" onClick={() => onUpdateDay(day.key, { breaks: [...day.breaks, { id: crypto.randomUUID(), startTime: '', endTime: '', label: '' }] })}>+ Añadir descanso</button></div>
                    {day.breaks.map((brk, index) => <div className="day-row__break" key={brk.id}><label className="day-row__time-group"><span className="day-row__label">Desde</span><input aria-label={`Inicio descanso ${index + 1}, ${day.label}`} type="time" className="day-row__time-input" value={brk.startTime} aria-invalid={Boolean(validationError)} onChange={(event) => onUpdateDay(day.key, { breaks: day.breaks.map((item) => item.id === brk.id ? { ...item, startTime: event.target.value } : item) })}/></label>
                        <label className="day-row__time-group"><span className="day-row__label">Hasta</span><input aria-label={`Fin descanso ${index + 1}, ${day.label}`} type="time" className="day-row__time-input" value={brk.endTime} aria-invalid={Boolean(validationError)} onChange={(event) => onUpdateDay(day.key, { breaks: day.breaks.map((item) => item.id === brk.id ? { ...item, endTime: event.target.value } : item) })}/></label>
                        <label className="day-row__time-group day-row__break-label"><span className="day-row__label">Etiqueta (opcional)</span><input type="text" maxLength={60} className="day-row__text-input" aria-label={`Etiqueta descanso ${index + 1}, ${day.label}`} value={brk.label || ''} onChange={(event) => onUpdateDay(day.key, { breaks: day.breaks.map((item) => item.id === brk.id ? { ...item, label: event.target.value } : item) })}/></label>
                        <button type="button" className="day-row__remove" aria-label={`Eliminar descanso ${index + 1} de ${day.label}`} onClick={() => onUpdateDay(day.key, { breaks: day.breaks.filter((item) => item.id !== brk.id) })}>Eliminar</button></div>)}
                </div>}
                {validationError && day.isOpen && <p id={errorId} className="day-row__error" role="alert">{day.label}: {validationError}</p>}
            </div>;
        })}</div>
    </section>;
}
