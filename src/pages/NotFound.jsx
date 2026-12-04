import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function NotFound() {
    return (
        <div className="module-page">
            <PageHeader
                title="Página no encontrada"
                description="La ruta solicitada no existe o fue movida dentro del panel."
            />

            <EmptyState
                icon="home"
                title="No pudimos encontrar esta sección"
                description="Verifica la dirección o regresa al panel principal de Korte para continuar administrando tu barbería."
                actionLabel="Volver a Inicio"
                actionTo={ROUTES.INICIO}
            />
        </div>
    );
}
