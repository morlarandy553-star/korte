import { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../constants/routes';
import { KorteContext } from '../../context/korteContextStore';
import { useAppointmentNotifications } from '../../hooks/useAppointmentNotifications';
import './NotificationCenter.css';

export function NotificationCenter() {
  const korte = useContext(KorteContext);
  const [open, setOpen] = useState(false);

  const {
    notifications,
    unreadCount,
    activeToast,
    dismissToast,
    markAllAsRead,
    markAsRead,
    soundEnabled,
    toggleSound,
    browserPermission,
    requestBrowserPermission,
  } = useAppointmentNotifications({
    businessId: korte?.businessId ?? null,
    timeZone: korte?.shop?.timeZone,
    onRefresh: korte?.refreshAppointments,
  });

  return (
    <div className="notif-center">
      <div className="notif-center__bar">
        <button
          type="button"
          className="notif-bell-btn"
          aria-label={unreadCount > 0 ? `Notificaciones (${unreadCount} sin leer)` : 'Notificaciones'}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {unreadCount > 0 && <span className="notif-bell-btn__badge">{unreadCount}</span>}
        </button>
      </div>

      {open && (
        <section className="notif-popover" role="region" aria-label="Centro de notificaciones">
          <div className="notif-popover__header">
            <strong>Notificaciones</strong>
            {unreadCount > 0 && (
              <button type="button" className="notif-link-btn" onClick={markAllAsRead}>
                Marcar todas como leídas
              </button>
            )}
          </div>

          <div className="notif-popover__controls">
            <button
              type="button"
              className="ui-button"
              aria-pressed={soundEnabled}
              onClick={toggleSound}
            >
              Sonido: {soundEnabled ? 'ON' : 'OFF'}
            </button>
            {browserPermission !== 'unsupported' && browserPermission !== 'granted' && (
              <button
                type="button"
                className="ui-button"
                onClick={requestBrowserPermission}
              >
                Activar alertas del navegador
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="notif-popover__empty">Sin alertas recientes.</p>
          ) : (
            <ul className="notif-list">
              {notifications.map((item) => (
                <li
                  key={item.id}
                  className={`notif-list__item ${item.read ? '' : 'notif-list__item--unread'}`}
                >
                  <div className="notif-list__meta">
                    <strong>{item.title}</strong>
                    <span>{item.clientName} · {item.serviceName}</span>
                    <span>{item.timeLabel || item.status}</span>
                  </div>
                  <div className="notif-list__links">
                    {item.appointmentId ? (
                      <Link
                        to={`/citas/verificar/${item.appointmentId}`}
                        className="notif-link-btn"
                        onClick={() => {
                          markAsRead(item.id);
                          setOpen(false);
                        }}
                      >
                        Verificar
                      </Link>
                    ) : (
                      <Link
                        to={ROUTES.CITAS}
                        className="notif-link-btn"
                        onClick={() => {
                          markAsRead(item.id);
                          setOpen(false);
                        }}
                      >
                        Ver citas
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {activeToast && (
        <div className="notif-toast" role="status" aria-live="polite">
          <div>
            <strong>{activeToast.title}</strong>
            <p>{activeToast.clientName} · {activeToast.serviceName} ({activeToast.timeLabel || activeToast.status})</p>
          </div>
          <div className="notif-toast__actions">
            {activeToast.appointmentId && (
              <Link
                to={`/citas/verificar/${activeToast.appointmentId}`}
                className="notif-link-btn"
                onClick={dismissToast}
              >
                Ver
              </Link>
            )}
            <button type="button" className="notif-link-btn" aria-label="Cerrar alerta" onClick={dismissToast}>
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
