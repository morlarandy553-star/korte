import { useEffect, useRef, useState } from 'react';
import './ServiceFormModal.css';

const DURATION_PRESETS = [15, 25, 30, 40, 45, 60];

function normalizeServiceName(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

export function ServiceFormModal({
    isOpen,
    initialService,
    existingServices = [],
    onClose,
    onSave,
}) {
    const [name, setName] = useState(initialService?.name ?? '');
    const [description, setDescription] = useState(initialService?.description ?? '');
    const [price, setPrice] = useState(
        initialService?.price != null ? String(initialService.price) : ''
    );
    const [durationMinutes, setDurationMinutes] = useState(
        initialService?.durationMinutes != null ? String(initialService.durationMinutes) : '30'
    );
    const [isActive, setIsActive] = useState(initialService?.isActive ?? true);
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

    function validate() {
        const nextErrors = {};
        const trimmedName = name.trim();
        const normalizedCandidate = normalizeServiceName(trimmedName);
        const numericPrice = Number(price);
        const numericDuration = Number(durationMinutes);

        if (!trimmedName) {
            nextErrors.name = 'Ingresa el nombre del servicio.';
        } else if (trimmedName.length < 2) {
            nextErrors.name = 'El nombre debe tener al menos 2 caracteres.';
        } else {
            const isDuplicate = existingServices.some(
                (item) =>
                    item.id !== initialService?.id &&
                    normalizeServiceName(item.name) === normalizedCandidate
            );
            if (isDuplicate) {
                nextErrors.name = 'Ya existe un servicio con ese nombre en tu catálogo.';
            }
        }

        if (
            price.trim() === '' ||
            !Number.isFinite(numericPrice) ||
            numericPrice <= 0 ||
            numericPrice > 100000
        ) {
            nextErrors.price = 'Ingresa una tarifa válida entre RD$1 y RD$100,000.';
        }

        if (
            durationMinutes.trim() === '' ||
            !Number.isInteger(numericDuration) ||
            numericDuration < 5 ||
            numericDuration > 240
        ) {
            nextErrors.durationMinutes = 'La duración debe ser un entero entre 5 y 240 minutos.';
        }

        setErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    }

    function handleSubmit(event) {
        event.preventDefault();
        if (!validate()) return;

        onSave({
            name: name.trim(),
            description: description.trim(),
            price: Math.round(Number(price) * 100) / 100,
            durationMinutes: Number(durationMinutes),
            isActive,
        });
    }

    return (
        <div
            className="service-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="service-modal-title"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div ref={modalRef} className="service-modal">
                <div className="service-modal__header">
                    <div>
                        <h2 id="service-modal-title" className="service-modal__title">
                            {initialService ? 'Editar servicio' : 'Nuevo servicio'}
                        </h2>
                        <p className="service-modal__subtitle">
                            Define tarifa en RD$ y duración real para nuevas reservas.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="service-modal__close"
                        onClick={onClose}
                        aria-label="Cerrar formulario"
                    >
                        ×
                    </button>
                </div>

                <form className="service-modal__form" onSubmit={handleSubmit} noValidate>
                    <div className="service-field">
                        <label htmlFor="service-name" className="service-field__label">
                            Nombre del servicio *
                        </label>
                        <input
                            ref={nameInputRef}
                            id="service-name"
                            type="text"
                            className={`service-field__input ${errors.name ? 'service-field__input--invalid' : ''}`}
                            placeholder="Ej. Adultos, Adolescentes, Niños, Barba, Cejas..."
                            value={name}
                            aria-invalid={Boolean(errors.name)}
                            aria-describedby={errors.name ? 'service-name-error' : undefined}
                            onChange={(event) => setName(event.target.value)}
                        />
                        {errors.name && (
                            <p id="service-name-error" className="service-field__error" role="alert">
                                {errors.name}
                            </p>
                        )}
                    </div>

                    <div className="service-field">
                        <label htmlFor="service-description" className="service-field__label">
                            Descripción (opcional)
                        </label>
                        <textarea
                            id="service-description"
                            className="service-field__textarea"
                            placeholder="Ej. Incluye cerquillo y barba, o detalles que verá el cliente."
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                        />
                    </div>

                    <div className="service-field__row">
                        <div className="service-field">
                            <label htmlFor="service-price" className="service-field__label">
                                Precio (RD$) *
                            </label>
                            <input
                                id="service-price"
                                type="number"
                                min="1"
                                max="100000"
                                step="1"
                                inputMode="numeric"
                                className={`service-field__input ${errors.price ? 'service-field__input--invalid' : ''}`}
                                placeholder="Ej. 350"
                                value={price}
                                aria-invalid={Boolean(errors.price)}
                                aria-describedby={errors.price ? 'service-price-error' : undefined}
                                onChange={(event) => setPrice(event.target.value)}
                            />
                            {errors.price && (
                                <p id="service-price-error" className="service-field__error" role="alert">
                                    {errors.price}
                                </p>
                            )}
                        </div>

                        <div className="service-field">
                            <label htmlFor="service-duration" className="service-field__label">
                                Duración (minutos) *
                            </label>
                            <input
                                id="service-duration"
                                type="number"
                                min="5"
                                max="240"
                                step="5"
                                inputMode="numeric"
                                className={`service-field__input ${errors.durationMinutes ? 'service-field__input--invalid' : ''}`}
                                value={durationMinutes}
                                aria-invalid={Boolean(errors.durationMinutes)}
                                aria-describedby={
                                    errors.durationMinutes ? 'service-duration-error' : undefined
                                }
                                onChange={(event) => setDurationMinutes(event.target.value)}
                            />
                            {errors.durationMinutes && (
                                <p
                                    id="service-duration-error"
                                    className="service-field__error"
                                    role="alert"
                                >
                                    {errors.durationMinutes}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="service-field">
                        <span id="service-presets-label" className="service-field__label">
                            Accesos rápidos de duración
                        </span>
                        <div
                            className="service-field__presets"
                            role="group"
                            aria-labelledby="service-presets-label"
                        >
                            {DURATION_PRESETS.map((minutes) => {
                                const isSelected = Number(durationMinutes) === minutes;
                                return (
                                    <button
                                        key={minutes}
                                        type="button"
                                        aria-pressed={isSelected}
                                        className={`service-field__preset-btn ${isSelected ? 'service-field__preset-btn--selected' : ''}`}
                                        onClick={() => setDurationMinutes(String(minutes))}
                                    >
                                        {minutes} min
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <label className="service-field__checkbox">
                        <input
                            type="checkbox"
                            checked={isActive}
                            onChange={(event) => setIsActive(event.target.checked)}
                        />
                        <span>Servicio activo (disponible para nuevas reservas)</span>
                    </label>

                    <div className="service-modal__footer">
                        <button
                            type="button"
                            className="service-modal__btn service-modal__btn--secondary"
                            onClick={onClose}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            className="service-modal__btn service-modal__btn--primary"
                        >
                            {initialService ? 'Guardar cambios' : 'Crear servicio'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
