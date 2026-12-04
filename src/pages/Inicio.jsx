import { Link } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { AppIcon } from '../components/icons/AppIcon';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './Inicio.css';

const SETUP_STEPS = [
    {
        step: '01',
        title: 'Crea tu catálogo de servicios',
        description: 'Registra los servicios que ofreces junto con su tarifa y duración estimada.',
        to: ROUTES.SERVICIOS,
        actionLabel: 'Ir a Servicios',
    },
    {
        step: '02',
        title: 'Define tus horarios de trabajo',
        description: 'Establece los días y bloques horarios en los que atenderás clientes.',
        to: ROUTES.HORARIOS,
        actionLabel: 'Ir a Horarios',
    },
    {
        step: '03',
        title: 'Prepara la gestión de tus citas',
        description: 'Revisa el espacio donde administrarás las reservas de tu barbería.',
        to: ROUTES.CITAS,
        actionLabel: 'Ir a Citas',
    },
];

const QUICK_ACTIONS = [
    {
        to: ROUTES.SERVICIOS,
        icon: 'services',
        title: 'Configurar servicios',
        description: 'Define cortes, precios y duración de cada servicio.',
    },
    {
        to: ROUTES.HORARIOS,
        icon: 'schedule',
        title: 'Establecer horarios',
        description: 'Configura tu jornada laboral, descansos y días libres.',
    },
    {
        to: ROUTES.CITAS,
        icon: 'appointments',
        title: 'Consultar citas',
        description: 'Administra reservas individuales y estados de atención.',
    },
    {
        to: ROUTES.CALENDARIO,
        icon: 'calendar',
        title: 'Revisar calendario',
        description: 'Visualiza la distribución de reservas por fecha y hora.',
    },
];

export function Inicio() {
    return (
        <div className="inicio-page">
            <PageHeader
                title="Bienvenido a Korte"
                description="Administra tus servicios, horarios, clientes y reservas desde un solo lugar."
            />

            <section className="inicio-section" aria-labelledby="inicio-overview-heading">
                <div className="inicio-overview-card">
                    <div className="inicio-overview-card__header">
                        <h2 id="inicio-overview-heading" className="inicio-section__title">
                            Resumen general del negocio
                        </h2>
                        <span className="inicio-badge">Sin datos conectados</span>
                    </div>
                    <p className="inicio-overview-card__text">
                        Cuando configures tus servicios y comiences a registrar reservas, aquí visualizarás
                        tus citas del día, próximas reservas, clientes registrados e indicadores clave de
                        tu barbería.
                    </p>
                </div>
            </section>

            <section className="inicio-section" aria-labelledby="inicio-setup-heading">
                <div className="inicio-section__header">
                    <h2 id="inicio-setup-heading" className="inicio-section__title">
                        Orientación inicial
                    </h2>
                    <p className="inicio-section__subtitle">
                        Orden recomendado para preparar la operación de tu negocio.
                    </p>
                </div>

                <ol className="inicio-steps">
                    {SETUP_STEPS.map((item) => (
                        <li key={item.step} className="inicio-step-card">
                            <span className="inicio-step-card__number" aria-hidden="true">
                                {item.step}
                            </span>
                            <div className="inicio-step-card__body">
                                <h3 className="inicio-step-card__title">{item.title}</h3>
                                <p className="inicio-step-card__description">{item.description}</p>
                            </div>
                            <Link to={item.to} className="inicio-step-card__link">
                                <span>{item.actionLabel}</span>
                                <AppIcon name="arrowRight" size={16} />
                            </Link>
                        </li>
                    ))}
                </ol>
            </section>

            <section className="inicio-section" aria-labelledby="inicio-shortcuts-heading">
                <div className="inicio-section__header">
                    <h2 id="inicio-shortcuts-heading" className="inicio-section__title">
                        Accesos rápidos
                    </h2>
                </div>

                <div className="inicio-shortcuts">
                    {QUICK_ACTIONS.map((item) => (
                        <Link key={item.to} to={item.to} className="inicio-shortcut-card">
                            <div className="inicio-shortcut-card__icon" aria-hidden="true">
                                <AppIcon name={item.icon} size={20} />
                            </div>
                            <div className="inicio-shortcut-card__content">
                                <h3 className="inicio-shortcut-card__title">{item.title}</h3>
                                <p className="inicio-shortcut-card__description">{item.description}</p>
                            </div>
                            <AppIcon
                                name="arrowRight"
                                size={18}
                                className="inicio-shortcut-card__arrow"
                            />
                        </Link>
                    ))}
                </div>
            </section>

            <div className="inicio-grid">
                <section className="inicio-section" aria-labelledby="inicio-upcoming-heading">
                    <div className="inicio-section__header">
                        <h2 id="inicio-upcoming-heading" className="inicio-section__title">
                            Próximas citas
                        </h2>
                    </div>
                    <EmptyState
                        icon="appointments"
                        headingLevel={3}
                        title="Sin citas programadas"
                        description="Aquí aparecerán las próximas reservas cuando el sistema tenga citas registradas."
                        actionLabel="Ver módulo de Citas"
                        actionTo={ROUTES.CITAS}
                    />
                </section>

                <section className="inicio-section" aria-labelledby="inicio-activity-heading">
                    <div className="inicio-section__header">
                        <h2 id="inicio-activity-heading" className="inicio-section__title">
                            Actividad reciente
                        </h2>
                    </div>
                    <EmptyState
                        icon="calendar"
                        headingLevel={3}
                        title="Todavía no hay actividad disponible"
                        description="Los movimientos de nuevas reservas, confirmaciones y cancelaciones se mostrarán en este espacio."
                    />
                </section>
            </div>
        </div>
    );
}
