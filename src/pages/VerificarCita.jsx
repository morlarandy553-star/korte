import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';
import { ROUTES } from '../constants/routes';
import { useKorte } from '../context/useKorte';
import { verifyAppointmentInDb } from '../lib/supabase/adminApi';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { formatCents } from '../utils/bookingPayment';
import { formatBookingCode } from '../utils/bookingCode';
import { BUSINESS_TIME_LABEL, formatCivilDate } from '../utils/businessTime';
import { calculateAppointmentBalance } from '../utils/financeUtils';
import './VerificarCita.css';

function formatPriceRD(amount) {
  return `RD$ ${formatCents(Math.round(Number(amount || 0) * 100))}`;
}

const isRemoteMode = isSupabaseConfigured && import.meta.env.MODE !== 'test';

function resolveStatusBanner(appointment) {
  if (!appointment) {
    return {
      tone: 'invalid',
      title: 'NO ENCONTRADA / INVÁLIDA',
      subtitle: 'Esta reserva no existe en tu negocio. Puede ser una captura falsa o pertenecer a otra barbería.',
    };
  }
  if (appointment.status === 'completed') {
    return {
      tone: 'used',
      title: 'YA COMPLETADA / USADA',
      subtitle: 'Este pase ya fue utilizado y la cita figura como completada.',
    };
  }
  if (appointment.status === 'cancelled' || appointment.status === 'no_show') {
    return {
      tone: 'invalid',
      title: appointment.status === 'no_show' ? 'CANCELADA / NO-SHOW' : 'CANCELADA / INVÁLIDA',
      subtitle: 'Esta cita fue cancelada o marcada como inasistencia y ya no es válida.',
    };
  }
  return {
    tone: 'valid',
    title: 'VÁLIDA / CONFIRMADA',
    subtitle: 'Turno vigente y confirmado en tu agenda.',
  };
}

export function VerificarCita() {
  const { id } = useParams();
  const {
    businessId,
    appointments = [],
    staff = [],
    payments = [],
    shop,
    changeAppointmentStatus,
    isLoadingWorkspace,
  } = useKorte();

  const [remoteResult, setRemoteResult] = useState({ loadedFor: '', appointment: null, error: '' });
  const [actionError, setActionError] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const normalizedParam = typeof id === 'string' ? id.trim() : '';
  const queryKey = `${businessId || ''}:${normalizedParam}`;

  useEffect(() => {
    if (!isRemoteMode || !businessId || !normalizedParam) return undefined;
    let active = true;

    verifyAppointmentInDb(businessId, normalizedParam, shop?.timeZone).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setRemoteResult({
          loadedFor: queryKey,
          appointment: null,
          error: res.code === 'NOT_FOUND' ? '' : res.error || 'No se pudo verificar la cita.',
        });
        return;
      }
      setRemoteResult({ loadedFor: queryKey, appointment: res.appointment, error: '' });
    });

    return () => {
      active = false;
    };
  }, [businessId, normalizedParam, queryKey, shop?.timeZone]);

  const localMatch = appointments.find(
    (item) => item && (item.id === normalizedParam || formatBookingCode(item) === normalizedParam.toUpperCase()),
  ) || null;

  const isCheckingRemote = isRemoteMode && Boolean(businessId) && remoteResult.loadedFor !== queryKey;
  const appointment = isRemoteMode ? (remoteResult.appointment || localMatch) : localMatch;
  const banner = resolveStatusBanner(appointment);

  const barberName = appointment?.staffId
    ? staff.find((member) => member.id === appointment.staffId)?.displayName || 'Barbero asignado'
    : 'Barbero principal';

  const balance = appointment ? calculateAppointmentBalance(appointment, payments) : null;
  const paymentLabel = !balance
    ? ''
    : balance.isFullyPaid
      ? 'Pagada'
      : balance.paidCents > 0
        ? `Abonada (RD$ ${formatCents(balance.paidCents)} / Pendiente RD$ ${formatCents(balance.remainingCents)})`
        : 'Pendiente de cobro';

  async function handleMarkCompleted() {
    if (!appointment || !changeAppointmentStatus || isUpdating) return;
    setIsUpdating(true);
    setActionError('');
    try {
      const res = await changeAppointmentStatus(appointment.id, 'completed');
      if (!res?.ok) {
        setActionError(res?.error || 'No se pudo marcar la cita como completada.');
        return;
      }
      if (isRemoteMode) {
        setRemoteResult((prev) => ({
          ...prev,
          appointment: prev.appointment ? { ...prev.appointment, status: 'completed' } : prev.appointment,
        }));
      }
    } finally {
      setIsUpdating(false);
    }
  }

  return (
    <div className="verify-page">
      <PageHeader
        title="Verificación de reserva"
        actions={
          <Link to={ROUTES.CITAS} className="ui-button">
            Abrir en Reservas
          </Link>
        }
      />

      {isLoadingWorkspace || isCheckingRemote ? (
        <p role="status" className="verify-loading">Verificando pase en tiempo real…</p>
      ) : (
        <>
          <section className={`verify-banner verify-banner--${banner.tone}`} role="status">
            <strong className="verify-banner__title">{banner.title}</strong>
            <p className="verify-banner__subtitle">{remoteResult.error || banner.subtitle}</p>
          </section>

          {appointment && (
            <section className="verify-card" aria-label="Detalle de reserva verificada">
              <dl className="verify-details">
                <div>
                  <dt>Código</dt>
                  <dd>{formatBookingCode(appointment)}</dd>
                </div>
                <div>
                  <dt>Cliente</dt>
                  <dd>{appointment.clientName || 'Sin nombre'}{appointment.clientPhone ? ` · ${appointment.clientPhone}` : ''}</dd>
                </div>
                <div>
                  <dt>Servicio</dt>
                  <dd>{appointment.serviceName}</dd>
                </div>
                <div>
                  <dt>Barbero</dt>
                  <dd>{barberName}</dd>
                </div>
                <div>
                  <dt>Fecha y hora</dt>
                  <dd>
                    {formatCivilDate(appointment.date, { weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
                    {appointment.startTime} ({BUSINESS_TIME_LABEL})
                  </dd>
                </div>
                <div>
                  <dt>Total</dt>
                  <dd>{formatPriceRD(appointment.price)}</dd>
                </div>
                <div>
                  <dt>Estado de pago</dt>
                  <dd>{paymentLabel}</dd>
                </div>
              </dl>

              {actionError && <p className="verify-error" role="alert">{actionError}</p>}

              <div className="verify-actions">
                {appointment.status === 'confirmed' && (
                  <button
                    type="button"
                    className="ui-button ui-button--primary"
                    disabled={isUpdating}
                    onClick={handleMarkCompleted}
                  >
                    {isUpdating ? 'Guardando…' : 'Marcar como completada'}
                  </button>
                )}
                <Link to={ROUTES.CITAS} className="ui-button">
                  Ir a Reservas
                </Link>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
