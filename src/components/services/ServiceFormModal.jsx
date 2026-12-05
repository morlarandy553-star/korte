import { useEffect, useState } from 'react';
import './ServiceFormModal.css';

const DURATION_PRESETS = [15, 25, 30, 40, 45, 60];

export function ServiceFormModal({ isOpen, initialService, onClose, onSave }) {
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

    useEffect(() => {
        if (!isOpen) return undefined;

        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                onClose();
            }
        }

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    function validate() {
        const nextErrors = {};
        const trimmedName = name.trim();
        const numericPrice = Number(price);
        const numericDuration = Number(durationMinutes);

        if (!trimmedName) {
            nextErrors.name = 'Ingresa el nombre del servicio.';
        } else if (trimmedName.length < 2) {
            nextErrors.name = 'El nombre debe tener al menos 2 caracteres.';
        }

        if (price === '' || Number.isNaN(numericPrice) || numericPrice <= 0) {
            nextErrors.price = 'Ingresa una tarifa válida mayor a RD$0.';
        }

        if (
            !Number.isInteger(numericDuration) ||
            numericDuration < 5 ||
            numericDuration > 240
        ) {
            nextErrors.durationMinutes = 'La duración debe ser entre 5 y 240 minutos.';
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
            price: Number(price),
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
            <div className="service-modal">
                <div className="service-modal__header">
                    <div>
                        <h2 id="service-modal-title" className="service-modal__title">
                            {initialService ? 'Editar servicio' : 'Nuevo servicio'}
                        </h2>
                        <p className="service-modal__subtitle">
                            Define tarifa en RD$ y duración real para calcular disponibilidad.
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
                            id="service-name"
                            type="text"
                            className="service-field__input"
                            placeholder="Ej. Adultos, Adolescentes, Niños, Barba, Cejas..."
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            autoFocus
                        />
                        {errors.name && <p className="service-field__error">{errors.name}</p>}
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
                                step="1"
                                inputMode="numeric"
                                className="service-field__input"
                                placeholder="Ej. 350"
                                value={price}
                                onChange={(event) => setPrice(event.target.value)}
                            />
                            {errors.price && <p className="service-field__error">{errors.price}</p>}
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
                                className="service-field__input"
                                value={durationMinutes}
                                onChange={(event) => setDurationMinutes(event.target.value)}
                            />
                            {errors.durationMinutes && (
                                <p className="service-field__error">{errors.durationMinutes}</p>
                            )}
                        </div>
                    </div>

                    <div className="service-field">
                        <span className="service-field__label">Accesos rápidos de duración</span>
                        <div className="service-field__presets">
                            {DURATION_PRESETS.map((minutes) => (
                                <button
                                    key={minutes}
                                    type="button"
                                    className={`service-field__preset-btn ${Number(durationMinutes) === minutes
                                            ? 'service-field__preset-btn--selected'
                                            : ''
                                        }`}
                                    onClick={() => setDurationMinutes(String(minutes))}
                                >
                                    {minutes} min
                                </button>
                            ))}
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