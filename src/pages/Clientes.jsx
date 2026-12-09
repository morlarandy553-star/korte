import { useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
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
    const { clients, createClient, updateClient, deleteClient } = useKorte();

    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingClient, setEditingClient] = useState(null);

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
            const matchesPhone =
                digitsQuery.length > 0 && client.phone.includes(digitsQuery);

            return matchesName || matchesPhone;
        });
    }, [clients, searchQuery, activeFilter]);

    function handleOpenCreate() {
        setEditingClient(null);
        setIsModalOpen(true);
    }

    function handleOpenEdit(client) {
        setEditingClient(client);
        setIsModalOpen(true);
    }

    function handleCloseModal() {
        setIsModalOpen(false);
        setEditingClient(null);
    }

    function handleSaveClient(formData) {
        if (editingClient) {
            updateClient(editingClient.id, formData);
        } else {
            createClient(formData);
        }
        handleCloseModal();
    }

    function getEmptyStateContent() {
        if (clients.length === 0) {
            return {
                title: 'Todavía no tienes clientes registrados',
                text: 'Registra tu primer cliente o espera a que reserven desde WhatsApp para que se guarden automáticamente.',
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
                description="Directorio de clientes, historial de visitas y preferencias de corte."
                actions={
                    <button
                        type="button"
                        className="clientes-add-btn"
                        onClick={handleOpenCreate}
                    >
                        + Nuevo cliente
                    </button>
                }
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
                            onDelete={deleteClient}
                        />
                    ))}
                </div>
            )}

            <p className="clientes-note">
                Cada cliente que agenda una cita se registra aquí automáticamente y suma visitas al
                completar cada corte.
            </p>

            <ClientFormModal
                key={isModalOpen ? (editingClient?.id ?? 'new') : 'closed'}
                isOpen={isModalOpen}
                initialClient={editingClient}
                onClose={handleCloseModal}
                onSave={handleSaveClient}
            />
        </div>
    );
}
