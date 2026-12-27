import { useState } from 'react';
import { BookingQr } from './BookingQr';
import { buildBookingUrl } from '../../constants/routes';
import { isSupabaseConfigured } from '../../lib/supabase/client';
import { validateShopSlug } from '../../utils/shopProfile';
import {
    BOOKING_MESSAGE_MAX_LENGTH,
    DEFAULT_BOOKING_MESSAGE,
    buildBookingShareMessage,
    buildBookingWhatsappUrl,
} from '../../utils/bookingShare';

export function BookingSharePanel({ slug }) {
    const [introduction, setIntroduction] = useState(DEFAULT_BOOKING_MESSAGE);
    const [copying, setCopying] = useState(false);
    const [copyResult, setCopyResult] = useState(null);
    const [showQr, setShowQr] = useState(false);
    const bookingUrl = buildBookingUrl(window.location.origin, slug);
    const message = buildBookingShareMessage(bookingUrl, introduction);
    const hasSavedSlug = validateShopSlug(slug, { required: true }).valid;
    const isRemoteEnvironment = isSupabaseConfigured && import.meta.env.MODE !== 'test';
    const shareBlocked = isRemoteEnvironment && !hasSavedSlug;
    const currentCopy = copyResult?.value === (copyResult?.kind === 'link' ? bookingUrl : message)
        ? copyResult
        : null;

    async function copy(kind, value) {
        setCopying(true);
        setCopyResult(null);
        try {
            await navigator.clipboard.writeText(value);
            setCopyResult({ kind, value, ok: true });
        } catch {
            setCopyResult({ kind, value, ok: false });
        } finally {
            setCopying(false);
        }
    }

    return (
        <section className="config-card" aria-labelledby="config-link-heading">
            <h2 id="config-link-heading" className="config-card__title">Enlace de reservas</h2>
            {shareBlocked ? (
                <p className="config-alert" role="alert">
                    Aún no has guardado un identificador público (slug). Guárdalo en el formulario de Perfil público para activar tu enlace de reservas.
                </p>
            ) : (
                <>
                    <code className="config-url-box">{bookingUrl}</code>
                    {!hasSavedSlug && (
                        <p className="config-field__hint">
                            Guarda un identificador público para personalizar el enlace. Ahora se usa la ruta compatible /reservar.
                        </p>
                    )}
                </>
            )}
            <p className="config-field__hint">
                En localhost, el enlace solo abre en el dispositivo que ejecuta Korte. Una dirección de red local requiere acceso a esa red.
                En el modo local, el perfil y la agenda se guardan en este navegador y no se comparten con otros dispositivos.
            </p>
            <div className="config-card__actions">
                <button type="button" className="config-btn config-btn--secondary" disabled={copying || shareBlocked} onClick={() => copy('link', bookingUrl)}>
                    Copiar enlace público
                </button>
                {!shareBlocked && (
                    <a href={bookingUrl} target="_blank" rel="noopener noreferrer" className="config-btn config-btn--secondary config-btn--link">
                        Ver perfil público
                    </a>
                )}
            </div>
            <div className="config-field">
                <label htmlFor="booking-share-message" className="config-field__label">Mensaje de reservas</label>
                <textarea
                    id="booking-share-message"
                    className="config-field__textarea"
                    rows={2}
                    maxLength={BOOKING_MESSAGE_MAX_LENGTH}
                    aria-describedby="booking-share-message-hint"
                    value={introduction}
                    onChange={(event) => {
                        setIntroduction(event.target.value);
                        setCopyResult(null);
                    }}
                />
                <span id="booking-share-message-hint" className="config-field__hint">
                    El enlace público se añade al final. Si dejas el campo vacío, se usa el saludo predeterminado.
                </span>
            </div>
            <div className="config-card__actions">
                <button type="button" className="config-btn config-btn--secondary" disabled={copying} onClick={() => copy('message', message)}>
                    Copiar mensaje
                </button>
                <a href={buildBookingWhatsappUrl(message)} target="_blank" rel="noopener noreferrer" className="config-btn config-btn--secondary config-btn--link">
                    Compartir por WhatsApp
                </a>
            </div>
            {currentCopy?.ok && (
                <p className="config-feedback" role="status">{currentCopy.kind === 'link' ? 'Enlace público copiado.' : 'Mensaje copiado.'}</p>
            )}
            {currentCopy && !currentCopy.ok && (
                <div className="config-field">
                    <p className="config-alert" role="alert">
                        {currentCopy.kind === 'link'
                            ? 'No se pudo copiar el enlace. Selecciona el enlace público y cópialo manualmente.'
                            : 'No se pudo copiar el mensaje. Selecciona el mensaje completo y cópialo manualmente.'}
                    </p>
                    {currentCopy.kind === 'message' ? (
                        <textarea
                            className="config-field__textarea"
                            aria-label="Mensaje completo"
                            rows={3}
                            readOnly
                            value={message}
                            onFocus={(event) => event.target.select()}
                        />
                    ) : (
                        <input
                            className="config-field__input"
                            aria-label="Enlace público"
                            readOnly
                            value={bookingUrl}
                            onFocus={(event) => event.target.select()}
                        />
                    )}
                </div>
            )}
            <div className="config-card__actions">
                <button
                    type="button"
                    className="config-btn config-btn--secondary"
                    aria-expanded={showQr}
                    aria-controls="booking-share-qr"
                    onClick={() => setShowQr(!showQr)}
                >
                    {showQr ? 'Ocultar código QR' : 'Mostrar código QR'}
                </button>
            </div>
            <div id="booking-share-qr" hidden={!showQr}>
                {showQr && <BookingQr key={bookingUrl} bookingUrl={bookingUrl} />}
            </div>
        </section>
    );
}
