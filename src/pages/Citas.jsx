import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreateAction, PageHeader } from '../components/ui/PageHeader';
import { AppointmentCard } from '../components/appointments/AppointmentCard';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import { PaymentManagement } from '../components/appointments/PaymentManagement';
import { buildBookingUrl } from '../constants/routes';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { validateShopSlug } from '../utils/shopProfile';
import { useKorte } from '../context/useKorte';
import { useBusinessNow } from '../hooks/useBusinessClock';
import { getTodayISO } from '../utils/businessTime';
import { historicalText, historyTotalsUnavailable, isHistoryRecord } from '../utils/appointmentHistory';
import { formatCents } from '../utils/bookingPayment';
import './Citas.css';

const STATUS_FILTERS = [
    { key: 'all', label: 'Todas' },
    { key: 'confirmed', label: 'Confirmadas' },
    { key: 'held', label: 'Retenidas' },
    { key: 'completed', label: 'Completadas' },
    { key: 'no_show', label: 'No asistió (No-show)' },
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
        shop,
        appointments,
        clients,
        activeServices,
        getSlotsForDate,
        createAppointment,
        updateAppointment,
        linkAppointmentClient,
        integrity,
        appointmentHistory,
        readHistoryBackup,
    } = useKorte();

    const now = useBusinessNow();
    const today = getTodayISO(now);
    const [dateScope, setDateScope] = useState('today');
    const [selectedDate, setSelectedDate] = useState(today);
    const [statusFilter, setStatusFilter] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingAppointment, setEditingAppointment] = useState(null);
    const [feedback, setFeedback] = useState('');
    const [actionError, setActionError] = useState('');
    const totalsUnavailable = historyTotalsUnavailable(appointmentHistory, integrity, (date) =>
        dateScope === 'all' || date === (dateScope === 'today' ? today : selectedDate));
    const hasHistoryIssues = appointmentHistory.issues.length > 0 || appointmentHistory.unavailable || integrity.status === 'corrupt';

    useEffect(() => {
        if (!feedback) return undefined;
        const timer = window.setTimeout(() => setFeedback(''), 3400);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    useEffect(() => {
        if (window.location.hash === '#pagos') document.getElementById('pagos')?.scrollIntoView?.();
    }, []);

    const dateScopedAppointments = useMemo(() => {
        return appointments.filter((item) => {
            if (!isHistoryRecord(item)) return false;
            if (dateScope === 'today') return item.date === today;
            if (dateScope === 'date') return item.date === selectedDate;
            return true;
        });
    }, [appointments, dateScope, selectedDate, today]);

    const statusCounts = useMemo(() => {
        const counts = {
            all: dateScopedAppointments.length,
            confirmed: 0,
            held: 0,
            completed: 0,
            no_show: 0,
            cancelled: 0,
        };
        for (const item of dateScopedAppointments) {
            if (item.status !== 'all' && Object.hasOwn(counts, item.status)) {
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
                    [item.clientName, item.clientPhone, item.contactName, item.serviceName].some((value) =>
                        typeof value === 'string' && value.toLowerCase().includes(normalizedQuery)
                    )
                );
            })
            .sort((a, b) => {
                const keyA = `${historicalText(a.date)}-${historicalText(a.startTime)}`;
                const keyB = `${historicalText(b.date)}-${historicalText(b.startTime)}`;
                return keyA.localeCompare(keyB);
            });
    }, [dateScopedAppointments, statusFilter, searchQuery]);

    const completedValue = useMemo(() => {
        if (totalsUnavailable) return null;
        return dateScopedAppointments
            .filter((item) => item.status === 'completed')
            .reduce((sum, item) => sum + Math.round(item.price * 100), 0);
    }, [dateScopedAppointments, totalsUnavailable]);

    function handleDownloadBackup() {
        const result = readHistoryBackup();
        if (!result.ok) {
            setActionError(result.error);
            return;
        }
        setActionError('');
        const url = URL.createObjectURL(new Blob([result.raw], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'korte-historial-original.json';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    function handleReviewHistory() {
        setDateScope('all');
        setStatusFilter('all');
        setSearchQuery('');
    }

    function handleOpenNewModal() {
        setEditingAppointment(null);
        setIsModalOpen(true);
    }

    function handleOpenRescheduleModal(appointment) {
        setEditingAppointment(appointment);
        setIsModalOpen(true);
    }

    const handleCloseModal = useCallback(() => {
        setIsModalOpen(false);
        setEditingAppointment(null);
    }, []);

    function handleSaveAppointment(payload) {
        const applyResult = (result) => {
            if (!result?.ok) return result;
            setFeedback(editingAppointment
                ? `Cita de ${payload.clientName} reprogramada para las ${payload.startTime}.`
                : `Cita confirmada para ${payload.clientName} (${payload.startTime}).`);
            handleCloseModal();
            return result;
        };
        const pending = editingAppointment
            ? updateAppointment(editingAppointment.id, payload)
            : createAppointment({ ...payload, source: 'panel' });
        if (pending && typeof pending.then === 'function') {
            return pending.then(applyResult);
        }
        return applyResult(pending);
    }

    function handleStatusSaved(target, nextStatus) {
        const messages = {
            completed: `Cita de ${target.clientName} completada (${formatPriceRD(target.price)}).`,
            cancelled: `Cita de ${target.clientName} cancelada.`,
            no_show: `Cita de ${target.clientName} registrada como inasistencia (No-show).`,
        };
        setFeedback(messages[nextStatus] || 'Estado de cita actualizado.');
    }

    async function handleCopyBookingLink() {
        const isRemoteEnvironment = isSupabaseConfigured && import.meta.env.MODE !== 'test';
        if (isRemoteEnvironment && !validateShopSlug(shop?.slug, { required: true }).valid) {
            setFeedback('');
            setActionError('Configura tu identificador público (slug) en Configuración para compartir tu enlace.');
            return;
        }
        setActionError('');
        const bookingUrl = buildBookingUrl(window.location.origin, shop?.slug);
        try {
            await navigator.clipboard.writeText(bookingUrl);
            setFeedback(`Enlace de reservas copiado: ${bookingUrl}`);
        } catch {
            setFeedback(`Enlace de reservas: ${bookingUrl}`);
        }
    }

    async function handleCopyWhatsAppInfo() {
        const isRemoteEnvironment = isSupabaseConfigured && import.meta.env.MODE !== 'test';
        if (isRemoteEnvironment && !validateShopSlug(shop?.slug, { required: true }).valid) {
            setFeedback('');
            setActionError('Configura tu identificador público (slug) en Configuración antes de compartir por WhatsApp.');
            return;
        }
        if (activeServices.length === 0) {
            setFeedback('');
            setActionError('No hay servicios activos disponibles para compartir en WhatsApp.');
            return;
        }
        setActionError('');
        const bookingUrl = buildBookingUrl(window.location.origin, shop?.slug);
        const servicesLines = activeServices
            .map(
                (srv) =>
                    `• ${srv.name}: ${formatPriceRD(srv.price)} (${srv.durationMinutes} min)`
            )
            .join('\n');

        const message = [
            `¡Hola! Aquí tienes nuestros servicios y precios en ${shop?.name || 'Korte'}:`,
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


    return (
        <div className="citas-page">
            <PageHeader
                title="Reservas"
                actions={<CreateAction label="Nueva cita" onClick={handleOpenNewModal} />}
                toolbar={
                    <>
                        <a className="ui-button" href="#pagos">Gestionar pagos</a>
                        <button
                            type="button"
                            className="ui-button"
                            onClick={handleCopyBookingLink}
                        >
                            Copiar enlace para cliente
                        </button>
                        <button
                            type="button"
                            className="ui-button"
                            onClick={handleCopyWhatsAppInfo}
                        >
                            Copiar menú + enlace (WhatsApp)
                        </button>
                    </>
                }
            />

            {integrity.status !== 'healthy' && <p role="alert">{integrity.reason}</p>}
            {hasHistoryIssues && (
                <section className="citas-note" aria-label="Integridad del historial">
                    <p role="alert">Hay datos del historial que requieren revisión. Solo se bloquean los horarios cuya disponibilidad no se puede verificar.</p>
                    {appointmentHistory.unknownAvailability && <p>El alcance de algunos registros no se puede determinar. Las reservas están bloqueadas.</p>}
                    <p>Los registros dañados se conservan. Descarga la copia original si necesitas revisar su contenido. Contiene datos de clientes.</p>
                    <button type="button" className="citas-btn citas-btn--secondary" onClick={handleReviewHistory}>Ver todas las citas</button>{' '}
                    <button type="button" className="citas-btn citas-btn--secondary" onClick={handleDownloadBackup}>Descargar copia original</button>
                    {dateScope === 'all' && appointmentHistory.issues.some(({ unreadable }) => unreadable) && (
                        <p>Algunos elementos guardados no tienen formato de cita y solo se pueden revisar en la copia original.</p>
                    )}
                </section>
            )}
            {actionError && <p role="alert">{actionError}</p>}
            <div className="citas-status-bar">
                <span className="citas-status-bar__summary">
                    {totalsUnavailable ? 'Totales no verificables para estas fechas.' : (
                        <>Citas en vista: <strong>{dateScopedAppointments.length}</strong> · Por atender:{' '}
                            <strong>{statusCounts.confirmed}</strong> · Valor de citas completadas{' '}
                            <strong>RD$ {formatCents(completedValue)}</strong></>
                    )}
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
                            value={dateScope === 'today' ? today : selectedDate}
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
                            {filter.label}{!totalsUnavailable && ` (${statusCounts[filter.key]})`}
                        </button>
                    );
                })}
            </div>

            {filteredAppointments.length === 0 ? (
                <div className="citas-empty">
                    <h2 className="citas-empty__title">
                        {totalsUnavailable
                            ? 'Historial sin verificar para esta vista'
                            : appointments.length === 0
                                ? 'Aún no tienes citas registradas'
                                : dateScope === 'today' && statusFilter === 'all' && !searchQuery.trim()
                                    ? 'No hay citas para hoy'
                                    : 'No hay citas que coincidan con este filtro'}
                    </h2>
                    <p className="citas-empty__desc">
                        {totalsUnavailable
                            ? 'Selecciona otra fecha o revisa la copia original.'
                            : appointments.length === 0
                                ? 'Comparte tu enlace de reservas en tu perfil de WhatsApp o registra un turno manual cuando alguien llegue al local.'
                                : dateScope === 'today' && statusFilter === 'all' && !searchQuery.trim()
                                    ? 'Tienes citas registradas en otras fechas.'
                                    : 'Prueba cambiando el filtro de fecha, el estado o limpiando el buscador.'}
                    </p>
                    <div className="citas-empty__actions">
                        {!totalsUnavailable && appointments.length > 0 && dateScope === 'today' && statusFilter === 'all' && !searchQuery.trim() && (
                            <button
                                type="button"
                                className="citas-btn citas-btn--primary"
                                onClick={() => setDateScope('all')}
                            >
                                Ver todas las fechas
                            </button>
                        )}
                        <button
                            type="button"
                            className={`citas-btn ${!totalsUnavailable && appointments.length > 0 && dateScope === 'today' && statusFilter === 'all' && !searchQuery.trim() ? 'citas-btn--secondary' : 'citas-btn--primary'}`}
                            onClick={handleOpenNewModal}
                        >
                            {totalsUnavailable ? '+ Nueva cita' : appointments.length === 0 ? '+ Agendar primera cita' : '+ Nueva cita'}
                        </button>
                    </div>
                </div>
            ) : (
                <div className="citas-grid">
                    {filteredAppointments.map((appointment) => (
                        <AppointmentCard
                            key={appointmentHistory.entries.get(appointment).key}
                            appointment={appointment}
                            historyEntry={appointmentHistory.entries.get(appointment)}
                            now={now}
                            onStatusSaved={handleStatusSaved}
                            onReschedule={handleOpenRescheduleModal}
                            clients={clients}
                            onLinkClient={linkAppointmentClient}
                        />
                    ))}
                </div>
            )}

            <p className="citas-note">
                Las citas agendadas desde el enlace público de clientes (`/reservar`) o desde este
                panel se sincronizan automáticamente con tu catálogo y horarios.
            </p>

            <PaymentManagement />

            {isModalOpen && (
                <AppointmentFormModal
                    isOpen={isModalOpen}
                    onClose={handleCloseModal}
                    onSave={handleSaveAppointment}
                    mode={editingAppointment ? 'reschedule' : 'create'}
                    initialData={editingAppointment}
                    services={activeServices}
                    getSlotsForDate={getSlotsForDate}
                    clients={clients}
                />
            )}
        </div>
    );
}
