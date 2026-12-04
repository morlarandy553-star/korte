import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function Citas() {
    return (
        <div className="module-page">
            <PageHeader
                title="Citas"
                description="Consulta, organiza y da seguimiento a las reservas de tu barbería."
            />

            <EmptyState
                icon="appointments"
                title="Aún no hay citas registradas"
                description="Cuando comiences a recibir o registrar reservas, podrás filtrarlas por estado, consultar los datos del cliente y gestionar cada atención desde este módulo."
                actionLabel="Configurar servicios primero"
                actionTo={ROUTES.SERVICIOS}
            />
        </div>
    );
}