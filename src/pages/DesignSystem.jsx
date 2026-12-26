import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AppIcon } from '../components/icons/AppIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ROUTES } from '../constants/routes';
import { useTheme } from '../hooks/useTheme';
import '../components/ui/primitives.css';
import './DesignSystem.css';

const STATUSES = [
  ['confirmed', 'check', 'Confirmada'],
  ['completed', 'check', 'Completada'],
  ['cancelled', 'close', 'Cancelada'],
  ['unavailable', 'pause', 'Descanso'],
  ['unavailable', 'lock', 'Bloqueo'],
  ['payment-pending', 'schedule', 'Pago pendiente'],
  ['payment-verified', 'check', 'Pago verificado'],
  ['request-pending', 'schedule', 'Solicitud pendiente (futuro)'],
];

const SURFACES = [
  ['Fondo', '--ui-canvas'],
  ['Superficie', '--ui-surface'],
  ['Elevada', '--ui-raised'],
  ['Oliva', '--ui-brand', '--ui-on-brand'],
  ['Oliva suave', '--ui-brand-soft', '--ui-brand'],
];

const TYPES = [
  ['Página', 'Agenda de hoy', '--ui-text-title'],
  ['Sección', 'Próximas citas', '--ui-text-section'],
  ['Cuerpo', 'Corte clásico y perfilado', '--ui-text-body'],
  ['Etiqueta', 'Hora de la cita', '--ui-text-label'],
  ['Ayuda', 'Duración en minutos', '--ui-text-note'],
];

const SPACING_STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12];

const EXAMPLE_ACTIONS = [
  ['primary', 'Guardar', 'Ejemplo guardado.'],
  ['secondary', 'Vista previa', 'Vista previa seleccionada.'],
  ['quiet', 'Limpiar', 'Ejemplo limpiado.'],
  ['danger', 'Eliminar', 'Ejemplo eliminado.'],
];

function FormSamples() {
  const [emailInvalid, setEmailInvalid] = useState(true);

  return (
    <>
      <div className="ds-columns">
        <label className="ui-field">
          <span className="ui-field__label">Nombre del servicio</span>
          <input className="ui-input" defaultValue="Corte clásico" />
        </label>
        <label className="ui-field">
          <span className="ui-field__label">Duración</span>
          <select className="ui-input" defaultValue="30" aria-describedby="ds-duration-hint">
            <option value="30">30 minutos</option>
            <option value="45">45 minutos</option>
          </select>
          <span id="ds-duration-hint" className="ui-field__hint">Incluye el tiempo de atención.</span>
        </label>
        <label className="ui-field">
          <span className="ui-field__label">Correo de ejemplo</span>
          <input type="email" className="ui-input" defaultValue="ana@" aria-invalid={emailInvalid}
            aria-describedby={emailInvalid ? 'ds-email-error' : undefined}
            onChange={(event) => setEmailInvalid(event.target.validity.typeMismatch)} />
          {emailInvalid && <span id="ds-email-error" className="ui-field__error">Introduce un correo válido.</span>}
        </label>
        <label className="ui-field">
          <span className="ui-field__label">Moneda</span>
          <input className="ui-input" value="Peso dominicano (RD$)" disabled />
        </label>
        <label className="ui-field">
          <span className="ui-field__label">Descripción</span>
          <textarea className="ui-input" rows={2} placeholder="Añade un detalle del servicio" />
        </label>
      </div>
      <hr className="ui-divider" />
      <div className="ds-columns">
        <fieldset className="ui-options">
          <legend className="ui-options__legend">Preferencias de ejemplo</legend>
          <label className="ui-option"><input type="checkbox" defaultChecked /> Mostrar duración</label>
          <label className="ui-option"><input type="checkbox" disabled /> Opción deshabilitada</label>
          <label className="ui-option"><input className="ui-switch" type="checkbox" role="switch" /> Mostrar descripción</label>
        </fieldset>
        <fieldset className="ui-options">
          <legend className="ui-options__legend">Vista de ejemplo</legend>
          <label className="ui-option"><input type="radio" name="ds-view" defaultChecked /> Día</label>
          <label className="ui-option"><input type="radio" name="ds-view" /> Semana</label>
        </fieldset>
      </div>
    </>
  );
}

export default function DesignSystem() {
  const { resolvedTheme } = useTheme();
  const [preview, setPreview] = useState('panel');
  const [actionNotice, setActionNotice] = useState('');

  return (
    <main className="ds-page" data-theme={preview === 'panel' ? resolvedTheme : preview}>
      <div className="ds-content">
        <div className="ds-header">
          <Link className="ui-button ui-button--quiet" to={ROUTES.INICIO}>Volver al panel</Link>
          <PageHeader
            title="Sistema de diseño de Korte"
            description="Vista de desarrollo. Los controles de muestra funcionan sin guardar datos."
            actions={
              <label className="ui-field ds-theme">
                <span className="ui-field__label">Tema de la vista previa</span>
                <select className="ui-input" value={preview} onChange={(event) => setPreview(event.target.value)}>
                  <option value="panel">Seguir el panel</option>
                  <option value="light">Claro</option>
                  <option value="dark">Oscuro</option>
                </select>
              </label>
            }
          />
        </div>

        <section className="ds-section" aria-labelledby="ds-foundations">
          <h2 id="ds-foundations">Fundamentos</h2>
          <ul className="ds-swatches" aria-label="Paleta de superficies">
            {SURFACES.map(([label, background, foreground]) => (
              <li key={background} className={background === '--ui-raised' ? 'ds-swatch ui-surface--raised' : 'ds-swatch'}
                style={{ backgroundColor: `var(${background})`, color: foreground && `var(${foreground})` }}>
                <strong>{label}</strong>
                <code>{background}</code>
              </li>
            ))}
          </ul>
          <div className="ds-columns">
            <dl className="ds-types">
              {TYPES.map(([label, sample, size]) => (
                <div key={size}>
                  <dt>{label}</dt>
                  <dd style={{ fontSize: `var(${size})` }}>{sample}</dd>
                </div>
              ))}
            </dl>
            <div className="ds-scale">
              <dl className="ds-spacing" aria-label="Escala de espaciado en píxeles">
                {SPACING_STEPS.map((step) => (
                  <div key={step}>
                    <dt>{step * 4} px</dt>
                    <dd aria-hidden="true" style={{ inlineSize: `var(--space-${step})` }} />
                  </div>
                ))}
              </dl>
              <p className="ui-field__hint">Radio de control 6 px · Superficie 12 px · Objetivo táctil 44 px</p>
            </div>
          </div>
        </section>

        <section className="ds-section" aria-labelledby="ds-buttons">
          <h2 id="ds-buttons">Acciones</h2>
          <div className="ds-row">
            {EXAMPLE_ACTIONS.map(([variant, label, notice]) => (
              <button key={variant} type="button" className={`ui-button ui-button--${variant}`}
                onClick={() => setActionNotice(notice)}>{label}</button>
            ))}
            <button type="button" className="ui-button ui-button--primary" disabled>Deshabilitado</button>
          </div>
          <p className="ui-field__hint" role="status">{actionNotice}</p>
        </section>

        <section className="ds-section" aria-labelledby="ds-forms">
          <h2 id="ds-forms">Formularios</h2>
          <FormSamples />
        </section>

        <section className="ds-section" aria-labelledby="ds-states">
          <h2 id="ds-states">Estados</h2>
          <ul className="ds-row ds-badges">
            {STATUSES.map(([tone, icon, label]) => (
              <li key={label}><span className="ui-badge" data-tone={tone}><AppIcon name={icon} size={16} />{label}</span></li>
            ))}
          </ul>
          <div className="ds-columns">
            <p className="ui-alert" data-tone="info"><AppIcon name="alert" />La jornada se muestra en hora de Santo Domingo.</p>
            <p className="ui-alert" data-tone="success"><AppIcon name="check" />Cambios guardados.</p>
            <p className="ui-alert" data-tone="warning"><AppIcon name="schedule" />El pago sigue pendiente de verificación.</p>
            <p className="ui-alert" data-tone="error"><AppIcon name="alert" />No se pudo guardar. Revisa los campos marcados.</p>
          </div>
        </section>

        <section className="ds-section" aria-labelledby="ds-content">
          <h2 id="ds-content">Listas y contenido</h2>
          <div className="ds-columns">
            <div className="ui-surface ds-sample">
              <h3 id="ds-agenda-sample" tabIndex={-1}>Agenda de ejemplo</h3>
              <ul className="ui-list">
                <li><span><time dateTime="09:00" className="tabular-nums">09:00</time> · Corte clásico</span>
                  <span className="ui-badge" data-tone="confirmed"><AppIcon name="check" size={16} />Confirmada</span></li>
                <li><span><time dateTime="10:00" className="tabular-nums">10:00</time> · Descanso</span>
                  <span className="ui-badge" data-tone="unavailable"><AppIcon name="pause" size={16} />No reservable</span></li>
              </ul>
              <div className="ui-loading" role="status">
                <span className="ui-loading__indicator" aria-hidden="true" />Cargando más horarios de ejemplo…
              </div>
            </div>
            <EmptyState className="ui-empty-state" icon="calendar" headingLevel={3}
              title="Aún no hay citas" description="Las citas confirmadas aparecerán en la agenda."
              actionLabel="Ver ejemplo de agenda" action={() => document.getElementById('ds-agenda-sample')?.focus()} />
          </div>
        </section>
      </div>
    </main>
  );
}
