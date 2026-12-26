import { useState } from 'react';
import { findClientsByPhone, personNameKey, validateClientDetails } from '../../utils/clientIdentity';
import { formatPhoneForDisplay } from '../../utils/phone';

export function AppointmentClientLink({ appointment, clients, onLink, onClose, repair = false }) {
    const [clientId, setClientId] = useState('');
    const [error, setError] = useState('');
    const matches = findClientsByPhone(clients, appointment.clientPhone);
    const otherClients = Array.isArray(clients) ? clients.filter((client) => client?.id && !matches.includes(client)) : [];
    const duplicate = matches.some((client) => personNameKey(client.name) === personNameKey(appointment.clientName));
    const canCreate = validateClientDetails({
        name: appointment.clientName, phone: appointment.clientPhone, contactName: appointment.contactName,
    }).valid;

    function link(selection) {
        const result = onLink(appointment.id, selection);
        if (result.ok) onClose();
        else setError(result.error || 'No se pudo vincular el cliente.');
    }

    function option(client) {
        return <option key={client.id} value={client.id}>
            {client.name} · {formatPhoneForDisplay(client.phone)}
            {client.contactName && ` · Contacto: ${client.contactName}`}
            {client.lastVisit && ` · Última visita: ${client.lastVisit}`}
        </option>;
    }

    return (
        <form className="appointment-field" onSubmit={(event) => {
            event.preventDefault();
            link({ clientId });
        }}>
            <label className="appointment-field">
                Vincular con una ficha existente
                <select className="appointment-field__input" value={clientId} onChange={(event) => setClientId(event.target.value)}>
                    <option value="">Selecciona al cliente</option>
                    {matches.length > 0 && <optgroup label="Fichas con este teléfono">{matches.map(option)}</optgroup>}
                    {otherClients.length > 0 && <optgroup label="Otras fichas">{otherClients.map(option)}</optgroup>}
                </select>
            </label>
            {duplicate && <p className="appointment-field__hint">Posible duplicado: ya existe una ficha con este nombre y teléfono.</p>}
            {!canCreate && <p className="appointment-field__hint">Para crear una ficha con estos datos se requiere un nombre y teléfono válidos.</p>}
            {error && <p role="alert" className="appointment-field__error">{error}</p>}
            <div className="appointment-card__actions">
                <button type="submit" className="appointment-card__btn appointment-card__btn--primary" disabled={!clientId}>{repair ? 'Confirmar corrección' : 'Vincular cliente'}</button>
                {!repair && <button type="button" className="appointment-card__btn" disabled={!canCreate} onClick={() => link({ createNewClient: true })}>
                    Crear otra ficha y vincular
                </button>}
                <button type="button" className="appointment-card__btn" onClick={onClose}>Cerrar vinculación</button>
            </div>
        </form>
    );
}
