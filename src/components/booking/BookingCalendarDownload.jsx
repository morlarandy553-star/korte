import { useState } from 'react';
import { useKorte } from '../../context/useKorte';
import { isCalendarAppointment } from '../../utils/bookingCalendar';

export function BookingCalendarDownload({ token, booking }) {
    const { getPublicBookingManagement, exportPublicBookingCalendar } = useKorte();
    const [downloading, setDownloading] = useState(false);
    const [error, setError] = useState('');
    const current = booking ?? (token && getPublicBookingManagement?.(token));
    if (!current?.ok || !current.members.some(isCalendarAppointment)) return null;

    async function download() {
        setError('');
        setDownloading(true);
        try {
            const calendar = await exportPublicBookingCalendar(token);
            if (!calendar) {
                setError('Ya no hay citas disponibles para añadir al calendario.');
                return;
            }
            const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'korte-reserva.ics';
            document.body.append(link);
            try {
                link.click();
            } finally {
                link.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
        } catch {
            setError('No pudimos descargar el calendario. Inténtalo de nuevo.');
        } finally {
            setDownloading(false);
        }
    }

    return (
        <section className="reservar-card" aria-label="Calendario personal">
            <button type="button" className="reservar-btn reservar-btn--secondary" disabled={downloading} onClick={download}>
                Añadir a mi calendario
            </button>
            <p className="reservar-card__note">Las cancelaciones y reprogramaciones no actualizan automáticamente tu calendario personal.</p>
            {error && <p className="reservar-error" role="alert">{error}</p>}
        </section>
    );
}
