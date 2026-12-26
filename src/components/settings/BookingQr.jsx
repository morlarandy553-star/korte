import { useEffect, useState } from 'react';

export function BookingQr({ bookingUrl }) {
    const [result, setResult] = useState(null);

    useEffect(() => {
        let active = true;

        async function generate() {
            try {
                const { default: QRCode } = await import('qrcode');
                const svg = await QRCode.toString(bookingUrl, { type: 'svg', width: 256, margin: 4 });
                if (active) setResult({ src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
            } catch {
                if (active) setResult({ error: true });
            }
        }

        generate();
        return () => { active = false; };
    }, [bookingUrl]);

    return (
        <div className="config-field">
            <h3 className="config-field__label">Código QR de reservas</h3>
            {!result && <p role="status" className="config-field__hint">Generando código QR…</p>}
            {result?.error && <p role="alert" className="config-alert">No se pudo generar el código QR. Puedes compartir el enlace público.</p>}
            {result?.src && (
                <>
                    <img className="config-booking-qr" src={result.src} width={256} height={256} alt="Código QR del enlace público de reservas" />
                    <div className="config-card__actions">
                        <a className="config-btn config-btn--secondary config-btn--link" href={result.src} download="korte-reservas.svg">
                            Descargar código QR
                        </a>
                    </div>
                </>
            )}
        </div>
    );
}
