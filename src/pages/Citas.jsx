import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { AppointmentCard } from '../components/appointments/AppointmentCard';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import './Citas.css';

const CATALOG_SERVICES = [
    { id: 'srv-adultos', name: 'Corte adultos', price: 500, durationMinutes: 30 },
    { id: 'srv-corte-barba', name: 'Corte + Barba', price: 750, durationMinutes: 45 },
    { id: 'srv-barba', name: 'Arreglo de barba', price: 300, durationMinutes: 20 },
    { id: 'srv-ninos', name: 'Corte niños', price: 400, durationMinutes: 30 },
];

const STATUS_FILTERS = [
    { key: 'all', label: 'Todas' },
    { key: 'confirmed', label: 'Confirmadas' },
    { key: 'completed', label: 'Completadas' },
    { key: 'cancelled', label: 'Canceladas' },
];

function getTodayISO() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatPriceRD(amount) {
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function formatDateReadable(dateISO) {
    const [year, month, day] = dateISO.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('es-DO', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    }).format(date);
}

function addMinutesToTime(startTime, durationMinutes) {
    const [hours, minutes] = startTime.split(':').map(Number);
    const total = hours * 60 + minutes + Number(durationMinutes || 0);
    const endHours = Math.floor(total / 60) % 24;
    const endMinutes = total % 60;
    return `${String(endHours).padStart(2, '0')}:${String(endMinutes).padStart(2, '0')}`;
}

export function Citas() {
    const today = getTodayISO();
    const [appointments, setAppointments] = useState([]);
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
            setAppointments((prev) =>
                prev.map((item) =>
                    item.id === editingAppointment.id ? { ...item, ...payload } : item
                )
            );
            setFeedback(`Cita de ${payload.clientName} reprogramada para las ${payload.startTime}.`);
        } else {
            setAppointments((prev) => [
                { id: crypto.randomUUID(), ...payload },
                ...prev,
            ]);
            setFeedback(`Cita confirmada para ${payload.clientName} (${payload.startTime}).`);
        }
        handleCloseModal();
    }

    function handleChangeStatus(appointmentId, nextStatus) {
        const target = appointments.find((item) => item.id === appointmentId);
        setAppointments((prev) =>
            prev.map((item) =>
                item.id === appointmentId ? { ...item, status: nextStatus } : item
            )
        );

        if (!target) return;
        const messages = {
            completed: `Cita de ${target.clientName} completada (${formatPriceRD(target.price)}).`,
            cancelled: `Cita de ${target.clientName} cancelada.`,
        };
        setFeedback(messages[nextStatus] || 'Estado de cita actualizado.');
    }

    async function handleCopyWhatsAppInfo() {
        const targetDate = dateScope === 'date' ? selectedDate : today;
        const busySlots = appointments
            .filter((item) => item.date === targetDate && item.status !== 'cancelled')
            .sort((a, b) => a.startTime.localeCompare(b.startTime))
            .map(
                (item) =>
                    `• ${item.startTime} - ${addMinutesToTime(item.startTime, item.durationMinutes)}`
            );

        const servicesLines = CATALOG_SERVICES.map(
            (srv) => `• ${srv.name}: ${formatPriceRD(srv.price)} (${srv.durationMinutes} min)`
        ).join('\n');

        const availabilityText =
            busySlots.length === 0
                ? `Para el ${formatDateReadable(targetDate)} tengo toda la jornada libre.`
                : `Para el ${formatDateReadable(targetDate)} ya tengo ocupados estos horarios:\n${busySlots.join('\n')}`;

        const message = [
            '¡Hola! Aquí tienes nuestros servicios y precios actuales en Korte:',
            servicesLines,
            '',
            availabilityText,
            '¿A qué hora te gustaría agendar tu turno?',
        ].join('\n');

        try {
            await navigator.clipboard.writeText(message);
            setFeedback('Lista de precios y disponibilidad copiada para pegar en WhatsApp.');
        } catch {
            setFeedback('No se pudo copiar automáticamente; revisa permisos del portapapeles.');
        }
    }

    return (
        <div className="citas-page">
            <PageHeader
                title="Citas"
                description="Consulta los turnos confirmados de tu barbería, completa cortes y gestiona imprevistos."
                actions={
                    <div className="citas-header-actions">
                        <button
                            type="button"
                            className="citas-btn citas-btn--secondary"
                            onClick={handleCopyWhatsAppInfo}
                        >
                            Copiar precios y horas (WhatsApp)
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
                            ? 'Cuando tus clientes agenden desde el enlace o WhatsApp aparecerán aquí confirmadas automáticamente.'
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
                Nota técnica: Las citas se gestionan actualmente en memoria de sesión para validar
                el flujo operacional antes de conectar Supabase y la integración con WhatsApp.
            </p>

            {isModalOpen && (
                <AppointmentFormModal
                    isOpen={isModalOpen}
                    onClose={handleCloseModal}
                    onSave={handleSaveAppointment}
                    initialData={editingAppointment}
                    services={CATALOG_SERVICES}
                    existingAppointments={appointments}
                />
            )}
        </div>
    );
}
