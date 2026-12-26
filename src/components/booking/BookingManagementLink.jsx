import { useState } from 'react';
import { ROUTES } from '../../constants/routes';

export function BookingManagementLink({ token }) {
    const [copyStatus, setCopyStatus] = useState('');
    if (!token) return null;
    const path = `${ROUTES.GESTIONAR_RESERVA}#${token}`;
    const url = new URL(path, window.location.origin).href;

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(url);
            setCopyStatus('copied');
        } catch {
            setCopyStatus('manual');
        }
    }

    return (
        <section className="reservar-card" aria-label="Gestión de la reserva">
            <p className="reservar-card__note">Guarda este enlace para consultar o gestionar tu reserva en este navegador.</p>
            <div className="reservar-receipt-actions">
                <a href={path} className="reservar-btn reservar-btn--primary">Gestionar mi reserva</a>
                <button type="button" className="reservar-btn reservar-btn--secondary" onClick={copyLink}>Copiar enlace de gestión</button>
            </div>
            {copyStatus === 'manual' && <input className="reservar-date-input" aria-label="Enlace de gestión" type="text" readOnly value={url} onFocus={(event) => event.target.select()} />}
            {copyStatus && <p role="status">{copyStatus === 'copied' ? 'Enlace copiado.' : 'Selecciona y copia el enlace.'}</p>}
        </section>
    );
}
