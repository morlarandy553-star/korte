import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function Horarios() {
    return (
        <div className="module-page">
            <PageHeader
                title="Horarios"
                description="Establece tus días laborables, bloques de atención, descansos y días libres."
            />

            <EmptyState
                icon="schedule"
                title="Horarios de trabajo pendientes"
                description="Aquí configurarás la disponibilidad semanal de tu barbería para determinar en qué franjas horarias pueden agendarse citas."
                actionLabel="Revisar Configuración"
                actionTo={ROUTES.CONFIGURACION}
            />
        </div>
    );
}