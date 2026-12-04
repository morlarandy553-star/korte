import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function Calendario() {
    return (
        <div className="module-page">
            <PageHeader
                title="Calendario"
                description="Visualiza tu agenda por día y semana para controlar la disponibilidad."
            />

            <EmptyState
                icon="calendar"
                title="Tu agenda está vacía"
                description="Aquí visualizarás la distribución horaria de tus citas y bloques disponibles una vez que definas tu jornada laboral."
                actionLabel="Definir horarios de atención"
                actionTo={ROUTES.HORARIOS}
            />
        </div>
    );
}
