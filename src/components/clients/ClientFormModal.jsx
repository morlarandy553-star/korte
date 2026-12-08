import { useEffect, useRef, useState } from 'react';
import {
    normalizePhoneToE164,
    sanitizePhoneTyping,
    validatePhoneInput,
} from '../../utils/phone';
import './ClientFormModal.css';

function getTodayISO() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function ClientFormModal({ isOpen, initialClient, onClose, onSave }) {
    const today = getTodayISO();
    const [name, setName] = useState(initialClient?.name || '');
    const [phone, setPhone] = useState(initialClient?.phone || '');
    const [visitsCount, setVisitsCount] = useState(
        String(initialClient?.visitsCount ?? 0)
    );
    const [lastVisit, setLastVisit] = useState(initialClient?.lastVisit || '');
    const [notes, setNotes] = useState(initialClient?.notes || '');
    const [errors, setErrors] = useState({});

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

    function handlePhoneChange(event) {
        setPhone(sanitizePhoneTyping(event.target.value));
    }

    function validate() {
        const nextErrors = {};
        const trimmedName = name.trim();
        const parsedVisits = Number(visitsCount);
        const phoneError = validatePhoneInput(phone);

        if (trimmedName.length < 2) {
            nextErrors.name = 'Escribe el nombre del cliente (mínimo 2 caracteres).';
        }

        if (phoneError) {
            nextErrors.phone = phoneError;
        }

        if (!Number.isInteger(parsedVisits) || parsedVisits < 0) {
            nextErrors.visitsCount =
                'Las visitas deben ser un número entero mayor o igual a 0.';
        }

        if (lastVisit) {
            if (lastVisit > today) {
                nextErrors.lastVisit =
                    'La fecha de última visita no puede ser posterior a hoy.';
            } else if (Number.isInteger(parsedVisits) && parsedVisits === 0) {
                nextErrors.lastVisit =
                    'Un cliente con 0 visitas no puede tener una fecha de última visita.';
            }
        }

        setErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    }

    function handleSubmit(event) {
        event.preventDefault();
        if (!validate()) return;

        const normalizedPhone = normalizePhoneToE164(phone);
        if (!normalizedPhone) return;

        const parsedVisits = Number(visitsCount);

        onSave({
            name: name.trim(),
            phone: normalizedPhone,
            visitsCount: parsedVisits,
            lastVisit: parsedVisits === 0 ? '' : lastVisit,
            notes: notes.trim(),
        });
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
                            Nombre completo *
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
                            Teléfono / WhatsApp *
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
                            onChange={handlePhoneChange}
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
