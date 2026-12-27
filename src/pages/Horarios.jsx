import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { WeeklyScheduleCard } from '../components/schedule/WeeklyScheduleCard';
import { BookingRulesCard } from '../components/schedule/BookingRulesCard';
import { BlockedDatesCard } from '../components/schedule/BlockedDatesCard';
import { useKorte } from '../context/useKorte';
import './Horarios.css';

function conflictMessage(result, schedule) {
    if (result?.code !== 'APPOINTMENT_CONFLICT') return result?.reason || 'No se pudo guardar el horario.';
    const entries = result.conflicts.map((item) => {
        const day = schedule.find((candidate) => candidate.key === item.dayKey)?.label;
        return `${item.clientName || 'Cliente'} · ${item.date || 'fecha no disponible'} · ${item.startTime || 'hora no disponible'}${day ? ` · destino: ${day}` : ''}`;
    });
    return `Resuelve estas citas confirmadas con los clientes antes de aplicar el nuevo horario. ${entries.join('; ')}`;
}

export function Horarios() {
    const { schedule, rules, blockedDates, integrity, replaceSchedule, updateBookingRules, toggleEmergencyPause, addBlockedDate, removeBlockedDate } = useKorte();
    const [draft, setDraft] = useState(schedule);
    const [error, setError] = useState('');
    const [feedback, setFeedback] = useState('');
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [baseSchedule, setBaseSchedule] = useState(schedule);
    const draftSchedule = dirty ? draft : schedule;
    const externalChange = dirty && JSON.stringify(schedule) !== JSON.stringify(baseSchedule);

    useEffect(() => {
        if (!feedback) return undefined;
        const timer = window.setTimeout(() => setFeedback(''), 3200);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    const openDaysCount = useMemo(() => draftSchedule.filter((day) => day.isOpen).length, [draftSchedule]);
    function updateDraft(dayKey, patch) {
        if (!dirty) setBaseSchedule(schedule);
        setDraft((current) => (dirty ? current : schedule).map((day) => day.key === dayKey ? { ...day, ...patch } : day));
        setDirty(true); setError(''); setFeedback('');
    }
    function handleSave() {
        if (externalChange) return;
        setSaving(true);
        const applyResult = (result) => {
            setSaving(false);
            if (!result?.ok) { setError(conflictMessage(result, draft)); return; }
            setBaseSchedule(result.schedule || draftSchedule); setDirty(false); setError(''); setFeedback('Horario guardado correctamente.');
        };
        const pending = replaceSchedule(draftSchedule);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }
    function handleCopy(sourceKey) {
        const source = draftSchedule.find((day) => day.key === sourceKey);
        if (!source?.isOpen) return;
        if (!dirty) setBaseSchedule(schedule);
        setDraft((current) => (dirty ? current : schedule).map((day) => day.key === sourceKey || !day.isOpen ? day : ({ ...day, openTime: source.openTime, closeTime: source.closeTime, breaks: source.breaks.map((brk) => ({ ...brk, id: crypto.randomUUID() })) })));
        setDirty(true); setError(''); setFeedback('');
    }
    function handleRecoverySave() {
        if (window.confirm('¿Confirmas reemplazar el horario corrupto por este horario semanal completo? Las citas confirmadas se conservarán y bloquearán el reemplazo si entran en conflicto.')) handleSave();
    }
    function handleToggleEmergency() {
        const applyResult = (result) => {
            if (result?.ok) setFeedback(rules.isEmergencyPaused ? 'Agenda reanudada.' : 'Agenda pausada temporalmente.');
            else setError(result?.error || 'No se pudo actualizar la agenda.');
        };
        const pending = toggleEmergencyPause();
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }
    function handleAddBlock(block) {
        const applyResult = (result) => {
            if (result?.ok) setFeedback('Bloqueo agregado.');
            else setError(result?.reason || result?.error || 'No se pudo agregar el bloqueo.');
            return result;
        };
        const pending = addBlockedDate(block);
        if (pending && typeof pending.then === 'function') return pending.then(applyResult);
        return applyResult(pending);
    }
    function handleRemoveBlock(id) {
        const applyResult = (result) => {
            if (result?.ok) setFeedback('Bloqueo eliminado.');
            else setError(result?.error || 'No se pudo eliminar el bloqueo.');
            return result;
        };
        const pending = removeBlockedDate(id);
        if (pending && typeof pending.then === 'function') return pending.then(applyResult);
        return applyResult(pending);
    }
    function handleUpdateRules(patch) {
        const applyResult = (result) => {
            if (!result?.ok) setError(result?.error || 'No se pudieron guardar las reglas.');
            else setFeedback('Reglas guardadas.');
            return result;
        };
        const pending = updateBookingRules(patch);
        if (pending && typeof pending.then === 'function') return pending.then(applyResult);
        return applyResult(pending);
    }
    function handleUpdateManagementPolicy(patch) {
        const applyResult = (result) => {
            setFeedback(result?.ok ? 'Anticipación de autogestión guardada.' : '');
            return result;
        };
        const pending = updateBookingRules(patch);
        if (pending && typeof pending.then === 'function') return pending.then(applyResult);
        return applyResult(pending);
    }

    const recoverable = integrity.status === 'schedule-corrupt' && integrity.recoverable;
    return <div className="horarios-page"><PageHeader title="Horarios" />
        {integrity.status !== 'healthy' && <div className="horarios-integrity" role="alert"><strong>{recoverable ? 'El horario guardado está dañado.' : 'No es posible usar los horarios con seguridad.'}</strong><p>{recoverable ? 'Las reservas y operaciones dependientes del horario están bloqueadas. Configura la semana completa y confirma el reemplazo.' : 'Los datos completos no se pueden recuperar de forma segura. No se ha realizado ningún reinicio automático.'} {integrity.reason}</p></div>}
        {integrity.status === 'healthy' && <div className="horarios-status-bar"><span>Días laborales activos: <strong>{openDaysCount} de 7</strong> · Bloqueos: <strong>{blockedDates.length}</strong></span>{feedback && <span role="status">{feedback}</span>}</div>}
        {(integrity.status === 'healthy' || recoverable) && <div className="horarios-grid"><div>{feedback && <p className="horarios-status-bar__feedback" role="status">{feedback}</p>}<WeeklyScheduleCard schedule={draftSchedule} onUpdateDay={updateDraft} onCopyDayToActive={handleCopy} onSave={recoverable ? handleRecoverySave : handleSave} saving={saving} error={externalChange ? 'El horario cambió en otra pestaña. Tu borrador se conserva; recarga para revisar los datos antes de guardarlo.' : error} dirty={dirty || recoverable} /></div>
            {integrity.status === 'healthy' && <div className="horarios-sidebar"><BookingRulesCard rules={rules} onUpdateRules={handleUpdateRules} onUpdateManagementPolicy={handleUpdateManagementPolicy} onToggleEmergency={handleToggleEmergency} /><BlockedDatesCard blockedDates={blockedDates} onAddBlock={handleAddBlock} onRemoveBlock={handleRemoveBlock} /></div>}
        </div>}
        {integrity.status === 'healthy' && <p className="horarios-note">Los cambios se aplican a las horas disponibles después de guardar el horario.</p>}
    </div>;
}
