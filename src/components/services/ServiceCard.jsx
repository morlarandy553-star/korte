import { useEffect, useState } from 'react';
import './ServiceCard.css';

function formatPriceRD(amount) {
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        maximumFractionDigits: 0,
    }).format(amount);
}

export function ServiceCard({ service, onEdit, onToggleActive, onDelete }) {
    const [confirmDelete, setConfirmDelete] = useState(false);

    useEffect(() => {
        if (!confirmDelete) return undefined;

        const timer = window.setTimeout(() => {
            setConfirmDelete(false);
        }, 3000);

        return () => window.clearTimeout(timer);
    }, [confirmDelete]);

    function handleDeleteClick() {
        if (!confirmDelete) {
            setConfirmDelete(true);
            return;
        }
        onDelete(service.id);
    }

    return (
        <article
            className={`service-card ${!service.isActive ? 'service-card--inactive' : ''}`}
            aria-label={`Servicio ${service.name}`}
        >
            <div className="service-card__header">
                <div className="service-card__title-group">
                    <h3 className="service-card__title">{service.name}</h3>
                    {service.description && (
                        <p className="service-card__description">{service.description}</p>
                    )}
                </div>

                <span
                    className={`service-card__status ${service.isActive ? 'service-card__status--active' : 'service-card__status--inactive'
                        }`}
                >
                    {service.isActive ? 'Activo' : 'Inactivo'}
                </span>
            </div>

            <div className="service-card__meta">
                <div className="service-card__meta-item">
                    <span className="service-card__meta-label">Tarifa</span>
                    <span className="service-card__meta-value">{formatPriceRD(service.price)}</span>
                </div>

                <div className="service-card__meta-item">
                    <span className="service-card__meta-label">Duración</span>
                    <span className="service-card__meta-value">{service.durationMinutes} min</span>
                </div>
            </div>

            <div className="service-card__actions">
                <button
                    type="button"
                    className="service-card__btn"
                    onClick={() => onEdit(service)}
                >
                    Editar
                </button>

                <button
                    type="button"
                    className="service-card__btn"
                    onClick={() => onToggleActive(service.id)}
                >
                    {service.isActive ? 'Desactivar' : 'Activar'}
                </button>

                <button
                    type="button"
                    className={`service-card__btn service-card__btn--danger ${confirmDelete ? 'service-card__btn--confirming' : ''
                        }`}
                    onClick={handleDeleteClick}
                    aria-label={`Eliminar ${service.name}`}
                >
                    {confirmDelete ? '¿Confirmar?' : 'Eliminar'}
                </button>
            </div>
        </article>
    );
}
