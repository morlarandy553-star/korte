import { useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { ServiceCard } from '../components/services/ServiceCard';
import { ServiceFormModal } from '../components/services/ServiceFormModal';
import { useKorte } from '../context/useKorte';
import './Servicios.css';

const FILTERS = [
    { id: 'all', label: 'Todos' },
    { id: 'active', label: 'Activos' },
    { id: 'inactive', label: 'Inactivos' },
];

export function Servicios() {
    const {
        services,
        createService,
        updateService,
        toggleServiceActive,
        deleteService,
    } = useKorte();

    const [filter, setFilter] = useState('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingService, setEditingService] = useState(null);

    const counts = useMemo(() => {
        const active = services.filter((item) => item.isActive).length;
        return {
            all: services.length,
            active,
            inactive: services.length - active,
        };
    }, [services]);

    const filteredServices = useMemo(() => {
        if (filter === 'active') return services.filter((item) => item.isActive);
        if (filter === 'inactive') return services.filter((item) => !item.isActive);
        return services;
    }, [services, filter]);

    function handleOpenCreate() {
        setEditingService(null);
        setIsModalOpen(true);
    }

    function handleOpenEdit(service) {
        setEditingService(service);
        setIsModalOpen(true);
    }

    function handleSaveService(formData) {
        if (editingService) {
            updateService(editingService.id, formData);
        } else {
            createService(formData);
        }

        setIsModalOpen(false);
        setEditingService(null);
    }

    return (
        <div className="servicios-page">
            <PageHeader
                title="Servicios"
                description="Define tus tarifas en RD$ por categoría o tipo de corte y la duración estimada de cada atención."
            />

            <div className="servicios-toolbar">
                <div className="servicios-filters" role="group" aria-label="Filtrar servicios">
                    {FILTERS.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            className={`servicios-filter-btn ${filter === item.id ? 'servicios-filter-btn--active' : ''
                                }`}
                            aria-pressed={filter === item.id}
                            onClick={() => setFilter(item.id)}
                        >
                            {item.label} ({counts[item.id]})
                        </button>
                    ))}
                </div>

                <button
                    type="button"
                    className="servicios-create-btn"
                    onClick={handleOpenCreate}
                >
                    + Nuevo servicio
                </button>
            </div>

            {services.length === 0 ? (
                <EmptyState
                    icon="services"
                    title="Aún no has creado servicios"
                    description="Agrega tus tarifas reales en RD$ y duración en minutos (por ejemplo: Niños, Adolescentes, Adultos o Barba)."
                />
            ) : filteredServices.length === 0 ? (
                <EmptyState
                    icon="services"
                    title="No hay servicios en esta categoría"
                    description="Cambia el filtro superior para ver los servicios disponibles o crea uno nuevo."
                />
            ) : (
                <div className="servicios-grid">
                    {filteredServices.map((service) => (
                        <ServiceCard
                            key={service.id}
                            service={service}
                            onEdit={handleOpenEdit}
                            onToggleActive={toggleServiceActive}
                            onDelete={deleteService}
                        />
                    ))}
                </div>
            )}

            <p className="servicios-note">
                Los servicios marcados como <strong>Activos</strong> se muestran automáticamente en
                el enlace público de reservas y en el formulario de citas.
            </p>

            <ServiceFormModal
                key={isModalOpen ? (editingService?.id ?? 'new') : 'closed'}
                isOpen={isModalOpen}
                initialService={editingService}
                existingServices={services}
                onClose={() => {
                    setIsModalOpen(false);
                    setEditingService(null);
                }}
                onSave={handleSaveService}
            />
        </div>
    );
}
