import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function Clientes() {
    return (
        <div className="module-page">
            <PageHeader
                title="Clientes"
                description="Mantén el directorio y el historial de visitas de cada cliente."
            />

            <EmptyState
                icon="clients"
                title="Todavía no tienes clientes registrados"
                description="A medida que se agenden citas o registres contactos manualmente, aquí aparecerá su historial de servicios y frecuencia de visita."
                actionLabel="Ir a Citas"
                actionTo={ROUTES.CITAS}
            />
        </div>
    );
}
