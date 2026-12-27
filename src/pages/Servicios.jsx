import { useMemo, useState } from 'react';
import { CreateAction, PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { ServiceCard } from '../components/services/ServiceCard';
import { ServiceFormModal } from '../components/services/ServiceFormModal';
import { useKorte } from '../context/useKorte';
import { isHistoryRecord } from '../utils/appointmentHistory';
import './Servicios.css';

const FILTERS = [
    { id: 'all', label: 'Todos' },
    { id: 'active', label: 'Activos' },
    { id: 'inactive', label: 'Inactivos' },
];

export function Servicios() {
    const {
        services,
        appointments,
        appointmentHistory,
        integrity,
        createService,
        updateService,
        toggleServiceActive,
        deleteService,
    } = useKorte();

    const [filter, setFilter] = useState('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingService, setEditingService] = useState(null);
    const [actionError, setActionError] = useState('');

    const serviceIdsWithHistory = useMemo(() => {
        const ids = new Set();
        for (const appointment of appointments) {
            if (typeof appointment?.serviceId === 'string' && appointment.serviceId.trim()) {
                ids.add(appointment.serviceId);
            }
            if (Array.isArray(appointment?.serviceIds)) {
                for (const id of appointment.serviceIds) {
                    if (typeof id === 'string' && id.trim()) ids.add(id);
                }
            }
        }
        return ids;
    }, [appointments]);

    const historyUnverified = Boolean(
        appointmentHistory?.unavailable ||
        appointmentHistory?.issues?.some((issue) => issue.unreadable) ||
        appointments.some(
            (appointment) =>
                !isHistoryRecord(appointment) ||
                typeof appointment.serviceId !== 'string' ||
                !appointment.serviceId.trim()
        )
    );

    const counts = useMemo(() => {
        const active = services.filter((item) => item.isActive === true).length;
        return {
            all: services.length,
            active,
            inactive: services.length - active,
        };
    }, [services]);

    const filteredServices = useMemo(() => {
        if (filter === 'active') return services.filter((item) => item.isActive === true);
        if (filter === 'inactive') return services.filter((item) => item.isActive !== true);
        return services;
    }, [services, filter]);

    function handleOpenCreate() {
        setActionError('');
        setEditingService(null);
        setIsModalOpen(true);
    }

    function handleOpenEdit(service) {
        setActionError('');
        setEditingService(service);
        setIsModalOpen(true);
    }

    function handleSaveService(formData) {
        const applyResult = (result) => {
            if (result?.ok) {
                setActionError('');
                setIsModalOpen(false);
                setEditingService(null);
            }
            return result;
        };
        const pending = editingService
            ? updateService(editingService.id, formData)
            : createService(formData);
        if (pending && typeof pending.then === 'function') {
            return pending.then(applyResult);
        }
        return applyResult(pending);
    }

    function handleToggleActive(serviceId) {
        const applyResult = (result) => {
            setActionError(
                result?.ok ? '' : result?.error || 'No se pudo actualizar el estado del servicio.'
            );
        };
        const pending = toggleServiceActive(serviceId);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    function handleDeleteService(serviceId) {
        if (historyUnverified) {
            setActionError('No se puede eliminar el servicio mientras el historial de citas no pueda verificarse.');
            return;
        }
        if (serviceIdsWithHistory.has(serviceId)) {
            setActionError('Este servicio tiene citas en el historial; desactívalo en lugar de eliminarlo.');
            return;
        }
        const applyResult = (result) => {
            setActionError(result?.ok ? '' : result?.error || 'No se pudo eliminar el servicio.');
        };
        const pending = deleteService(serviceId);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    return (
        <div className="servicios-page">
            <PageHeader
                title="Servicios"
                actions={<CreateAction label="Nuevo servicio" onClick={handleOpenCreate} />}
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
            </div>

            {integrity.status !== 'healthy' && (
                <p className="servicios-note" role="alert">
                    {integrity.reason}
                </p>
            )}

            {actionError && (
                <p className="servicios-note" role="alert">
                    {actionError}
                </p>
            )}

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
                            hasHistory={serviceIdsWithHistory.has(service.id)}
                            historyUnverified={historyUnverified}
                            onEdit={handleOpenEdit}
                            onToggleActive={handleToggleActive}
                            onDelete={handleDeleteService}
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
