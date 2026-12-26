// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { inspectAppointmentHistory } from '../utils/appointmentHistory';
import { useKorte } from '../context/useKorte';
import { Inicio } from './Inicio';
import { countdown } from './inicioModel';
import { formatTime12 } from '../utils/formatTime';

vi.mock('../context/useKorte', () => ({ useKorte: vi.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const date = '2027-01-04';
const tomorrow = '2027-01-05';
const appointment = {
    id: 'one', date, startTime: '10:30', clientName: 'Cliente de prueba', clientId: null,
    serviceId: 's', serviceName: 'Corte histórico', status: 'confirmed', durationMinutes: 45, price: 750.05,
};
const later = { ...appointment, id: 'two', date: tomorrow, clientName: 'Cliente de mañana', price: 950 };
let root;
let host;
const find = (selector) => host.querySelector(selector);
const next = () => find('[aria-label="Próxima cita"]');
const metrics = () => Object.fromEntries([...host.querySelectorAll('[aria-label="Resumen del día"] dt')]
    .map((label) => [label.textContent, label.nextElementSibling.textContent]));
const at = (iso) => {
    vi.setSystemTime(new Date(iso));
    act(() => window.dispatchEvent(new Event('focus')));
};

function mount(items = [], overrides = {}) {
    const appointmentHistory = inspectAppointmentHistory(items, []);
    const context = {
        appointmentHistory, appointments: appointmentHistory.appointments, integrity: { status: 'healthy', scheduleValid: true },
        shop: { name: 'Barbería de prueba', slug: 'local-prueba' },
        activeServices: [{ name: 'Completo', durationMinutes: 60 }, { name: 'Corte', durationMinutes: 25 }],
        schedule: [{ key: 'monday', closeTime: '18:00', isOpen: true }],
        rules: {}, paymentSettings: {}, managedPayments: [], managedRefunds: [], refundsVerifiable: true,
        getSlotsForDate: vi.fn(() => ({ slots: ['12:30', '13:00'] })),
        ...overrides,
    };
    useKorte.mockReturnValue(context);
    act(() => root.render(<MemoryRouter><Inicio /></MemoryRouter>));
    return context;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-04T10:20:00-04:00'));
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it.each([
    ['09:00', '9:00 a. m.'], ['12:00', '12:00 p. m.'], ['13:30', '1:30 p. m.'],
    ['18:00', '6:00 p. m.'], ['00:00', '12:00 a. m.'], ['24:00', ''],
])('presenta la hora civil %s sin desplazarla', (time, expected) => {
    expect(formatTime12(time)).toBe(expected);
});

it.each([
    ['08:30', 'En 2 h'], ['09:00', 'En 1 h 30 min'], ['10:15', 'En 15 min'],
    ['10:29', 'En 1 minuto'], ['10:30', 'Hora de inicio alcanzada'],
])('calcula el aviso a las %s con la hora de Santo Domingo', (time, expected) => {
    expect(countdown(appointment, new Date(date + 'T' + time + ':00-04:00'))).toBe(expected);
});

it('muestra una fecha una sola vez y cambia el año y el aviso a medianoche local', () => {
    at('2026-12-30T23:59:00-04:00');
    mount([{ ...appointment, date: '2027-01-01', startTime: '00:30' }]);
    expect(next().textContent.match(/viernes, 1 de enero de 2027/g)).toHaveLength(1);
    expect(next().textContent).not.toMatch(/Mañana|En |días/);
    at('2026-12-31T23:59:00-04:00');
    expect(next().textContent).toContain('Mañana');
    expect(next().textContent).toContain('2027');
    at('2027-01-01T00:00:00-04:00');
    expect(next().textContent).toContain('En 30 min');
    expect(next().textContent).not.toMatch(/Mañana|enero|2027/);
    expect(metrics()['Proyección del día']).toBe('RD$750.05');
});

it('distingue el fin del mes y muestra la medianoche como final del día siguiente', () => {
    at('2027-01-31T23:55:00-04:00');
    mount([{ ...appointment, date: '2027-02-01', startTime: '23:15' }]);
    expect(next().textContent).toContain('Mañana');
    expect(next().textContent).toContain('lunes, 1 de febrero');
    expect(next().textContent).not.toContain('2027');
    expect(next().textContent).toContain('12:00 a. m. del día siguiente · 45 min');
});

it.each([
    [{ schedule: [{ key: 'monday', isOpen: false }] }, 'Hoy no tienes jornada laboral.'],
    [{ schedule: [{ key: 'monday', isOpen: true, closeTime: '10:20' }] }, 'La jornada de hoy ha finalizado.'],
    [{ rules: { isEmergencyPaused: true } }, 'Las reservas están pausadas.'],
    [{ activeServices: [] }, 'No hay servicios disponibles para reservar.'],
    [{ getSlotsForDate: () => ({ slots: [] }) }, 'No quedan horarios disponibles para hoy.'],
    [{ getSlotsForDate: () => ({ slots: [], code: 'CORRUPT_STATE' }) }, 'Revisa los datos de la agenda antes de reservar.'],
])('distingue el estado diario con una próxima cita de mañana (%j)', (overrides, message) => {
    mount([later], overrides);
    expect(find('.inicio-agenda').textContent).toContain(message);
    expect(next().textContent).toContain(later.clientName);
    expect(find('.inicio-availability')).toBeNull();
});

it('mantiene las citas verificables con un horario dañado y una pausa simultánea', () => {
    mount([appointment], { integrity: { status: 'schedule-corrupt', scheduleValid: false }, rules: { isEmergencyPaused: true } });
    expect(find('.inicio-badge').textContent).toBe('Disponibilidad sin verificar');
    expect(find('.inicio-agenda').textContent).toContain(appointment.clientName);
    expect(next().textContent).toContain(appointment.clientName);
});

it('conserva la lista legible si los datos quedan desactualizados sin habilitar cobros ni finalización', () => {
    mount([{ ...appointment, startTime: '09:00' }, later], { integrity: { status: 'stale', scheduleValid: true } });
    expect(find('.inicio-agenda').textContent).toContain(appointment.clientName);
    expect(find('.inicio-agenda button')).toBeNull();
    expect(next().textContent).toContain(later.clientName);
    expect(next().textContent).toContain('Pago sin verificar');
    expect(host.textContent).toContain('Los datos pueden estar desactualizados');
    expect(Object.values(metrics())).toEqual(Array(4).fill('Sin verificar'));
});

it('evita atribuir como completadas las canceladas y las jornadas mixtas', () => {
    const cancelled = { ...appointment, status: 'cancelled' };
    mount([cancelled]);
    expect(find('.inicio-agenda').textContent).toContain('Todas las citas de hoy fueron canceladas.');
    expect(metrics()['Proyección del día']).toBe('RD$0');
    mount([cancelled, { ...appointment, id: 'done', status: 'completed' }]);
    expect(find('.inicio-agenda').textContent).not.toMatch(/todas/i);
    expect(find('.inicio-agenda').textContent).toContain('Completada');
});

it('agrupa por duración y deja consultar los servicios compatibles del primer espacio parcial', () => {
    const getSlotsForDate = vi.fn((_, duration) => ({ slots: duration === 60 ? ['14:00'] : ['13:30', '14:00'] }));
    mount([], { getSlotsForDate, activeServices: [
        { name: 'Completo', durationMinutes: 60 }, { name: 'Corte', durationMinutes: 25 }, { name: 'Barba', durationMinutes: 25 },
    ] });
    expect(getSlotsForDate).toHaveBeenCalledTimes(2);
    const summary = find('.inicio-availability summary');
    expect(summary.textContent).toContain('1:30 p. m.');
    expect(summary.textContent).toContain('Disponibilidad parcial');
    act(() => summary.click());
    expect(find('.inicio-availability').open).toBe(true);
    expect(find('.inicio-availability li').textContent).toBe('1:30 p. m. · Corte, Barba');
    expect(find('.inicio-availability li:last-child').textContent).toBe('2:00 p. m. · Todos los servicios');
});

it('proyecta servicios cobrados y sin cobrar más confirmadas incluso pasadas, sin sumar anticipos', () => {
    const items = [
        { ...appointment, id: 'paid', status: 'completed', startTime: '07:00', price: 2500, paymentId: 'p' },
        { ...appointment, id: 'unpaid', status: 'completed', startTime: '08:00', price: 500 },
        { ...appointment, id: 'due', startTime: '09:00', price: 1000.01 },
        { ...appointment, price: 1999.99 }, later,
    ];
    const managedPayments = [{ payment: { id: 'p', status: 'verified', totalCents: 250000,
        allocations: [{ appointmentId: 'paid', amountCents: 250000 }], verification: { receivedAt: '2027-01-04T11:30:00Z' } } }];
    mount(items, { managedPayments });
    expect(Object.values(metrics())).toEqual(['RD$2,500', 'RD$6,000', '2', 'RD$500']);
    expect(find('.inicio-secondary').textContent).toContain('Los anticipos y cobros no se suman otra vez');
    mount(items.map((item) => item.id === 'due' ? { ...item, status: 'completed' } : item), { managedPayments });
    expect(Object.values(metrics())).toEqual(['RD$2,500', 'RD$6,000', '1', 'RD$1,500.01']);
    mount(items.map((item) => item.id === 'due' ? { ...item, status: 'cancelled' } : item), { managedPayments });
    expect(Object.values(metrics())).toEqual(['RD$2,500', 'RD$4,999.99', '1', 'RD$500']);
});

it('señala una suma fuera de precisión segura sin perder el recuento de citas', () => {
    mount(['a', 'b'].map((id) => ({ ...appointment, id, price: 50000000000000 })));
    expect(metrics()['Proyección del día']).toBe('Sin verificar');
    expect(metrics()['Citas pendientes']).toBe('2');
});

it('destaca el turno histórico y al llegar su hora mantiene la cita pendiente sin asumir atención', () => {
    const changeAppointmentStatus = vi.fn(() => ({ ok: false, error: 'No se pudo guardar.' }));
    mount([later, appointment], { changeAppointmentStatus });
    expect(next().textContent).toContain('En 10 min');
    for (const selector of ['.inicio-hero', '.inicio-row details']) {
        const detail = find(selector);
        const summary = detail.querySelector('summary');
        expect(summary.textContent).toContain('10:30 a. m.');
        expect(summary.textContent).toContain('Corte histórico');
        expect(summary.textContent).toContain('RD$750.05');
        expect(summary.textContent).not.toMatch(/11:15|45 min/);
        act(() => summary.click());
        expect(detail.open).toBe(true);
        expect(detail.textContent).toContain('10:30 a. m. – 11:15 a. m. · 45 min');
        act(() => summary.click());
    }
    expect(next().textContent).toContain('RD$750.05');
    expect(metrics()['Proyección del día']).toBe('RD$750.05');
    expect(find('.inicio-agenda button')).toBeNull();
    at('2027-01-04T10:29:45-04:00');
    expect(next().textContent).toContain('En 1 minuto');
    act(() => vi.advanceTimersByTime(15000));
    expect(next().textContent).toContain(later.clientName);
    expect(next().querySelector('time[datetime="2027-01-05"]')).toBeTruthy();
    expect(metrics()['Citas pendientes']).toBe('1');
    expect(metrics()['Proyección del día']).toBe('RD$750.05');
    expect(next().textContent).toContain('Mañana');
    expect(find('.inicio-agenda summary').textContent).toContain('Hora de inicio alcanzada');
    expect(changeAppointmentStatus).not.toHaveBeenCalled();
    act(() => find('.inicio-agenda summary').click());
    act(() => find('.inicio-agenda button').click());
    expect(changeAppointmentStatus).toHaveBeenCalledWith('one', 'completed');
    expect(find('[role="alert"]').textContent).toBe('No se pudo guardar.');
});

it('cambia fecha, agenda y proyección a medianoche de Santo Domingo, no a medianoche UTC', () => {
    mount([later, { ...appointment, status: 'completed' }]);
    at('2027-01-05T03:59:59Z');
    expect(find('header time').dateTime).toBe(date);
    expect(metrics()['Cobros pendientes']).toBe('RD$750.05');
    expect(metrics()['Proyección del día']).toBe('RD$750.05');
    expect(find('.inicio-badge').textContent).toBe('Jornada finalizada');
    expect(find('.inicio-agenda').textContent).toContain('Has completado todas tus citas de hoy.');
    at('2027-01-05T04:00:00Z');
    expect(find('header time').dateTime).toBe(tomorrow);
    expect(metrics()['Cobros pendientes']).toBe('RD$0');
    expect(metrics()['Proyección del día']).toBe('RD$950');
    expect(find('.inicio-agenda').textContent).toContain(later.clientName);
    expect(find('.inicio-badge').textContent).not.toContain('Jornada finalizada');
});

it('ofrece una sola acción para ver la agenda libre y consulta todas las duraciones activas', () => {
    const { getSlotsForDate } = mount();
    expect(find('h1').textContent).toBe('Barbería de prueba');
    expect(next().textContent).toContain('Sin próximas citas');
    expect(find('.inicio-agenda').textContent).toContain('Tu agenda está libre hoy.');
    expect(host.querySelectorAll('a[href="/calendario"]')).toHaveLength(1);
    expect(find('[aria-labelledby="inicio-agenda-heading"] a').pathname).toBe('/calendario');
    expect(find('a[href="/citas"]')).toBeNull();
    expect(find('a[href="/estadisticas"]')).toBeTruthy();
    expect(getSlotsForDate).toHaveBeenCalledWith(date, 25, null, new Date());
    expect(getSlotsForDate).toHaveBeenCalledWith(date, 60, null, new Date());
    expect(find('.inicio-availability summary').textContent).toBe('Próximo horario libre · 12:30 p. m.');
    expect(find('.inicio-availability p').textContent).toContain('Todos los servicios');
    expect(find('.inicio-availability li').textContent).toBe('12:30 p. m.');
    expect(find('[aria-label="Horas de inicio disponibles"]').textContent).toContain('12:30');
    expect(find('[aria-label="Resumen financiero"]').closest('details').open).toBe(false);
});

it('excluye cancelaciones y retenciones de la proyección y conserva la pausa de emergencia', () => {
    const { getSlotsForDate } = mount([
        { ...appointment, status: 'held', paymentId: 'p' },
        { ...appointment, id: 'other', status: 'cancelled' },
    ], { rules: { isEmergencyPaused: true } });
    expect(getSlotsForDate).not.toHaveBeenCalled();
    expect(find('header').textContent).toContain('Reservas pausadas');
    expect(next().querySelector('details')).toBeNull();
    expect(metrics()['Citas pendientes']).toBe('0');
    expect(metrics()['Proyección del día']).toBe('RD$0');
    expect(find('.inicio-agenda').textContent).toContain('Retenida');
    expect(find('.inicio-agenda').textContent).toContain('Cancelada');
});

it('no presenta importes desconocidos como ceros y mantiene disponibles las citas verificables', () => {
    mount([appointment, { ...appointment, price: null, id: 'invalid' }]);
    expect(find('[role="alert"]').textContent).toContain('no se pueden verificar');
    expect(Object.values(metrics())).toEqual(Array(4).fill('Sin verificar'));
    expect(next().textContent).toContain(appointment.clientName);
});

it('atribuye el cobro a su fecha efectiva y distingue anticipos, cobros sin fecha y servicios pendientes', () => {
    const receipt = (appointmentId, totalCents, receivedAt) => ({
        payment: { id: appointmentId, status: 'verified', totalCents, verification: { receivedAt },
            allocations: [{ appointmentId, amountCents: totalCents }] },
    });
    mount([{ ...appointment, paymentId: 'one' }, { ...later, paymentId: 'two' }], { managedPayments: [
        receipt('one', 75005, '2027-01-04T03:59:00Z'),
        receipt('two', 95000, '2027-01-04T04:00:00Z'),
        receipt('legacy', 12300, null),
    ] });
    expect(metrics()['Cobrado hoy']).toBe('RD$950');
    expect(metrics()['Proyección del día']).toBe('RD$750.05');
    expect(find('[aria-label="Resumen del día"]').textContent).toContain('cobros sin fecha efectiva');
    at('2027-01-04T10:30:00-04:00');
    expect(find('.inicio-agenda button').textContent).toBe('Completar cita pagada');
    expect(metrics()['Cobros pendientes']).toBe('RD$0');
});

it('separa la incertidumbre de pagos de la proyección histórica y conserva céntimos largos', () => {
    mount([{ ...appointment, price: 1234567890.09 }], { paymentHistoryIssues: true, refundsVerifiable: false });
    expect(metrics()['Cobrado hoy']).toBe('Sin verificar');
    expect(metrics()['Cobros pendientes']).toBe('Sin verificar');
    expect(metrics()['Proyección del día']).toBe('RD$1,234,567,890.09');
    expect(find('[aria-label="Resumen del día"] dl').dataset.size).toBe('long');
    expect(next().textContent).toContain('Pago sin verificar');
    expect(find('[aria-label="Resumen financiero"]').textContent).toContain('Sin verificar');
});

it('ofrece una URL seleccionable si falla el portapapeles y confirma el reintento', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    mount();
    const copy = find('button[aria-label="Copiar enlace de reservas"]');
    await act(async () => copy.click());
    const field = find('input[aria-label="Enlace de reservas"]');
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe(window.location.origin + '/reservar/local-prueba');
    expect(writeText).toHaveBeenCalledWith(field.value);
    await act(async () => copy.click());
    expect(find('input')).toBeNull();
    expect(find('header [role="status"]').textContent).toContain('copiado');
});
