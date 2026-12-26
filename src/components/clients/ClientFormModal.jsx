import { useEffect, useRef, useState } from 'react';
import { findClientsByPhone, personNameKey, validateClientDetails, validateClientHistory } from '../../utils/clientIdentity';
import { useBusinessToday } from '../../hooks/useBusinessClock';
import './ClientFormModal.css';

export function ClientFormModal({ isOpen, initialClient, clients, onSelectClient, onClose, onSave }) {
    const today = useBusinessToday();
    const [name, setName] = useState(initialClient?.name || '');
    const [phone, setPhone] = useState(initialClient?.phone || '');
    const [contactName, setContactName] = useState(initialClient?.contactName || '');
    const [visitsCount, setVisitsCount] = useState(
        String(initialClient?.visitsCount ?? 0)
    );
    const [lastVisit, setLastVisit] = useState(initialClient?.lastVisit || '');
    const [notes, setNotes] = useState(initialClient?.notes || '');
    const [errors, setErrors] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submittingRef = useRef(false);

    const modalRef = useRef(null);
    const nameInputRef = useRef(null);
    const previousFocusRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return undefined;

        previousFocusRef.current =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;

        nameInputRef.current?.focus();

        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
                return;
            }

            if (event.key === 'Tab' && modalRef.current) {
                const focusable = Array.from(
                    modalRef.current.querySelectorAll(
                        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
                    )
                );

                if (focusable.length === 0) return;

                const first = focusable[0];
                const last = focusable[focusable.length - 1];

                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            const trigger = previousFocusRef.current;
            if (trigger && typeof trigger.focus === 'function') {
                window.requestAnimationFrame(() => trigger.focus());
            }
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const matches = findClientsByPhone(clients, phone).filter((client) => client.id !== initialClient?.id);
    const possibleDuplicate = matches.some((client) => personNameKey(client.name) === personNameKey(name));

    function handleSubmit(event) {
        event.preventDefault();
        if (submittingRef.current) return;
        const { client, errors: identityErrors } = validateClientDetails({ name, phone, contactName });
        const { history, errors: historyErrors } = validateClientHistory(
            { visitsCount, lastVisit, notes },
            today
        );
        const nextErrors = { ...identityErrors, ...historyErrors };

        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

        submittingRef.current = true;
        setIsSubmitting(true);
        try {
            const result = onSave({
                ...client,
                ...history,
            });
            if (result?.ok === false) setErrors(result.errors || { submit: result.error || 'No se pudo guardar la ficha.' });
        } finally {
            submittingRef.current = false;
            setIsSubmitting(false);
        }
    }

    const isEditing = Boolean(initialClient);

    return (
        <div
            className="client-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="client-modal-title"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div ref={modalRef} className="client-modal">
                <div className="client-modal__header">
                    <h2 id="client-modal-title" className="client-modal__title">
                        {isEditing ? 'Editar cliente' : 'Nuevo cliente'}
                    </h2>
                    <button
                        type="button"
                        className="client-modal__close"
                        onClick={onClose}
                        aria-label="Cerrar ventana"
                    >
                        ✕
                    </button>
                </div>

                <form className="client-form" onSubmit={handleSubmit} noValidate>
                    <div className="client-field">
                        <label htmlFor="client-name" className="client-field__label">
                            Nombre de quien recibe el servicio *
                        </label>
                        <input
                            ref={nameInputRef}
                            id="client-name"
                            type="text"
                            className={`client-field__input ${errors.name ? 'client-field__input--invalid' : ''}`}
                            placeholder="Ej. Carlos Méndez"
                            value={name}
                            aria-invalid={Boolean(errors.name)}
                            aria-describedby={errors.name ? 'client-name-error' : undefined}
                            onChange={(event) => setName(event.target.value)}
                        />
                        {errors.name && (
                            <p id="client-name-error" className="client-field__error" role="alert">
                                {errors.name}
                            </p>
                        )}
                    </div>

                    <div className="client-field">
                        <label htmlFor="client-phone" className="client-field__label">
                            Teléfono / WhatsApp de contacto *
                        </label>
                        <input
                            id="client-phone"
                            type="tel"
                            inputMode="tel"
                            className={`client-field__input ${errors.phone ? 'client-field__input--invalid' : ''}`}
                            placeholder="8095551234 o +19175550198"
                            value={phone}
                            aria-invalid={Boolean(errors.phone)}
                            aria-describedby={
                                errors.phone
                                    ? 'client-phone-hint client-phone-error'
                                    : 'client-phone-hint'
                            }
                            onChange={(event) => setPhone(event.target.value)}
                        />
                        <p id="client-phone-hint" className="client-field__hint">
                            Para RD escribe los 10 dígitos (ej. 8095551234). Para otros países
                            incluye + y el código (ej. +19175550198).
                        </p>
                        {errors.phone && (
                            <p id="client-phone-error" className="client-field__error" role="alert">
                                {errors.phone}
                            </p>
                        )}
                    </div>

                    {matches.length > 0 && (
                        <div className="client-field">
                            <p className="client-field__hint">Fichas que comparten este teléfono</p>
                            {matches.map((client) => (
                                <button key={client.id} type="button" className="client-modal__btn" onClick={() => onSelectClient(client)}>
                                    Abrir ficha de {client.name}{client.contactName && ` · Contacto: ${client.contactName}`}
                                    {client.lastVisit && ` · Última visita: ${client.lastVisit}`}
                                </button>
                            ))}
                            {possibleDuplicate && <p className="client-field__hint" role="status">Posible duplicado: ya existe una ficha con este nombre y teléfono.</p>}
                        </div>
                    )}

                    <div className="client-field">
                        <label htmlFor="client-contact-name" className="client-field__label">Nombre de contacto (opcional)</label>
                        <input id="client-contact-name" className="client-field__input" value={contactName}
                            aria-invalid={Boolean(errors.contactName)} onChange={(event) => setContactName(event.target.value)} />
                        {errors.contactName && <p className="client-field__error" role="alert">{errors.contactName}</p>}
                    </div>

                    <div className="client-field">
                        <label htmlFor="client-visits" className="client-field__label">
                            Visitas acumuladas
                        </label>
                        <input
                            id="client-visits"
                            type="number"
                            min="0"
                            step="1"
                            className={`client-field__input ${errors.visitsCount ? 'client-field__input--invalid' : ''}`}
                            value={visitsCount}
                            aria-invalid={Boolean(errors.visitsCount)}
                            aria-describedby={
                                errors.visitsCount ? 'client-visits-error' : undefined
                            }
                            onChange={(event) => setVisitsCount(event.target.value)}
                        />
                        {errors.visitsCount && (
                            <p id="client-visits-error" className="client-field__error" role="alert">
                                {errors.visitsCount}
                            </p>
                        )}
                    </div>

                    <div className="client-field">
                        <label htmlFor="client-last-visit" className="client-field__label">
                            Última visita (opcional)
                        </label>
                        <input
                            id="client-last-visit"
                            type="date"
                            max={today}
                            className={`client-field__input ${errors.lastVisit ? 'client-field__input--invalid' : ''}`}
                            value={lastVisit}
                            aria-invalid={Boolean(errors.lastVisit)}
                            aria-describedby={
                                errors.lastVisit ? 'client-last-visit-error' : undefined
                            }
                            onChange={(event) => setLastVisit(event.target.value)}
                        />
                        {errors.lastVisit && (
                            <p
                                id="client-last-visit-error"
                                className="client-field__error"
                                role="alert"
                            >
                                {errors.lastVisit}
                            </p>
                        )}
                    </div>

                    <div className="client-field">
                        <label htmlFor="client-notes" className="client-field__label">
                            Notas de preferencia de corte (opcional)
                        </label>
                        <textarea
                            id="client-notes"
                            className="client-field__textarea"
                            placeholder="Ej. Mid fade con navaja, barba perfilada natural, sin alcohol al final."
                            value={notes}
                            onChange={(event) => setNotes(event.target.value)}
                        />
                    </div>

                    {errors.submit && <p className="client-field__error" role="alert">{errors.submit}</p>}
                    <div className="client-modal__footer">
                        <button
                            type="button"
                            className="client-modal__btn"
                            onClick={onClose}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            aria-busy={isSubmitting}
                            className="client-modal__btn client-modal__btn--primary"
                        >
                            {isEditing ? 'Guardar cambios' : 'Registrar cliente'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
