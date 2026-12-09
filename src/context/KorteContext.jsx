import { useEffect, useMemo, useState } from 'react';
import { getAvailableSlots } from '../utils/availability';
import { KorteContext } from './korteContextStore';

const STORAGE_KEY = 'korte_app_state_v1';

const DEFAULT_SERVICES = [
    {
        id: 'srv-adultos',
        name: 'Corte adultos',
        description: 'Corte clásico o degradado (fade) con terminación a navaja.',
        price: 500,
        durationMinutes: 30,
        isActive: true,
    },
    {
        id: 'srv-corte-barba',
        name: 'Corte + Barba',
        description: 'Corte completo más perfilado y rebajado de barba.',
        price: 750,
        durationMinutes: 45,
        isActive: true,
    },
    {
        id: 'srv-barba',
        name: 'Arreglo de barba',
        description: 'Perfilado con navaja, hidratación y toalla tibia.',
        price: 300,
        durationMinutes: 20,
        isActive: true,
    },
    {
        id: 'srv-ninos',
        name: 'Corte niños',
        description: 'Corte escolar o moderno para niños hasta 12 años.',
        price: 400,
        durationMinutes: 30,
        isActive: true,
    },
];

const DEFAULT_SCHEDULE = [
    {
        key: 'monday',
        label: 'Lunes',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'tuesday',
        label: 'Martes',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'wednesday',
        label: 'Miércoles',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'thursday',
        label: 'Jueves',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'friday',
        label: 'Viernes',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: true,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'saturday',
        label: 'Sábado',
        isOpen: true,
        openTime: '09:00',
        closeTime: '20:00',
        hasBreak: false,
        breakStart: '12:30',
        breakEnd: '13:30',
    },
    {
        key: 'sunday',
        label: 'Domingo',
        isOpen: false,
        openTime: '10:00',
        closeTime: '16:00',
        hasBreak: false,
        breakStart: '13:00',
        breakEnd: '14:00',
    },
];

const DEFAULT_RULES = {
    isEmergencyPaused: false,
    emergencyNote: '',
    bufferMinutes: 5,
    minLeadMinutes: 30,
};

const DEFAULT_CLIENTS = [
    {
        id: 'cli-1',
        name: 'Carlos Méndez',
        phone: '+18095551420',
        visitsCount: 8,
        lastVisit: '2026-12-04',
        notes: 'Mid fade con navaja, barba perfilada natural, sin alcohol al final.',
    },
    {
        id: 'cli-2',
        name: 'Jordy Ramírez',
        phone: '+18295558831',
        visitsCount: 4,
        lastVisit: '2026-11-29',
        notes: 'Taper fade bajo, rebajar arriba solo con tijera.',
    },
    {
        id: 'cli-3',
        name: 'Luis Alberto Peña',
        phone: '+18495553092',
        visitsCount: 1,
        lastVisit: '2026-12-06',
        notes: '',
    },
];

const DEFAULT_SHOP = {
    name: 'Korte Barbería',
    whatsappPhone: '+18095550100',
    address: 'República Dominicana',
};

function loadInitialState() {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            return {
                shop: DEFAULT_SHOP,
                services: DEFAULT_SERVICES,
                schedule: DEFAULT_SCHEDULE,
                rules: DEFAULT_RULES,
                blockedDates: [],
                clients: DEFAULT_CLIENTS,
                appointments: [],
            };
        }
        const parsed = JSON.parse(raw);
        return {
            shop: { ...DEFAULT_SHOP, ...(parsed.shop || {}) },
            services: Array.isArray(parsed.services) ? parsed.services : DEFAULT_SERVICES,
            schedule: Array.isArray(parsed.schedule) ? parsed.schedule : DEFAULT_SCHEDULE,
            rules: { ...DEFAULT_RULES, ...(parsed.rules || {}) },
            blockedDates: Array.isArray(parsed.blockedDates) ? parsed.blockedDates : [],
            clients: Array.isArray(parsed.clients) ? parsed.clients : DEFAULT_CLIENTS,
            appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
        };
    } catch {
        return {
            shop: DEFAULT_SHOP,
            services: DEFAULT_SERVICES,
            schedule: DEFAULT_SCHEDULE,
            rules: DEFAULT_RULES,
            blockedDates: [],
            clients: DEFAULT_CLIENTS,
            appointments: [],
        };
    }
}

export function KorteProvider({ children }) {
    const [state, setState] = useState(loadInitialState);

    useEffect(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
            // Ignora errores de cuota en modos privados restrictivos
        }
    }, [state]);

    useEffect(() => {
        function handleStorageSync(event) {
            if (event.key !== STORAGE_KEY || !event.newValue) return;
            try {
                const next = JSON.parse(event.newValue);
                setState((prev) => ({
                    ...prev,
                    ...next,
                }));
            } catch {
                // Ignora payload malformado
            }
        }
        window.addEventListener('storage', handleStorageSync);
        return () => window.removeEventListener('storage', handleStorageSync);
    }, []);

    const actions = useMemo(() => {
        function createService(formData) {
            setState((prev) => ({
                ...prev,
                services: [{ id: crypto.randomUUID(), ...formData }, ...prev.services],
            }));
        }

        function updateService(serviceId, formData) {
            setState((prev) => ({
                ...prev,
                services: prev.services.map((item) =>
                    item.id === serviceId ? { ...item, ...formData } : item
                ),
            }));
        }

        function toggleServiceActive(serviceId) {
            setState((prev) => ({
                ...prev,
                services: prev.services.map((item) =>
                    item.id === serviceId ? { ...item, isActive: !item.isActive } : item
                ),
            }));
        }

        function deleteService(serviceId) {
            setState((prev) => ({
                ...prev,
                services: prev.services.filter((item) => item.id !== serviceId),
            }));
        }

        function updateScheduleDay(dayKey, patch) {
            setState((prev) => ({
                ...prev,
                schedule: prev.schedule.map((day) =>
                    day.key === dayKey ? { ...day, ...patch } : day
                ),
            }));
        }

        function copyScheduleDayToActive(sourceDayKey) {
            setState((prev) => {
                const sourceDay = prev.schedule.find((day) => day.key === sourceDayKey);
                if (!sourceDay || !sourceDay.isOpen) return prev;
                return {
                    ...prev,
                    schedule: prev.schedule.map((day) =>
                        day.key !== sourceDayKey && day.isOpen
                            ? {
                                ...day,
                                openTime: sourceDay.openTime,
                                closeTime: sourceDay.closeTime,
                                hasBreak: sourceDay.hasBreak,
                                breakStart: sourceDay.breakStart,
                                breakEnd: sourceDay.breakEnd,
                            }
                            : day
                    ),
                };
            });
        }

        function updateBookingRules(patch) {
            setState((prev) => ({
                ...prev,
                rules: { ...prev.rules, ...patch },
            }));
        }

        function toggleEmergencyPause() {
            setState((prev) => ({
                ...prev,
                rules: {
                    ...prev.rules,
                    isEmergencyPaused: !prev.rules.isEmergencyPaused,
                },
            }));
        }

        function addBlockedDate(newBlock) {
            setState((prev) => ({
                ...prev,
                blockedDates: [{ id: crypto.randomUUID(), ...newBlock }, ...prev.blockedDates],
            }));
        }

        function removeBlockedDate(blockId) {
            setState((prev) => ({
                ...prev,
                blockedDates: prev.blockedDates.filter((item) => item.id !== blockId),
            }));
        }

        function createClient(formData) {
            setState((prev) => ({
                ...prev,
                clients: [{ id: crypto.randomUUID(), ...formData }, ...prev.clients],
            }));
        }

        function updateClient(clientId, formData) {
            setState((prev) => ({
                ...prev,
                clients: prev.clients.map((item) =>
                    item.id === clientId ? { ...item, ...formData } : item
                ),
            }));
        }

        function deleteClient(clientId) {
            setState((prev) => ({
                ...prev,
                clients: prev.clients.filter((item) => item.id !== clientId),
            }));
        }

        function createAppointment(payload) {
            const created = {
                id: crypto.randomUUID(),
                status: 'confirmed',
                source: payload.source || 'panel',
                createdAt: new Date().toISOString(),
                ...payload,
            };

            setState((prev) => {
                const existingClientIndex = prev.clients.findIndex(
                    (cli) => cli.phone === created.clientPhone
                );
                let nextClients = prev.clients;

                if (existingClientIndex === -1) {
                    nextClients = [
                        {
                            id: crypto.randomUUID(),
                            name: created.clientName,
                            phone: created.clientPhone,
                            visitsCount: 0,
                            lastVisit: '',
                            notes: created.notes || '',
                        },
                        ...prev.clients,
                    ];
                }

                return {
                    ...prev,
                    clients: nextClients,
                    appointments: [created, ...prev.appointments],
                };
            });

            return created;
        }

        function updateAppointment(appointmentId, payload) {
            setState((prev) => ({
                ...prev,
                appointments: prev.appointments.map((item) =>
                    item.id === appointmentId ? { ...item, ...payload } : item
                ),
            }));
        }

        function changeAppointmentStatus(appointmentId, nextStatus) {
            setState((prev) => {
                const target = prev.appointments.find((item) => item.id === appointmentId);
                if (!target) return prev;

                let nextClients = prev.clients;
                if (nextStatus === 'completed' && target.status !== 'completed') {
                    nextClients = prev.clients.map((cli) =>
                        cli.phone === target.clientPhone
                            ? {
                                ...cli,
                                visitsCount: Number(cli.visitsCount || 0) + 1,
                                lastVisit: target.date,
                            }
                            : cli
                    );
                }

                return {
                    ...prev,
                    clients: nextClients,
                    appointments: prev.appointments.map((item) =>
                        item.id === appointmentId ? { ...item, status: nextStatus } : item
                    ),
                };
            });
        }

        return {
            createService,
            updateService,
            toggleServiceActive,
            deleteService,
            updateScheduleDay,
            copyScheduleDayToActive,
            updateBookingRules,
            toggleEmergencyPause,
            addBlockedDate,
            removeBlockedDate,
            createClient,
            updateClient,
            deleteClient,
            createAppointment,
            updateAppointment,
            changeAppointmentStatus,
        };
    }, []);

    const activeServices = useMemo(
        () => state.services.filter((srv) => srv.isActive),
        [state.services]
    );

    function getSlotsForDate(dateISO, durationMinutes, ignoreAppointmentId = null) {
        return getAvailableSlots({
            dateISO,
            durationMinutes,
            schedule: state.schedule,
            rules: state.rules,
            blockedDates: state.blockedDates,
            appointments: state.appointments,
            ignoreAppointmentId,
        });
    }

    const value = {
        ...state,
        activeServices,
        getSlotsForDate,
        ...actions,
    };

    return <KorteContext.Provider value={value}>{children}</KorteContext.Provider>;
}
