import { useEffect, useState } from 'react';
import { buildWhatsappUrl, formatPhoneForDisplay } from '../../utils/phone';
import { formatCivilDate } from '../../utils/businessTime';
import './ClientCard.css';

function getVisitTier(visitsCount) {
    const count = Number(visitsCount || 0);
    if (count >= 3) {
        return { label: 'Frecuente', modifier: 'client-card__badge--frequent' };
    }
    if (count >= 1) {
        return { label: 'Regular', modifier: 'client-card__badge--regular' };
    }
    return { label: 'Nuevo', modifier: '' };
}

function formatLastVisit(dateISO, visitsCount) {
    const count = Number(visitsCount || 0);
    if (!dateISO) {
        return count > 0 ? 'Fecha no registrada' : 'Sin visitas';
    }
    return formatCivilDate(dateISO, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    }) || 'Fecha no registrada';
}

export function ClientCard({ client, onEdit, onDelete }) {
    const [confirmingDelete, setConfirmingDelete] = useState(false);

    useEffect(() => {
        if (!confirmingDelete) return undefined;
        const timer = window.setTimeout(() => setConfirmingDelete(false), 3000);
        return () => window.clearTimeout(timer);
    }, [confirmingDelete]);

    function handleDeleteClick() {
        if (!confirmingDelete) {
            setConfirmingDelete(true);
            return;
        }
        setConfirmingDelete(false);
        onDelete(client.id);
    }

    const whatsappUrl = buildWhatsappUrl(client.phone);
    const tier = getVisitTier(client.visitsCount);

    return (
        <article className="client-card">
            <div className="client-card__top">
                <div className="client-card__identity">
                    <h3 className="client-card__name">{client.name}</h3>
                    <p className="client-card__phone">{formatPhoneForDisplay(client.phone)}</p>
                    {client.contactName && <p className="client-card__phone">Contacto: {client.contactName}</p>}
                </div>

                <span className={`client-card__badge ${tier.modifier}`.trim()}>
                    {tier.label}
                </span>
            </div>

            <div className="client-card__metrics">
                <div className="client-card__metric">
                    <span className="client-card__metric-label">Visitas</span>
                    <span className="client-card__metric-value">
                        {client.visitsCount ?? 0}
                    </span>
                </div>

                <div className="client-card__metric">
                    <span className="client-card__metric-label">Última visita</span>
                    <span className="client-card__metric-value">
                        {formatLastVisit(client.lastVisit, client.visitsCount)}
                    </span>
                </div>
            </div>

            {client.notes && (
                <p className="client-card__notes">
                    <strong>Nota de corte:</strong> {client.notes}
                </p>
            )}

            <div className="client-card__actions">
                {whatsappUrl !== 'https://wa.me/' && <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="client-card__btn client-card__btn--whatsapp"
                >
                    WhatsApp
                </a>}

                <button
                    type="button"
                    className="client-card__btn"
                    onClick={() => onEdit(client)}
                >
                    Editar
                </button>

                <button
                    type="button"
                    className={`client-card__btn ${confirmingDelete
                        ? 'client-card__btn--confirming'
                        : 'client-card__btn--danger'
                        }`}
                    aria-label={
                        confirmingDelete
                            ? `Confirmar eliminación de ${client.name}`
                            : `Eliminar a ${client.name}`
                    }
                    onClick={handleDeleteClick}
                >
                    {confirmingDelete ? '¿Confirmar?' : 'Eliminar'}
                </button>
            </div>
        </article>
    );
}
