import { useEffect, useState } from 'react';
import { buildBookingCalendar } from '../../utils/bookingCalendar';
import { buildVerificationUrl, formatBookingCode } from '../../utils/bookingCode';
import { BUSINESS_TIME_LABEL, formatCivilDate } from '../../utils/businessTime';
import { formatCents } from '../../utils/bookingPayment';
import './BookingDigitalTicket.css';

function formatPriceRD(amount) {
  return `RD$ ${formatCents(Math.round(Number(amount || 0) * 100))}`;
}

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BookingDigitalTicket({ appointment, shopName, address, barberName }) {
  const [qrData, setQrData] = useState(null);
  const [calendarError, setCalendarError] = useState('');

  const bookingCode = formatBookingCode(appointment);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const verificationUrl = buildVerificationUrl(origin, appointment?.id);

  useEffect(() => {
    let active = true;
    async function generateQr() {
      if (!appointment?.id) return;
      try {
        const { default: QRCode } = await import('qrcode');
        const svg = await QRCode.toString(verificationUrl, {
          type: 'svg',
          width: 196,
          margin: 2,
        });
        const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        if (active) setQrData({ src, svg });
      } catch {
        if (active) setQrData({ error: true });
      }
    }
    generateQr();
    return () => {
      active = false;
    };
  }, [appointment?.id, verificationUrl]);

  if (!appointment?.id) return null;

  const readableDate = formatCivilDate(appointment.date, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const whatsappSummary = encodeURIComponent(
    `Mi pase de reserva en ${shopName}:\n`
    + `• Código: ${bookingCode}\n`
    + `• Servicio: ${appointment.serviceName}\n`
    + (barberName ? `• Barbero: ${barberName}\n` : '')
    + `• Fecha: ${readableDate}\n`
    + `• Hora: ${appointment.startTime} (${BUSINESS_TIME_LABEL})\n`
    + `• Total: ${formatPriceRD(appointment.price)}\n`
    + `• Verificación: ${verificationUrl}`,
  );

  function handleDownloadPass() {
    const innerQrMatch = qrData?.svg ? qrData.svg.match(/<svg[^>]*viewBox="([^"]+)"[^>]*>([\s\S]*?)<\/svg>/i) : null;
    const qrViewBox = innerQrMatch?.[1] || '0 0 33 33';
    const qrInner = innerQrMatch?.[2] || '';

    const passSvg = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="520" viewBox="0 0 420 520">',
      '<rect width="420" height="520" rx="20" fill="#141416"/>',
      '<rect x="16" y="16" width="388" height="488" rx="14" fill="#1d1d21" stroke="#2f2f37"/>',
      `<text x="36" y="56" fill="#d4af37" font-family="system-ui, sans-serif" font-size="14" font-weight="700">${escapeXml(shopName)}</text>`,
      `<text x="36" y="92" fill="#ffffff" font-family="ui-monospace, monospace" font-size="30" font-weight="700">${escapeXml(bookingCode)}</text>`,
      `<text x="36" y="124" fill="#e5e7eb" font-family="system-ui, sans-serif" font-size="16" font-weight="600">${escapeXml(appointment.serviceName)}</text>`,
      `<text x="36" y="150" fill="#a1a1aa" font-family="system-ui, sans-serif" font-size="14">${escapeXml(readableDate)} · ${escapeXml(appointment.startTime)}</text>`,
      barberName
        ? `<text x="36" y="174" fill="#a1a1aa" font-family="system-ui, sans-serif" font-size="14">Barbero: ${escapeXml(barberName)}</text>`
        : '',
      `<text x="36" y="198" fill="#ffffff" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Total: ${escapeXml(formatPriceRD(appointment.price))}</text>`,
      `<text x="36" y="222" fill="#a1a1aa" font-family="system-ui, sans-serif" font-size="13">Cliente: ${escapeXml(appointment.clientName)}</text>`,
      '<rect x="105" y="246" width="210" height="210" rx="12" fill="#ffffff"/>',
      qrInner ? `<svg x="115" y="256" width="190" height="190" viewBox="${escapeXml(qrViewBox)}">${qrInner}</svg>` : '',
      '<text x="210" y="482" text-anchor="middle" fill="#a1a1aa" font-family="system-ui, sans-serif" font-size="12">Presenta este QR al llegar a la barbería</text>',
      '</svg>',
    ].join('');

    downloadBlob(new Blob([passSvg], { type: 'image/svg+xml;charset=utf-8' }), `pase-${bookingCode.toLowerCase()}.svg`);
  }

  async function handleDownloadCalendar() {
    setCalendarError('');
    try {
      const serviceWithBarber = barberName
        ? `${appointment.serviceName} (${barberName})`
        : appointment.serviceName;
      const ics = await buildBookingCalendar({
        shopName,
        address,
        appointments: [{ ...appointment, serviceName: serviceWithBarber }],
      });
      if (!ics) {
        setCalendarError('No se pudo generar el archivo de calendario para esta cita.');
        return;
      }
      downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `cita-${bookingCode.toLowerCase()}.ics`);
    } catch {
      setCalendarError('No se pudo descargar el archivo de calendario.');
    }
  }

  return (
    <section className="ticket-card" aria-label="Ticket digital de reserva">
      <div className="ticket-card__header">
        <div>
          <span className="ticket-card__eyebrow">Pase de reserva verificable</span>
          <strong className="ticket-card__code" data-testid="booking-short-code">{bookingCode}</strong>
        </div>
        {barberName && <span className="ticket-card__barber">Barbero: {barberName}</span>}
      </div>

      <div className="ticket-card__qr-wrap">
        {!qrData && <p role="status" className="ticket-card__hint">Generando QR…</p>}
        {qrData?.error && <p className="ticket-card__hint">Código de verificación: {bookingCode}</p>}
        {qrData?.src && (
          <img
            src={qrData.src}
            alt={`Código QR verificable de la cita ${bookingCode}`}
            className="ticket-card__qr"
            width={176}
            height={176}
          />
        )}
        <p className="ticket-card__hint">Muestra este QR al llegar para validar tu turno al instante.</p>
      </div>

      <div className="ticket-card__actions">
        <button
          type="button"
          className="reservar-btn reservar-btn--secondary"
          onClick={handleDownloadPass}
        >
          Guardar / Descargar pase
        </button>
        <button
          type="button"
          className="reservar-btn reservar-btn--secondary"
          onClick={handleDownloadCalendar}
        >
          Agregar al calendario
        </button>
        <a
          href={`https://wa.me/?text=${whatsappSummary}`}
          target="_blank"
          rel="noopener noreferrer"
          className="reservar-btn reservar-btn--secondary"
        >
          Enviar a mi WhatsApp
        </a>
      </div>
      {calendarError && <p className="reservar-error" role="alert">{calendarError}</p>}
    </section>
  );
}
