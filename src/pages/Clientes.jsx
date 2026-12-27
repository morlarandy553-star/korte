import { useMemo, useState } from 'react';
import { CreateAction, PageHeader } from '../components/ui/PageHeader';
import { ClientCard } from '../components/clients/ClientCard';
import { ClientFormModal } from '../components/clients/ClientFormModal';
import { useKorte } from '../context/useKorte';
import './Clientes.css';

function normalizeText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

export function Clientes() {
    const { clients, integrity, createClient, updateClient, deleteClient } = useKorte();

    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingClient, setEditingClient] = useState(null);
    const [actionError, setActionError] = useState('');

    const filteredClients = useMemo(() => {
        const normalizedQuery = normalizeText(searchQuery);
        const digitsQuery = searchQuery.replace(/\D/g, '');

        return clients.filter((client) => {
            if (activeFilter === 'frequent' && Number(client.visitsCount || 0) < 3) {
                return false;
            }
            if (activeFilter === 'notes' && !client.notes?.trim()) {
                return false;
            }

            if (!normalizedQuery) return true;

            const matchesName = normalizeText(client.name).includes(normalizedQuery);
            const matchesContact = normalizeText(client.contactName).includes(normalizedQuery);
            const matchesPhone =
                digitsQuery.length > 0 && String(client.phone || '').replace(/\D/g, '').includes(digitsQuery);

            return matchesName || matchesContact || matchesPhone;
        });
    }, [clients, searchQuery, activeFilter]);

    function handleOpenCreate() {
        setActionError('');
        setEditingClient(null);
        setIsModalOpen(true);
    }

    function handleOpenEdit(client) {
        setActionError('');
        setEditingClient(client);
        setIsModalOpen(true);
    }

    function handleCloseModal() {
        setIsModalOpen(false);
        setEditingClient(null);
    }

    function handleSaveClient(formData) {
        const applyResult = (result) => {
            if (result?.ok) {
                setActionError('');
                handleCloseModal();
            }
            return result;
        };
        let pending;
        if (editingClient) {
            const { visitsCount, lastVisit, ...details } = formData;
            if (visitsCount !== Number(editingClient.visitsCount || 0) || lastVisit !== (editingClient.lastVisit || '')) {
                Object.assign(details, { visitsCount, lastVisit });
            }
            pending = updateClient(editingClient.id, details);
        } else {
            pending = createClient(formData);
        }
        if (pending && typeof pending.then === 'function') {
            return pending.then(applyResult);
        }
        return applyResult(pending);
    }

    function handleDeleteClient(id) {
        const applyResult = (result) => {
            setActionError(result?.ok ? '' : result?.error);
        };
        const pending = deleteClient(id);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    function getEmptyStateContent() {
        if (clients.length === 0) {
            return {
                title: 'Todavía no tienes clientes registrados',
                text: 'Registra tu primer cliente o vincula una reserva pendiente desde Reservas.',
            };
        }
        if (searchQuery.trim()) {
            return {
                title: 'Sin coincidencias para tu búsqueda',
                text: `No encontramos clientes que coincidan con "${searchQuery.trim()}". Verifica el nombre o el número de teléfono.`,
            };
        }
        return {
            title: 'No hay clientes en este filtro',
            text:
                activeFilter === 'frequent'
                    ? 'Aún no tienes clientes frecuentes (con 3 o más visitas registradas).'
                    : 'Ningún cliente tiene notas de preferencia de corte guardadas todavía.',
        };
    }

    const emptyState = getEmptyStateContent();

    return (
        <div className="clientes-page">
            <PageHeader
                title="Clientes"
                actions={<CreateAction label="Nuevo cliente" onClick={handleOpenCreate} />}
            />

            <div className="clientes-toolbar">
                <div className="clientes-search">
                    <input
                        type="search"
                        className="clientes-search__input"
                        placeholder="Buscar por nombre o teléfono..."
                        aria-label="Buscar clientes por nombre o teléfono"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                    />
                </div>

                <div className="clientes-filters" role="group" aria-label="Filtrar clientes">
                    <button
                        type="button"
                        className={`clientes-filter-btn ${activeFilter === 'all' ? 'clientes-filter-btn--active' : ''
                            }`}
                        aria-pressed={activeFilter === 'all'}
                        onClick={() => setActiveFilter('all')}
                    >
                        Todos ({clients.length})
                    </button>

                    <button
                        type="button"
                        className={`clientes-filter-btn ${activeFilter === 'frequent' ? 'clientes-filter-btn--active' : ''
                            }`}
                        aria-pressed={activeFilter === 'frequent'}
                        onClick={() => setActiveFilter('frequent')}
                    >
                        Frecuentes
                    </button>

                    <button
                        type="button"
                        className={`clientes-filter-btn ${activeFilter === 'notes' ? 'clientes-filter-btn--active' : ''
                            }`}
                        aria-pressed={activeFilter === 'notes'}
                        onClick={() => setActiveFilter('notes')}
                    >
                        Con notas
                    </button>
                </div>
            </div>

            {integrity.status !== 'healthy' && <p role="alert">{integrity.reason}</p>}
            {actionError && <p role="alert">{actionError}</p>}
            {filteredClients.length === 0 ? (
                <div className="clientes-empty">
                    <h2 className="clientes-empty__title">{emptyState.title}</h2>
                    <p className="clientes-empty__text">{emptyState.text}</p>
                </div>
            ) : (
                <div className="clientes-grid">
                    {filteredClients.map((client) => (
                        <ClientCard
                            key={client.id}
                            client={client}
                            onEdit={handleOpenEdit}
                            onDelete={handleDeleteClient}
                        />
                    ))}
                </div>
            )}

            <p className="clientes-note">
                Varias personas pueden compartir un teléfono. Cada visita cuenta para la ficha vinculada a la cita.
            </p>

            <ClientFormModal
                key={isModalOpen ? (editingClient?.id ?? 'new') : 'closed'}
                isOpen={isModalOpen}
                initialClient={editingClient}
                clients={clients}
                onSelectClient={handleOpenEdit}
                onClose={handleCloseModal}
                onSave={handleSaveClient}
            />
        </div>
    );
}
