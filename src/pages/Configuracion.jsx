import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import './ModulePage.css';

export function Configuracion() {
    return (
        <div className="module-page">
            <PageHeader
                title="Configuración"
                description="Administra los datos generales de tu barbería y las preferencias del sistema."
            />

            <EmptyState
                icon="settings"
                title="Ajustes del negocio en preparación"
                description="Próximamente podrás editar desde aquí el nombre de tu barbería, información de contacto, reglas de reserva y preferencias de cuenta."
                actionLabel="Volver a Inicio"
                actionTo={ROUTES.INICIO}
            />
        </div>
    );
}