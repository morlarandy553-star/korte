import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { AppointmentCard } from '../components/appointments/AppointmentCard';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import { useKorte } from '../context/useKorte';
import { getTodayISO } from '../utils/availability';
import './Citas.css';

const STATUS_FILTERS = [
    { key: 'all', label: 'Todas' },
    { key: 'confirmed', label: 'Confirmadas' },
    { key: 'completed', label: 'Completadas' },
    { key: 'cancelled', label: 'Canceladas' },
];

function formatPriceRD(amount) {
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

export function Citas() {
    const {
        appointments,
        activeServices,
        services,
        createAppointment,
        updateAppointment,
        changeAppointmentStatus,
    } = useKorte();

    const today = getTodayISO();
    const [dateScope, setDateScope] = useState('today');
    const [selectedDate, setSelectedDate] = useState(today);
    const [statusFilter, setStatusFilter] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingAppointment, setEditingAppointment] = useState(null);
    const [feedback, setFeedback] = useState('');

    useEffect(() => {
        if (!feedback) return undefined;
        const timer = window.setTimeout(() => setFeedback(''), 3400);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    const dateScopedAppointments = useMemo(() => {
        return appointments.filter((item) => {
            if (dateScope === 'today') return item.date === today;
            if (dateScope === 'date') return item.date === selectedDate;
            return true;
        });
    }, [appointments, dateScope, selectedDate, today]);

    const statusCounts = useMemo(() => {
        const counts = {
            all: dateScopedAppointments.length,
            confirmed: 0,
            completed: 0,
            cancelled: 0,
        };
        for (const item of dateScopedAppointments) {
            if (Object.hasOwn(counts, item.status)) {
                counts[item.status] += 1;
            }
        }
        return counts;
    }, [dateScopedAppointments]);

    const filteredAppointments = useMemo(() => {
        const normalizedQuery = searchQuery.trim().toLowerCase();

        return dateScopedAppointments
            .filter((item) => {
                if (statusFilter !== 'all' && item.status !== statusFilter) {
                    return false;
                }
                if (!normalizedQuery) return true;
                return (
                    item.clientName.toLowerCase().includes(normalizedQuery) ||
                    item.clientPhone.toLowerCase().includes(normalizedQuery) ||
                    item.serviceName.toLowerCase().includes(normalizedQuery)
                );
            })
            .sort((a, b) => {
                const keyA = `${a.date}-${a.startTime}`;
                const keyB = `${b.date}-${b.startTime}`;
                return keyA.localeCompare(keyB);
            });
    }, [dateScopedAppointments, statusFilter, searchQuery]);

    const completedRevenue = useMemo(() => {
        return dateScopedAppointments
            .filter((item) => item.status === 'completed')
            .reduce((sum, item) => sum + Number(item.price || 0), 0);
    }, [dateScopedAppointments]);

    function handleOpenNewModal() {
        setEditingAppointment(null);
        setIsModalOpen(true);
    }

    function handleOpenRescheduleModal(appointment) {
        setEditingAppointment(appointment);
        setIsModalOpen(true);
    }

    function handleCloseModal() {
        setIsModalOpen(false);
        setEditingAppointment(null);
    }

    function handleSaveAppointment(payload) {
        if (editingAppointment) {
            updateAppointment(editingAppointment.id, payload);
            setFeedback(`Cita de ${payload.clientName} reprogramada para las ${payload.startTime}.`);
        } else {
            createAppointment({ ...payload, source: 'panel' });
            setFeedback(`Cita confirmada para ${payload.clientName} (${payload.startTime}).`);
        }
        handleCloseModal();
    }

    function handleChangeStatus(appointmentId, nextStatus) {
        const target = appointments.find((item) => item.id === appointmentId);
        changeAppointmentStatus(appointmentId, nextStatus);

        if (!target) return;
        const messages = {
            completed: `Cita de ${target.clientName} completada (${formatPriceRD(target.price)}).`,
            cancelled: `Cita de ${target.clientName} cancelada.`,
        };
        setFeedback(messages[nextStatus] || 'Estado de cita actualizado.');
    }

    async function handleCopyBookingLink() {
        const bookingUrl = `${window.location.origin}/reservar`;
        try {
            await navigator.clipboard.writeText(bookingUrl);
            setFeedback(`Enlace de reservas copiado: ${bookingUrl}`);
        } catch {
            setFeedback(`Enlace de reservas: ${bookingUrl}`);
        }
    }

    async function handleCopyWhatsAppInfo() {
        const bookingUrl = `${window.location.origin}/reservar`;
        const catalogToShare = activeServices.length > 0 ? activeServices : services;
        const servicesLines = catalogToShare
            .map(
                (srv) =>
                    `• ${srv.name}: ${formatPriceRD(srv.price)} (${srv.durationMinutes} min)`
            )
            .join('\n');

        const message = [
            '¡Hola! Aquí tienes nuestros servicios y precios en Korte:',
            servicesLines,
            '',
            `Mira nuestros horarios libres y agenda tu cita directo aquí: ${bookingUrl}`,
        ].join('\n');

        try {
            await navigator.clipboard.writeText(message);
            setFeedback('Mensaje con precios y enlace de reservas copiado para WhatsApp.');
        } catch {
            setFeedback('No se pudo copiar automáticamente; revisa permisos del portapapeles.');
        }
    }

    const modalServices = activeServices.length > 0 ? activeServices : services;

    return (
        <div className="citas-page">
            <PageHeader
                title="Citas"
                description="Consulta los turnos confirmados de tu barbería, completa cortes y comparte tu enlace de reservas."
                actions={
                    <div className="citas-header-actions">
                        <button
                            type="button"
                            className="citas-btn citas-btn--secondary"
                            onClick={handleCopyBookingLink}
                        >
                            Copiar enlace para cliente
                        </button>
                        <button
                            type="button"
                            className="citas-btn citas-btn--secondary"
                            onClick={handleCopyWhatsAppInfo}
                        >
                            Copiar menú + enlace (WhatsApp)
                        </button>
                        <button
                            type="button"
                            className="citas-btn citas-btn--primary"
                            onClick={handleOpenNewModal}
                        >
                            + Nueva cita
                        </button>
                    </div>
                }
            />

            <div className="citas-status-bar">
                <span className="citas-status-bar__summary">
                    Citas en vista: <strong>{dateScopedAppointments.length}</strong> · Por atender:{' '}
                    <strong>{statusCounts.confirmed}</strong> · Cobrado (completadas):{' '}
                    <strong>{formatPriceRD(completedRevenue)}</strong>
                </span>

                {feedback && (
                    <span className="citas-status-bar__feedback" role="status">
                        {feedback}
                    </span>
                )}
            </div>

            <div className="citas-toolbar">
                <div className="citas-date-filters" role="group" aria-label="Filtrar citas por fecha">
                    <button
                        type="button"
                        aria-pressed={dateScope === 'today'}
                        className={`citas-chip ${dateScope === 'today' ? 'citas-chip--active' : ''}`}
                        onClick={() => setDateScope('today')}
                    >
                        Hoy
                    </button>
                    <button
                        type="button"
                        aria-pressed={dateScope === 'all'}
                        className={`citas-chip ${dateScope === 'all' ? 'citas-chip--active' : ''}`}
                        onClick={() => setDateScope('all')}
                    >
                        Todas las fechas
                    </button>
                    <label className="citas-date-picker">
                        <span className="citas-date-picker__label">Fecha:</span>
                        <input
                            type="date"
                            className="citas-date-picker__input"
                            value={selectedDate}
                            onChange={(event) => {
                                setSelectedDate(event.target.value);
                                setDateScope('date');
                            }}
                        />
                    </label>
                </div>

                <div className="citas-search">
                    <label htmlFor="citas-search-input" className="citas-sr-only">
                        Buscar cita por cliente, teléfono o servicio
                    </label>
                    <input
                        id="citas-search-input"
                        type="search"
                        className="citas-search__input"
                        placeholder="Buscar por cliente, teléfono o servicio..."
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                    />
                </div>
            </div>

            <div className="citas-status-filters" role="group" aria-label="Filtrar citas por estado">
                {STATUS_FILTERS.map((filter) => {
                    const isActive = statusFilter === filter.key;
                    return (
                        <button
                            key={filter.key}
                            type="button"
                            aria-pressed={isActive}
                            className={`citas-chip ${isActive ? 'citas-chip--active' : ''}`}
                            onClick={() => setStatusFilter(filter.key)}
                        >
                            {filter.label} ({statusCounts[filter.key]})
                        </button>
                    );
                })}
            </div>

            {filteredAppointments.length === 0 ? (
                <div className="citas-empty">
                    <h2 className="citas-empty__title">
                        {appointments.length === 0
                            ? 'Aún no tienes citas registradas'
                            : 'No hay citas que coincidan con este filtro'}
                    </h2>
                    <p className="citas-empty__desc">
                        {appointments.length === 0
                            ? 'Comparte tu enlace de reservas en tu perfil de WhatsApp o registra un turno manual cuando alguien llegue al local.'
                            : 'Prueba cambiando el filtro de fecha, el estado o limpiando el buscador.'}
                    </p>
                    <button
                        type="button"
                        className="citas-btn citas-btn--primary"
                        onClick={handleOpenNewModal}
                    >
                        + Agendar primera cita
                    </button>
                </div>
            ) : (
                <div className="citas-grid">
                    {filteredAppointments.map((appointment) => (
                        <AppointmentCard
                            key={appointment.id}
                            appointment={appointment}
                            onChangeStatus={handleChangeStatus}
                            onReschedule={handleOpenRescheduleModal}
                        />
                    ))}
                </div>
            )}

            <p className="citas-note">
                Las citas agendadas desde el enlace público de clientes (`/reservar`) o desde este
                panel se sincronizan automáticamente con tu catálogo y horarios.
            </p>

            {isModalOpen && (
                <AppointmentFormModal
                    isOpen={isModalOpen}
                    onClose={handleCloseModal}
                    onSave={handleSaveAppointment}
                    initialData={editingAppointment}
                    services={modalServices}
                    existingAppointments={appointments}
                />
            )}
        </div>
    );
}
