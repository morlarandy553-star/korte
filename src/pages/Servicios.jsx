import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function Servicios() {
    return (
        <div className="module-page">
            <PageHeader
                title="Servicios"
                description="Define el catálogo de cortes, arreglos de barba, tarifas y duración estimada."
            />

            <EmptyState
                icon="services"
                title="Catálogo de servicios sin configurar"
                description="En este espacio podrás crear y organizar los servicios de tu barbería junto con su precio y tiempo de duración para habilitar reservas."
                actionLabel="Continuar con Horarios"
                actionTo={ROUTES.HORARIOS}
            />
        </div>
    );
}