import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function Estadisticas() {
    return (
        <div className="module-page">
            <PageHeader
                title="Estadísticas"
                description="Analiza el rendimiento de tus servicios, ocupación y evolución de reservas."
            />

            <EmptyState
                icon="stats"
                title="Sin datos suficientes para generar métricas"
                description="Cuando el sistema registre citas completadas y actividad comercial, aquí verás indicadores claros de ocupación, ingresos y servicios más solicitados."
                actionLabel="Volver a Inicio"
                actionTo={ROUTES.INICIO}
            />
        </div>
    );
}