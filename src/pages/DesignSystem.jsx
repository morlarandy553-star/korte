import { useTheme } from '../hooks/useTheme';
import './DesignSystem.css';

const THEME_LABELS = {
  light: 'Claro',
  dark: 'Oscuro',
  system: 'Sistema',
};

const SPACING_TOKENS = [
  { name: '--space-1', px: 4 },
  { name: '--space-2', px: 8 },
  { name: '--space-3', px: 12 },
  { name: '--space-4', px: 16 },
  { name: '--space-5', px: 20 },
  { name: '--space-6', px: 24 },
  { name: '--space-8', px: 32 },
  { name: '--space-10', px: 40 },
  { name: '--space-12', px: 48 },
];

const RADIUS_TOKENS = [
  { name: 'Pequeño', token: '--radius-sm', px: '6 px', modifier: 'sm' },
  { name: 'Controles', token: '--radius-control', px: '10 px', modifier: 'control' },
  { name: 'Tarjetas', token: '--radius-card', px: '14 px', modifier: 'card' },
  { name: 'Modales', token: '--radius-modal', px: '18 px', modifier: 'modal' },
];

export function DesignSystem() {
  const { theme, resolvedTheme } = useTheme();

  return (
    <div className="ds-page">
      <header className="ds-header">
        <div className="ds-header-meta">
          <span className="ds-tag ds-tag--accent">Fase 2 · Entrega 1</span>
          <span className="ds-tag">
            Preferencia: {THEME_LABELS[theme]}
          </span>
          <span className="ds-tag">
            Tema activo: {THEME_LABELS[resolvedTheme]}
          </span>
        </div>

        <h1 className="ds-page-title">Fundamentos del sistema de diseño</h1>
        <p className="ds-page-subtitle">
          Verificación técnica de tipografía Inter, jerarquías, superficies,
          contrastes semánticos, escala de espaciado y radios en los temas
          claro, oscuro y sistema.
        </p>
      </header>

      <section className="ds-section" aria-labelledby="section-typography">
        <div className="ds-section-head">
          <h2 id="section-typography" className="ds-section-title">
            Jerarquía tipográfica
          </h2>
          <span className="ds-section-note">Inter · 400, 500, 600, 700</span>
        </div>

        <div className="ds-type-list">
          <div className="ds-type-row">
            <span className="ds-type-label tabular-nums">
              Título de página · 24 px / 28 px
            </span>
            <p className="ds-type-sample--page">
              Arquitectura visual sobria y legible
            </p>
          </div>

          <div className="ds-type-row">
            <span className="ds-type-label tabular-nums">
              Título de sección · 18 px / 20 px
            </span>
            <p className="ds-type-sample--section">
              Jerarquía clara para navegación y módulos
            </p>
          </div>

          <div className="ds-type-row">
            <span className="ds-type-label tabular-nums">
              Título de tarjeta · 16 px
            </span>
            <p className="ds-type-sample--card">
              Contenedor funcional con borde de 1 px
            </p>
          </div>

          <div className="ds-type-row">
            <span className="ds-type-label tabular-nums">
              Texto normal · 14 px
            </span>
            <p className="ds-type-sample--body">
              Cuerpo base optimizado para lectura cómoda en móvil y escritorio.
            </p>
          </div>

          <div className="ds-type-row">
            <span className="ds-type-label tabular-nums">
              Texto secundario · 12 px
            </span>
            <p className="ds-type-sample--secondary">
              Metadatos técnicos, etiquetas de estado y ayudas contextuales.
            </p>
          </div>

          <div className="ds-type-row">
            <span className="ds-type-label tabular-nums">
              Números destacados · 28–32 px
            </span>
            <p className="ds-type-sample--kpi tabular-nums">
              04 · 08 · 16 · 24 · 48
            </p>
          </div>
        </div>
      </section>

      <section className="ds-section" aria-labelledby="section-surfaces">
        <div className="ds-section-head">
          <h2 id="section-surfaces" className="ds-section-title">
            Superficies, bordes y acento
          </h2>
          <span className="ds-section-note">data-theme=&quot;{resolvedTheme}&quot;</span>
        </div>

        <div className="ds-surface-grid">
          <div className="ds-surface-box ds-surface-box--bg">
            <span className="ds-surface-title">Fondo principal</span>
            <span className="ds-surface-meta">--color-bg</span>
          </div>

          <div className="ds-surface-box ds-surface-box--surface">
            <span className="ds-surface-title">Superficie base</span>
            <span className="ds-surface-meta">--color-surface</span>
          </div>

          <div className="ds-surface-box ds-surface-box--elevated">
            <span className="ds-surface-title">Superficie elevada</span>
            <span className="ds-surface-meta">--color-surface-elevated</span>
          </div>

          <div className="ds-surface-box ds-surface-box--accent">
            <span className="ds-surface-title">Acento principal</span>
            <span className="ds-surface-meta">--color-accent</span>
          </div>
        </div>
      </section>

      <section className="ds-section" aria-labelledby="section-semantic">
        <div className="ds-section-head">
          <h2 id="section-semantic" className="ds-section-title">
            Estados semánticos
          </h2>
          <span className="ds-section-note">Contraste adaptado por tema</span>
        </div>

        <div className="ds-status-grid">
          <div className="ds-status-item ds-status-item--success">
            <span className="ds-status-name">Éxito / Confirmada</span>
            <span className="ds-status-token">--color-success</span>
          </div>

          <div className="ds-status-item ds-status-item--warning">
            <span className="ds-status-name">Advertencia / Pendiente</span>
            <span className="ds-status-token">--color-warning</span>
          </div>

          <div className="ds-status-item ds-status-item--error">
            <span className="ds-status-name">Error / Crítico</span>
            <span className="ds-status-token">--color-error</span>
          </div>
        </div>
      </section>

      <section className="ds-section" aria-labelledby="section-scale">
        <div className="ds-section-head">
          <h2 id="section-scale" className="ds-section-title">
            Escala de espaciado y radios
          </h2>
          <span className="ds-section-note">Densidad equilibrada</span>
        </div>

        <div className="ds-scale-grid">
          <div className="ds-spacing-list" aria-label="Escala de espaciado">
            {SPACING_TOKENS.map((item) => (
              <div key={item.name} className="ds-spacing-row">
                <span className="ds-spacing-label tabular-nums">
                  {item.px} px
                </span>
                <div
                  className="ds-spacing-bar"
                  style={{ width: `min(${item.px * 4}px, 100%)` }}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>

          <div className="ds-radii-grid" aria-label="Radios de borde">
            {RADIUS_TOKENS.map((item) => (
              <div
                key={item.token}
                className={`ds-radius-sample ds-radius-sample--${item.modifier}`}
              >
                <span className="ds-radius-name">{item.name}</span>
                <span className="ds-radius-value tabular-nums">
                  {item.px} · {item.token}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
