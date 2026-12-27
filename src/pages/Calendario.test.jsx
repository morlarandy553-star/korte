// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { useKorte } from '../context/useKorte';
import { Calendario } from './Calendario';
import { Citas } from './Citas';
import { Reservar } from './Reservar';
import { Inicio } from './Inicio';
import { Estadisticas } from './Estadisticas';
import { getAppointmentServiceTerms } from '../utils/appointmentService';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const storageKey = 'korte_app_state_v1';
const date = '2027-01-04';
const keys = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const schedule = keys.map((key) => ({
    key, label: key, isOpen: key === 'monday', openTime: '09:00', closeTime: '20:00', breaks: [],
}));
const service = (minutes, isActive = true) => ({
    id: String(minutes), name: `Corte ${minutes}`, durationMinutes: minutes, price: 500, isActive,
});
const confirmed = (id, clientName, startTime, durationMinutes = 30) => ({
    id, clientId: null, clientName, startTime, durationMinutes, date, status: 'confirmed',
    price: 500, serviceId: '30', serviceName: 'Corte', bufferMinutes: 0,
});
const morningAppointments = [
    confirmed('a', 'Alberto', '10:00'),
    confirmed('g', 'Gedalias', '10:30'),
];

describe('Calendario con el motor de reservas', () => {
    let host;
    let root;
    let context;

    function Fixture({ includePublic, showCitas, includeReports }) {
        context = useKorte();
        return <>{showCitas ? <Citas /> : <Calendario />}{includePublic && <Reservar />}
            {includeReports && <MemoryRouter><Inicio /><Estadisticas /></MemoryRouter>}</>;
    }

    function mount(overrides = {}, views = {}) {
        localStorage.setItem(storageKey, JSON.stringify({
            schedule, rules: { slotStepMinutes: 30, bufferMinutes: 0, minLeadMinutes: 0 },
            appointments: morningAppointments, services: [service(30)], ...overrides,
        }));
        renderCalendar(views);
    }

    function renderCalendar(views = {}) {
        act(() => root.render(<KorteProvider><Fixture {...views} /></KorteProvider>));
        // Las regresiones de A8.4.2.1 recorren la cronología completa.
        if (!views.showCitas && !views.defaultView) clickButton('Agenda');
    }

    function row(time) {
        return host.querySelector(`.agenda-timeline [data-start="${time}"]:not([data-kind="now"])`) ??
            host.querySelector(`.agenda-reason time[datetime="${time}"]`)?.closest('p');
    }

    function blockOptions(button) {
        act(() => button.click());
        const options = [...host.querySelectorAll('#appt-start-time option')].map((option) => option.value).filter(Boolean);
        act(() => host.querySelector('[aria-label="Cerrar formulario de cita"]').click());
        return options;
    }

    function availableTimes() {
        return [...host.querySelectorAll('.agenda-free button')].flatMap(blockOptions);
    }

    function bookButton(time) {
        const block = [...host.querySelectorAll('.agenda-free')].find((node) => {
            const [start, end] = node.querySelectorAll('time');
            return start.dateTime <= time && time < end.dateTime;
        });
        const button = block?.querySelector('button');
        return button && blockOptions(button).includes(time) ? button : null;
    }

    function openBlock(time) {
        const button = bookButton(time);
        act(() => button.click());
        setField('#appt-start-time', time);
    }

    function appointmentAction(label) {
        return host.querySelector(`button[aria-label="${label}"]`);
    }

    function clickButton(label) {
        const button = [...host.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
        act(() => button.click());
    }

    function setField(selector, value) {
        const input = host.querySelector(selector);
        act(() => {
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
            const event = input instanceof HTMLSelectElement ? 'change' : 'input';
            input.dispatchEvent(new Event(event, { bubbles: true }));
        });
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2027-01-04T08:00:00-04:00'));
        localStorage.clear();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it.each([
        [30, 0, true, true],
        [30, 5, false, false],
        [25, 5, true, false],
    ])('con servicio de %i minutos y margen histórico de %i muestra solo los inicios permitidos', (minutes, buffer, before, after) => {
        mount({
            services: [service(minutes)],
            appointments: morningAppointments.map((item) => ({ ...item, bufferMinutes: buffer })),
        });
        expect(Boolean(bookButton('09:30'))).toBe(before);
        expect(Boolean(bookButton('11:00'))).toBe(after);
        expect(bookButton('11:30')).not.toBeNull();
        expect(row('11:00').textContent.includes('Margen entre citas')).toBe(!after);
        expect(row('10:00').textContent).toContain('Alberto');
        expect(row('10:30').textContent).toContain('Gedalias');
    });

    it('ofrece solo servicios compatibles y representa una cita larga en los intervalos que ocupa', () => {
        mount({
            services: [service(60), service(25), service(20, false)],
            rules: { slotStepMinutes: 15, bufferMinutes: 5 },
            appointments: [{ ...confirmed('long', 'Alberto', '10:00', 60), bufferMinutes: 5 }],
        });
        expect(availableTimes()).toContain('09:30');
        expect(row('10:00').textContent).toContain('60 min');
        expect(bookButton('10:30')).toBeNull();
        expect(row('11:00').textContent).toContain('Margen entre citas');
        expect(bookButton('11:30')).not.toBeNull();

        openBlock('09:30');
        expect([...host.querySelectorAll('#appt-service input[type="checkbox"]')].map((item) => item.dataset.serviceId)).toEqual(['25']);
        expect(host.querySelector('#appt-date').readOnly).toBe(true);
        expect(host.querySelector('#appt-start-time').tagName).toBe('SELECT');
        expect(host.querySelector('#appt-start-time').value).toBe('09:30');
    });

    it('ignora cambios del margen obsoleto y mantiene el recuento semanal', () => {
        const appointments = morningAppointments.map((item) => ({ ...item, bufferMinutes: 5 }));
        mount({ appointments });
        expect(availableTimes()).not.toContain('11:00');
        act(() => context.updateBookingRules({ bufferMinutes: 0 }));
        const starts = availableTimes();
        expect(starts).not.toContain('11:00');
        expect(starts).toEqual(context.getSlotsForDate(date, 30).slots);
        expect(context.appointments).toEqual(appointments);
        expect(JSON.parse(localStorage.getItem(storageKey)).appointments).toEqual(appointments);
        clickButton('Vista semanal');
        const monday = host.querySelector('.calendario-week-col');
        expect(monday.textContent).toContain(`${starts.length} horas disponibles`);
        expect(monday.textContent).toContain('Alberto');
        expect(monday.textContent).toContain('Gedalias');
        act(() => monday.querySelector('button').click());
        expect(row('11:00').textContent).toContain('Margen entre citas');
    });

    it('conserva intervalos para varios descansos y bloqueos por horas', () => {
        mount({
            schedule: schedule.map((day) => day.key === 'monday' ? {
                ...day,
                breaks: [
                    { id: 'lunch', startTime: '12:00', endTime: '12:30', label: 'Almuerzo' },
                    { id: 'rest', startTime: '14:00', endTime: '14:30', label: 'Pausa' },
                ],
            } : day),
            blockedDates: [{ mode: 'hours', startDate: date, startTime: '15:00', endTime: '15:30', reason: 'Personal' }],
        });
        expect(row('12:00').textContent).toContain('Descanso · Almuerzo');
        expect(row('14:00').textContent).toContain('Descanso · Pausa');
        expect(row('15:00').textContent).toContain('Bloqueado · Personal');
        for (const time of ['12:00', '14:00', '15:00']) expect(bookButton(time)).toBeNull();
        expect(bookButton('15:30')).not.toBeNull();
    });

    it('aplica los bloqueos de varios días en ambas vistas y conserva los intervalos y citas', () => {
        mount({ blockedDates: [{ mode: 'full-day', startDate: '2027-01-03', endDate: date, reason: 'Feriado' }] });
        expect(host.querySelector('.agenda-notice').textContent).toContain('Día bloqueado · Feriado');
        expect(bookButton('09:00')).toBeNull();
        expect(row('10:00').textContent).toContain('Alberto');
        clickButton('Vista semanal');
        expect(host.querySelector('.calendario-week-col').textContent).toContain('Feriado');
        expect(host.querySelector('.calendario-week-col').textContent).toContain('Alberto');
    });

    it('bloquea reservas en las dos vistas con un horario corrupto y mantiene las citas visibles', () => {
        mount({ schedule: schedule.slice(1) });
        expect(host.querySelector('[role="alert"]')).not.toBeNull();
        expect(bookButton('09:00')).toBeNull();
        expect(host.textContent).toContain('Alberto');
        clickButton('Vista semanal');
        expect(host.textContent).toContain('Disponibilidad sin verificar');
        expect(host.textContent).toContain('Gedalias');
    });

    it('conserva las filas sin ofrecer servicios inactivos', () => {
        mount({ services: [service(30, false)] });
        expect(row('11:00').textContent).toContain('Sin servicios activos');
        expect(bookButton('11:00')).toBeNull();
    });

    it('aplica anticipación y pausa sin ocultar los intervalos', () => {
        mount({ rules: { slotStepMinutes: 30, bufferMinutes: 0, minLeadMinutes: 90 } });
        expect(row('09:00').textContent).toContain('anticipación mínima');
        expect(bookButton('09:00')).toBeNull();
        expect(bookButton('11:00')).not.toBeNull();
        act(() => context.toggleEmergencyPause());
        expect(row('11:00').textContent).toContain('Agenda pausada');
        expect(bookButton('11:00')).toBeNull();
    });

    it('ofrece la primera media hora civil y muestra la cita histórica anterior a la cuadrícula', () => {
        const selectedService = service(20);
        const historical = { ...confirmed('legacy-opening', 'Alberto', '09:15', 10), bufferMinutes: 5 };
        mount({
            schedule: schedule.map((day) => day.key === 'monday' ? { ...day, openTime: '09:15' } : day),
            services: [selectedService],
            appointments: [historical],
        }, { includePublic: true });

        expect(row('09:15').textContent).toContain('Alberto');
        expect(appointmentAction('Reprogramar cita de Alberto')).not.toBeNull();
        expect(bookButton('09:30')).not.toBeNull();
        expect([...host.querySelectorAll('.reservar-slot')].slice(0, 2).map((slot) => slot.textContent.trim()))
            .toEqual(['09:30', '10:00']);
        expect(context.getSlotsForDate(date, 10, historical.id).slots).toContain('09:15');

        const payload = {
            ...getAppointmentServiceTerms(selectedService), date, clientName: 'Ana', clientPhone: '8095550123',
        };
        act(() => {
            expect(context.createAppointment({ ...payload, startTime: '09:45' }))
                .toMatchObject({ ok: false, code: 'SLOT_UNAVAILABLE' });
            expect(context.createAppointment({ ...payload, startTime: '09:30' }))
                .toMatchObject({ ok: true, appointment: { startTime: '09:30', durationMinutes: 20, bufferMinutes: 0 } });
        });
        expect(JSON.parse(localStorage.getItem(storageKey)).appointments).toContainEqual(historical);
    });

    it('conserva citas fuera de la cuadrícula civil', () => {
        mount({
            services: [service(15)],
            appointments: [confirmed('off-grid', 'Alberto', '09:20')],
        });
        expect(row('09:20').textContent).toContain('Alberto');
        expect(bookButton('09:00')).not.toBeNull();

        act(() => context.updateBookingRules({ slotStepMinutes: 25 }));
        expect(row('09:25')).toBeUndefined();
        expect(row('09:20').textContent).toContain('Alberto');
        expect(bookButton('09:30')).toBeNull();
        expect(bookButton('10:00')).not.toBeNull();
    });

    it('permite editar una cita individual fuera de la cuadrícula y conserva su margen', () => {
        const historical = { ...confirmed('legacy', 'Alberto', '10:15', 45), bufferMinutes: 5 };
        mount({ appointments: [historical], rules: { slotStepMinutes: 15, bufferMinutes: 0 } });
        expect(context.getSlotsForDate(date, 45, historical.id).slots).toContain('10:15');
        act(() => {
            expect(context.updateAppointment(historical.id, { startTime: '11:15' }))
                .toMatchObject({ ok: false, code: 'SLOT_UNAVAILABLE' });
            expect(context.updateAppointment(historical.id, { notes: 'Confirmada por teléfono' }).ok).toBe(true);
        });
        expect(JSON.parse(localStorage.getItem(storageKey)).appointments)
            .toEqual([{ ...historical, notes: 'Confirmada por teléfono' }]);
    });

    it('pide otra selección si el servicio deja de caber con el formulario abierto', () => {
        mount({ services: [service(30), service(25)] });
        openBlock('09:30');
        setField('#appt-client-name', 'Cliente');
        expect(host.querySelector('#appt-service input[data-service-id="30"]').checked).toBe(true);
        act(() => context.updateService('30', { durationMinutes: 35 }));

        expect(host.querySelector('#appt-client-name').value).toBe('Cliente');
        expect([...host.querySelectorAll('#appt-service input[type="checkbox"]')].map((item) => item.dataset.serviceId)).toEqual(['25']);
        expect(host.querySelector('[role="dialog"] button[type="submit"]').disabled).toBe(true);
    });

    it('mantiene el formulario y muestra el rechazo si falla el guardado', () => {
        mount();
        openBlock('11:00');
        setField('#appt-client-name', 'Cliente');
        setField('#appt-client-phone', '8095550123');
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Escritura fallida'); });
        clickButton('Agendar cita');
        expect(host.querySelector('[role="dialog"] [role="alert"]').textContent).toBe('Escritura fallida');
        expect(host.querySelector('#appt-client-name').value).toBe('Cliente');
        expect(host.textContent).not.toContain('Cita confirmada para Cliente');
    });

    it('Citas lista los inicios del motor al cambiar el servicio y la fecha', () => {
        mount({ services: [service(30), service(45)] }, { showCitas: true });
        clickButton('+ Nueva cita');
        const start = host.querySelector('#appt-start-time');
        const offeredTimes = () => [...start.options].map((option) => option.value).filter(Boolean);
        const submit = host.querySelector('[role="dialog"] button[type="submit"]');

        expect(offeredTimes()).toEqual(context.getSlotsForDate(date, 30).slots);
        expect(offeredTimes()).toContain('09:30');
        setField('#appt-start-time', '09:30');
        setField('#appt-client-name', 'Ana');
        expect(submit.disabled).toBe(true);
        setField('#appt-client-phone', '8095550123');
        expect(submit.disabled).toBe(false);

        act(() => host.querySelector('#appt-service input[data-service-id="45"]').click());
        expect(offeredTimes()).toEqual(context.getSlotsForDate(date, 45).slots);
        expect(offeredTimes()).not.toContain('09:30');
        expect(submit.disabled).toBe(true);

        setField('#appt-date', '2027-01-05');
        expect(offeredTimes()).toEqual([]);
        expect(host.querySelector('#appt-start-time-error').textContent).toContain('cerrada');
        expect(submit.disabled).toBe(true);
        expect(host.querySelector('#appt-client-name').value).toBe('Ana');
    });

    it.each(['Citas', 'Calendario'])('revalida en %s si la hora vence justo antes de guardar', (page) => {
        vi.setSystemTime(new Date('2027-01-04T08:59:59-04:00'));
        const showCitas = page === 'Citas';
        mount({ appointments: [] }, { showCitas });
        if (showCitas) {
            clickButton('+ Nueva cita');
            setField('#appt-start-time', '09:00');
        } else {
            openBlock('09:00');
        }
        setField('#appt-client-name', 'Ana');
        setField('#appt-client-phone', '8095550123');
        setField('#appt-notes', 'Conservar notas');
        const dialog = host.querySelector('[role="dialog"]');
        const submit = dialog.querySelector('button[type="submit"]');
        expect(submit.disabled).toBe(false);
        const raw = localStorage.getItem(storageKey);

        vi.setSystemTime(new Date('2027-01-04T09:00:01-04:00'));
        act(() => submit.click());

        expect(localStorage.getItem(storageKey)).toBe(raw);
        expect(context.appointments).toEqual([]);
        expect(dialog.querySelectorAll('[role="alert"]')).toHaveLength(1);
        expect(dialog.textContent).toContain('El horario ya pasó');
        expect(dialog.querySelector('#appt-client-name').value).toBe('Ana');
        expect(dialog.querySelector('#appt-client-phone').value).toBe('8095550123');
        expect(dialog.querySelector('#appt-notes').value).toBe('Conservar notas');
        expect(submit.disabled).toBe(true);
        if (!showCitas) clickButton('Cambiar fecha u hora');
        expect(dialog.querySelector('#appt-start-time option[value="09:00"]')).toBeNull();
        setField('#appt-start-time', '09:30');
        act(() => submit.click());
        expect(context.appointments[0]).toMatchObject({ clientName: 'Ana', startTime: '09:30', notes: 'Conservar notas' });
    });

    it.each(['Vista diaria', 'Vista semanal'])('reprograma desde %s con el historial y la duración original', (view) => {
        const client = { id: 'c1', name: 'Ana', phone: '+18095550123', visitsCount: 0 };
        const historical = { ...confirmed('original', client.name, '10:00', 45), clientId: client.id,
            clientPhone: client.phone, serviceId: 'retirado', serviceName: 'Corte histórico', price: 350 };
        mount({ appointments: [historical, confirmed('other', 'Luis', '11:00')], clients: [client] });
        if (view === 'Vista semanal') clickButton(view);
        act(() => appointmentAction('Reprogramar cita de Ana').click());
        const start = host.querySelector('#appt-start-time');
        expect([...start.options].map((option) => option.value).filter(Boolean))
            .toEqual(context.getSlotsForDate(date, 45, historical.id).slots);
        expect(start.value).toBe('10:00');
        expect(start.querySelector('option[value="10:30"]')).toBeNull();
        setField('#appt-start-time', '11:30');
        clickButton('Guardar cambios');
        expect(context.appointments[0]).toEqual({ ...historical, startTime: '11:30', notes: '' });
        expect(context.clients).toEqual([client]);
        expect(host.querySelector('[role="dialog"]')).toBeNull();
        expect(host.textContent).toContain('reprogramada para las 11:30');
    });

    it('reprogramar conserva la cita original si el nuevo turno deja de estar libre', () => {
        mount();
        act(() => appointmentAction('Reprogramar cita de Alberto').click());
        setField('#appt-start-time', '09:30');
        setField('#appt-notes', 'Nota de reprogramación');
        act(() => context.updateBookingRules({ minLeadMinutes: 120 }));

        const dialog = host.querySelector('[role="dialog"]');
        expect(dialog.querySelector('#appt-start-time option[value="09:30"]')).toBeNull();
        expect(dialog.querySelector('button[type="submit"]').disabled).toBe(true);
        act(() => dialog.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        expect(context.appointments).toEqual(morningAppointments);
        expect(dialog.querySelector('#appt-notes').value).toBe('Nota de reprogramación');
        expect(dialog.querySelector('#appt-start-time-error').textContent).toContain('ya no está disponible');
    });

    it.each(['Citas', 'Vista diaria', 'Vista semanal'])('pide confirmación sin vencimiento y permite volver desde %s', (view) => {
        const showCitas = view === 'Citas';
        mount({}, { showCitas });
        if (view === 'Vista semanal') clickButton(view);
        const cancel = appointmentAction('Cancelar cita de Alberto');
        const confirm = () => appointmentAction('Confirmar cancelación de cita de Alberto');
        const raw = localStorage.getItem(storageKey);

        act(() => cancel.click());
        expect(document.activeElement.textContent).toBe('Volver');
        act(() => vi.advanceTimersByTime(16_000));
        expect(cancel.getAttribute('aria-expanded')).toBe('true');
        expect(confirm()).not.toBeNull();
        clickButton('Volver');
        expect(document.activeElement).toBe(cancel);
        expect(confirm()).toBeNull();
        expect(localStorage.getItem(storageKey)).toBe(raw);

        act(() => cancel.click());
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Escritura fallida'); });
        act(() => confirm().click());
        expect(host.querySelector('[role="alert"]').textContent).toBe('Escritura fallida');
        expect(context.appointments[0].status).toBe('confirmed');
        expect(localStorage.getItem(storageKey)).toBe(raw);
        expect(host.textContent).not.toContain('Cita de Alberto cancelada.');

        write.mockRestore();
        act(() => confirm().click());
        expect(context.appointments[0].status).toBe('cancelled');
        expect(JSON.parse(localStorage.getItem(storageKey)).appointments[0].status).toBe('cancelled');
        expect(host.textContent).toContain('Cita de Alberto cancelada.');
        expect(confirm()).toBeNull();
        if (view === 'Vista diaria') expect(bookButton('10:00')).not.toBeNull();
    });

    it('permite cambiar la hora sin perder el contacto si aumenta la duración en Calendario', () => {
        mount({ services: [service(20)], rules: { slotStepMinutes: 15, bufferMinutes: 10, minLeadMinutes: 0 } });
        openBlock('19:30');
        setField('#appt-client-name', 'Ana');
        setField('#appt-client-phone', '8095550123');
        setField('#appt-notes', 'Mantener el largo');
        act(() => { context.updateService('20', { durationMinutes: 45 }); });

        const dialog = host.querySelector('[role="dialog"]');
        expect(dialog.textContent).toContain('45 min');
        expect(dialog.querySelector('button[type="submit"]').disabled).toBe(true);
        clickButton('Aceptar condiciones actualizadas');
        expect(dialog.querySelector('button[type="submit"]').disabled).toBe(true);
        clickButton('Cambiar fecha u hora');
        expect(dialog.querySelector('#appt-start-time').tagName).toBe('SELECT');
        expect(dialog.querySelector('#appt-start-time option[value="19:30"]')).toBeNull();
        expect(dialog.querySelector('button[type="submit"]').disabled).toBe(true);
        expect(dialog.querySelector('#appt-notes').value).toBe('Mantener el largo');
        setField('#appt-start-time', '19:00');
        clickButton('Agendar cita');
        expect(context.appointments[0]).toMatchObject({
            serviceId: '20', durationMinutes: 45, startTime: '19:00', bufferMinutes: 10, clientName: 'Ana',
        });
        expect(JSON.parse(localStorage.getItem(storageKey)).appointments[0]).toEqual(context.appointments[0]);
        expect(host.querySelector('[role="dialog"]')).toBeNull();
    });

    it('Citas y Reservar muestran la tarifa nueva y exigen aceptarla antes de guardar', () => {
        mount({ appointments: [] }, { includePublic: true, showCitas: true });
        clickButton('+ Nueva cita');
        setField('#appt-client-name', 'Ana');
        setField('#appt-client-phone', '8095550123');
        setField('#appt-start-time', '11:30');
        setField('#pub-client-name', 'Luis');
        setField('#pub-client-phone', '8095550199');
        act(() => { [...host.querySelectorAll('.reservar-slot')].find((button) => button.textContent === '11:00').click(); });
        act(() => { context.updateService('30', { price: 725 }); });

        const dialog = host.querySelector('[role="dialog"]');
        const publicForm = host.querySelector('.reservar-form');
        for (const form of [dialog, publicForm]) {
            expect(form.textContent).toContain('725');
            expect(form.querySelector('button[type="submit"]').disabled).toBe(true);
            const bookingForm = form.matches('form') ? form : form.querySelector('form');
            act(() => { bookingForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
        }
        expect(context.appointments).toEqual([]);
        for (const form of [dialog, publicForm]) {
            const accept = [...form.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Aceptar condiciones actualizadas');
            act(() => accept.click());
            act(() => form.querySelector('button[type="submit"]').click());
        }
        expect(context.appointments).toEqual([
            expect.objectContaining({ serviceId: '30', price: 725, durationMinutes: 30, clientName: 'Luis', source: 'whatsapp_link' }),
            expect.objectContaining({ serviceId: '30', price: 725, durationMinutes: 30, clientName: 'Ana', source: 'panel' }),
        ]);
        expect(host.querySelector('.reservar-receipt')).not.toBeNull();
    });

    it('no reemplaza un servicio retirado ni lo vuelve a seleccionar al reactivarlo', () => {
        mount({ appointments: [], services: [service(30), service(20)] }, { includePublic: true, showCitas: true });
        clickButton('+ Nueva cita');
        setField('#appt-client-name', 'Ana');
        setField('#pub-client-name', 'Luis');
        setField('#pub-client-notes', 'Mis notas');
        act(() => { context.toggleServiceActive('30'); });

        const publicForm = host.querySelector('.reservar-form');
        const publicSelection = () => publicForm.querySelector('.reservar-service-option[aria-checked="true"]');
        expect(host.querySelector('#appt-service input:checked')).toBeNull();
        expect(publicSelection()).toBeNull();
        expect(publicForm.textContent).toContain('El servicio seleccionado ya no está disponible');
        expect(host.querySelector('#appt-client-name').value).toBe('Ana');
        expect(host.querySelector('#pub-client-name').value).toBe('Luis');
        expect(host.querySelector('#pub-client-notes').value).toBe('Mis notas');
        act(() => { context.toggleServiceActive('30'); });
        expect(host.querySelector('#appt-service input:checked')).toBeNull();
        expect(publicSelection()).toBeNull();
        expect(context.appointments).toEqual([]);

        act(() => host.querySelector('#appt-service input[data-service-id="20"]').click());
        const alternative = [...publicForm.querySelectorAll('.reservar-service-option')].find((button) => button.textContent.includes('Corte 20'));
        act(() => alternative.click());
        expect(host.querySelector('#appt-service input[data-service-id="20"]').checked).toBe(true);
        expect(publicSelection()).toBe(alternative);
    });

    it('Reserva pública conserva el formulario al perder el último servicio y al fallar el guardado', () => {
        mount({ appointments: [], services: [service(20)] }, { includePublic: true });
        const publicForm = host.querySelector('.reservar-form');
        const slot = (time) => [...publicForm.querySelectorAll('.reservar-slot')].find((button) => button.textContent === time);
        act(() => slot('19:30').click());
        setField('#pub-client-name', 'Ana');
        setField('#pub-client-phone', '8095550123');
        setField('#pub-client-notes', 'Mi nota');
        act(() => { context.updateService('20', { durationMinutes: 45 }); });
        expect(slot('19:30')).toBeUndefined();
        expect(publicForm.querySelector('button[type="submit"]').disabled).toBe(true);
        clickButton('Aceptar condiciones actualizadas');
        act(() => slot('19:00').click());

        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Escritura fallida'); });
        act(() => publicForm.querySelector('button[type="submit"]').click());
        expect(publicForm.textContent).toContain('No pudimos confirmar tu reserva');
        expect(host.querySelector('.reservar-receipt')).toBeNull();
        expect(context.appointments).toEqual([]);
        write.mockRestore();

        act(() => { context.deleteService('20'); });
        expect(host.querySelector('.reservar-form')).toBe(publicForm);
        expect(publicForm.querySelector('#pub-client-name').value).toBe('Ana');
        expect(publicForm.querySelector('#pub-client-phone').value).toBe('8095550123');
        expect(publicForm.querySelector('#pub-client-notes').value).toBe('Mi nota');
        expect(publicForm.querySelector('button[type="submit"]').disabled).toBe(true);
    });

    it('Citas muestra todas las fichas del teléfono y requiere una elección explícita', () => {
        const carlos = { id: 'carlos', name: 'Carlos', phone: '8095550123', visitsCount: 2 };
        const miguel = { id: 'miguel', name: 'Miguel', phone: '+18095550123', contactName: 'Carlos', visitsCount: 1 };
        mount({ appointments: [], clients: [carlos, miguel] }, { showCitas: true });
        clickButton('+ Nueva cita');
        setField('#appt-client-name', 'Miguel');
        setField('#appt-client-phone', '(809) 555-0123');
        setField('#appt-start-time', '10:00');
        const dialog = host.querySelector('[role="dialog"]');
        expect(dialog.textContent).toContain('Posible duplicado');
        expect([...dialog.querySelectorAll('fieldset button')].map((item) => item.textContent.trim()))
            .toEqual(['Carlos', 'Miguel · Contacto: Carlos', 'Registrar otra persona']);
        expect(dialog.querySelector('[aria-pressed="true"]')).toBeNull();
        expect(dialog.querySelector('button[type="submit"]').disabled).toBe(true);
        expect(dialog.textContent).toContain('Selecciona una ficha');
        expect(context.appointments).toEqual([]);

        clickButton('Miguel · Contacto: Carlos');
        expect(dialog.querySelector('#appt-contact-name').value).toBe('Carlos');
        setField('#appt-client-phone', '8495550123');
        expect(dialog.textContent).toContain('Ficha seleccionada: Miguel');
        clickButton('Agendar cita');
        expect(context.appointments[0]).toMatchObject({ clientId: 'miguel', clientPhone: '+18495550123', contactName: 'Carlos' });
        expect(context.clients).toEqual([carlos, miguel]);

        clickButton('+ Nueva cita');
        setField('#appt-client-phone', '809 555 0123');
        setField('#appt-client-name', 'Daniel');
        setField('#appt-start-time', '11:00');
        clickButton('Registrar otra persona');
        clickButton('Agendar cita');
        expect(context.clients[0]).toMatchObject({ name: 'Daniel', phone: '+18095550123' });
        expect(context.appointments[0].clientId).toBe(context.clients[0].id);
        expect(context.clients.slice(1)).toEqual([carlos, miguel]);
    });

    it('Reservar no muestra fichas coincidentes y Citas permite resolver la identidad más tarde', () => {
        const clients = [
            { id: 'mayor', name: 'Cliente privado', phone: '8095550123', visitsCount: 14, notes: 'Nota reservada' },
            { id: 'menor', name: 'Daniel', phone: '+18095550123', contactName: 'Carlos', visitsCount: 1 },
        ];
        mount({ appointments: [], clients }, { includePublic: true, showCitas: true });
        const publicRoute = host.querySelector('.reservar-shell');
        setField('#pub-client-name', 'Daniel');
        setField('#pub-contact-name', 'Carlos');
        setField('#pub-client-phone', '+1809555012312345');
        act(() => publicRoute.querySelector('.reservar-slot').click());
        expect(publicRoute.querySelector('button[type="submit"]').disabled).toBe(true);
        act(() => {
            const phone = publicRoute.querySelector('#pub-client-phone');
            phone.focus();
            phone.blur();
        });
        expect(publicRoute.querySelector('#pub-client-phone').value).toBe('+1809555012312345');
        expect(publicRoute.textContent).toContain('Número internacional inválido');
        expect(context.appointments).toEqual([]);
        setField('#pub-client-phone', '(809) 555-0123');
        expect(publicRoute.textContent).not.toMatch(/Cliente privado|Nota reservada|Fichas con este teléfono/);
        act(() => publicRoute.querySelector('button[type="submit"]').click());
        expect(host.querySelector('.reservar-receipt').textContent).toContain('Contacto: Carlos');
        expect(context.appointments[0]).toMatchObject({ clientId: null, clientName: 'Daniel', contactName: 'Carlos' });
        expect(context.clients).toEqual(clients);
        clickButton('Resolver cliente pendiente');
        const privateCard = host.querySelector('.appointment-card');
        expect(privateCard.textContent).toContain('Posible duplicado');
        expect(privateCard.querySelector('select').value).toBe('');
        setField('.appointment-card select', 'menor');
        clickButton('Vincular cliente');
        expect(context.appointments[0]).toMatchObject({ clientId: 'menor', clientName: 'Daniel', contactName: 'Carlos' });
        expect(context.clients).toEqual(clients);
    });

    it('muestra una cita de varios intervalos sin repetir su estado ni su acción', () => {
        mount({ appointments: [confirmed('long', 'Alberto', '10:00', 60)] });
        const first = row('10:00');
        expect(first.dataset.kind).toBe('appointment');
        expect(first.querySelector('.agenda-range').textContent).toBe('10:00 a. m. – 11:00 a. m.');
        expect(first.querySelector('.calendario-status-pill').textContent).toBe('Confirmada');
        expect(first.querySelector('button[aria-label="Completar cita de Alberto"]')).not.toBeNull();
        expect(first.querySelector('button[aria-label="Completar cita de Alberto"]').disabled).toBe(true);
        expect(row('10:30')).toBeUndefined();
        expect(host.querySelectorAll('.agenda-appointment')).toHaveLength(1);
        expect(bookButton('10:30')).toBeNull();
        expect(bookButton('10:00')).toBeNull();
    });

    it('distingue visualmente los estados sin dar una acción de reserva a filas restringidas', () => {
        mount({
            schedule: schedule.map((day) => day.key === 'monday' ? {
                ...day,
                breaks: [{ id: 'lunch', startTime: '12:00', endTime: '12:30', label: 'Almuerzo' }],
            } : day),
            services: [service(45)],
            appointments: morningAppointments.map((item) => ({ ...item, bufferMinutes: 5 })),
            blockedDates: [{ mode: 'hours', startDate: date, startTime: '15:00', endTime: '15:30', reason: 'Personal' }],
        });
        const restrictions = [
            ['09:30', 'unavailable', 'Se solapa con una cita registrada'],
            ['11:00', 'buffer', 'Margen entre citas'],
            ['12:00', 'break', 'Descanso · Almuerzo'],
            ['15:00', 'blocked', 'Bloqueado · Personal'],
            ['19:30', 'unavailable', 'fuera de la jornada laboral'],
        ];
        for (const [time, type, label] of restrictions) {
            const item = row(time);
            expect(item.textContent).toContain(label);
            if (type === 'break' || type === 'blocked') {
                expect(item.dataset.kind).toBe(type);
                expect(item.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
            } else {
                expect(item.closest('.agenda-progress')).toBeTruthy();
            }
            expect(bookButton(time)).toBeNull();
            expect(item.hasAttribute('tabindex')).toBe(false);
            expect(item.querySelector('button, a, [role="button"], [tabindex]')).toBeNull();
            act(() => {
                const timeLabel = item.querySelector('time');
                timeLabel.click();
                for (const key of ['Enter', ' ']) {
                    timeLabel.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
                }
            });
            expect(host.querySelector('[role="dialog"]')).toBeNull();
        }
        expect(bookButton('16:00').closest('.agenda-free')).toBeTruthy();
        openBlock('16:00');
        expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    });

    it('navega de lunes a domingo entre años y conserva fecha, indicador y acción de alta', () => {
        mount();
        const strip = () => [...host.querySelectorAll('.agenda-strip button')];
        const selected = () => host.querySelector('.calendario-nav__date-input').value;
        expect(strip()).toHaveLength(7);
        expect(strip()[0].getAttribute('aria-label')).toContain('lunes, 4 de enero, con citas');
        expect(strip()[0].getAttribute('aria-current')).toBe('date');
        expect(strip()[6].getAttribute('aria-label')).toContain('domingo');
        act(() => strip()[2].click());
        expect(strip()[2].getAttribute('aria-pressed')).toBe('true');
        expect(host.querySelector('.agenda-now')).toBeNull();
        act(() => appointmentAction('Semana anterior').click());
        expect(selected()).toBe('2026-12-30');
        expect(host.querySelector('.agenda-month').textContent).toContain('diciembre 2026');
        act(() => appointmentAction('Semana siguiente').click());
        expect(selected()).toBe('2027-01-06');
        setField('.calendario-nav__date-input', '2027-02-01');
        act(() => appointmentAction('Nueva cita').click());
        expect(host.querySelector('#appt-date').value).toBe('2027-02-01');
        expect(host.querySelector('#appt-date').readOnly).toBe(false);
        expect(host.querySelector('#appt-start-time option[value="13:00"]').textContent).toBe('1:00 p. m.');
        act(() => host.querySelector('[aria-label="Cerrar formulario de cita"]').click());
        expect(document.activeElement).toBe(appointmentAction('Nueva cita'));
        clickButton('Hoy');
        expect(selected()).toBe(date);
        expect(host.querySelector('.agenda-now').textContent).toBe('8:00 a. m.');
    });

    it('separa espacios por obstáculos entre inicios válidos y respeta ambos márgenes históricos', () => {
        mount({
            schedule: schedule.map((day) => ({ ...day, closeTime: '12:00',
                breaks: [{ id: 'rest', label: 'Pausa', startTime: '09:15', endTime: '09:20' }] })),
            blockedDates: [{ mode: 'hours', startDate: date, startTime: '09:45', endTime: '09:55' }],
            appointments: [{ ...confirmed('legacy', 'Ana', '10:20', 20), bufferMinutes: 5 }],
            services: [service(15)],
        });
        expect(availableTimes()).toEqual(context.getSlotsForDate(date, 15).slots);
        expect([...host.querySelectorAll('.agenda-free')].map((block) =>
            [...block.querySelectorAll('time')].map((time) => time.dateTime))).toEqual([
            ['09:00', '09:15'], ['09:30', '09:45'], ['10:00', '10:15'], ['11:00', '12:00'],
        ]);
        expect(row('09:15').textContent).toContain('Pausa');
        expect(row('09:45').dataset.kind).toBe('blocked');
        expect(row('11:00').textContent).toContain('60 min libres');
    });

    it('conserva todos los inicios del bloque, ajusta los servicios al elegir hora y guarda la hora elegida', () => {
        mount({ services: [service(60), service(25)] });
        const button = host.querySelector('.agenda-free button');
        expect(blockOptions(button)).toEqual(['09:00', '09:30']);
        act(() => button.click());
        expect(host.querySelector('#appt-service input[data-service-id="60"]').checked).toBe(true);
        setField('#appt-start-time', '09:30');
        expect(host.querySelector('#appt-service input[data-service-id="60"]')).toBeNull();
        act(() => host.querySelector('#appt-service input[data-service-id="25"]').click());
        setField('#appt-client-name', 'Cliente del bloque');
        setField('#appt-client-phone', '8095550130');
        clickButton('Agendar cita');
        expect(context.appointments[0]).toMatchObject({ startTime: '09:30', durationMinutes: 25, source: 'calendar' });
        expect(row('09:30').textContent).toContain('9:30 a. m. – 9:55 a. m.');
    });

    it('mueve el indicador y el destacado sin completar automáticamente ni contar las canceladas', () => {
        vi.setSystemTime(new Date('2027-01-04T09:50:00-04:00'));
        mount({ appointments: [
            ...morningAppointments, { ...confirmed('done', 'Ana', '09:00'), status: 'completed' },
            { ...confirmed('cancel', 'Leo', '09:30'), status: 'cancelled' },
        ] });
        const next = () => host.querySelector('[data-next="true"] summary');
        expect(host.querySelector('.agenda-progress').textContent).toContain('1 de 3 citas completadas');
        expect(host.querySelector('.agenda-cancelled').textContent).toContain('Leo');
        expect(row('09:00').textContent).toContain('Completada');
        expect(next().textContent).toContain('Próxima · En 10 min');
        expect(next().textContent).toContain('Por cobrar');
        expect(next().textContent).toContain('Alberto');
        act(() => vi.advanceTimersByTime(600000));
        expect(host.querySelector('.agenda-now').textContent).toBe('10:00 a. m.');
        expect(next().textContent).toContain('Gedalias');
        expect(context.appointments[0].status).toBe('confirmed');
        expect(appointmentAction('Completar cita de Alberto').disabled).toBe(false);
    });

    it('agrupa solo tramos familiares contiguos de la fecha elegida y suma sus precios en centavos', () => {
        const member = (index, time, price) => ({
            ...confirmed(String(index), 'Integrante ' + index, time, 20), price,
            bookingGroupId: 'family', bookingGroupIndex: index, bookingGroupSize: 4,
        });
        mount({ appointments: [
            member(1, '10:00', 300.15), member(2, '10:20', 200.05), member(3, '12:00', 700),
            { ...member(4, '12:20', 800), date: '2027-01-05' },
        ] });
        expect(host.querySelectorAll('.agenda-family')).toHaveLength(1);
        expect(host.querySelector('.agenda-family').textContent).toContain('Subtotal · RD$500.20');
        expect(host.querySelectorAll('.agenda-appointment')).toHaveLength(3);
        expect(row('10:20').textContent).toContain('10:20 a. m. – 10:40 a. m.');
        for (const index of [1, 2, 3]) expect(appointmentAction('Reprogramar cita de Integrante ' + index)).toBeTruthy();
        act(() => host.querySelectorAll('.agenda-strip button')[1].click());
        expect(host.querySelector('.agenda-family')).toBeNull();
        expect(row('12:20').textContent).toContain('Integrante 4');
    });

    it('entra en Solo citas y conserva el modo durante la navegación diaria y semanal', () => {
        mount({ appointments: [
            ...morningAppointments,
            { ...confirmed('done', 'Ana', '09:00'), status: 'completed' },
            { ...confirmed('cancel', 'Leo', '09:30'), status: 'cancelled' },
        ] }, { defaultView: true });
        const selected = () => host.querySelector('.agenda-views [aria-pressed="true"]').textContent;
        expect(selected()).toBe('Solo citas');
        expect([...host.querySelectorAll('.agenda-timeline li')].map((item) => item.dataset.start))
            .toEqual(['09:00', '10:00', '10:30']);
        expect(row('09:00').querySelector('.agenda-person svg')).toBeTruthy();
        expect(row('09:00').querySelector('.agenda-payment').textContent).toBe('Por cobrar');
        expect(row('10:00').querySelector('.calendario-status-pill').dataset.compact).toBe('true');
        expect(host.querySelector('.agenda-cancelled').textContent).toContain('Cancelada');
        expect(host.querySelector('.agenda-progress').textContent).toContain('1 de 3');
        clickButton('Disponibles');
        expect(host.querySelector('.agenda-cancelled')).toBeNull();
        expect(host.querySelector('.agenda-appointment')).toBeNull();
        act(() => host.querySelectorAll('.agenda-strip button')[2].click());
        expect(selected()).toBe('Disponibles');
        clickButton('Vista semanal');
        clickButton('Vista diaria');
        expect(selected()).toBe('Disponibles');
        clickButton('Hoy');
        expect(selected()).toBe('Disponibles');
        clickButton('Solo citas');
        expect(appointmentAction('Reprogramar cita de Alberto')).toBeTruthy();
    });

    it('ofrece crear o consultar horarios desde un día sin citas', () => {
        mount({ appointments: [] }, { defaultView: true });
        const empty = host.querySelector('.agenda-empty');
        expect(host.querySelector('.agenda-free')).toBeNull();
        act(() => empty.querySelector('button').click());
        expect(host.querySelector('#appt-date').value).toBe(date);
        act(() => host.querySelector('[aria-label="Cerrar formulario de cita"]').click());
        clickButton('Ver disponibles');
        expect(document.activeElement.textContent).toBe('Disponibles');
        expect(availableTimes()).toEqual(context.getSlotsForDate(date, 30).slots);
    });

    it('filtra después de calcular la ocupación y permite consultar servicios por inicio', () => {
        mount({
            schedule: schedule.map((day) => ({ ...day, breaks: [{ id: 'b', startTime: '12:00', endTime: '12:20' }] })),
            blockedDates: [{ mode: 'hours', startDate: date, startTime: '15:00', endTime: '15:30' }],
            services: [service(60), service(25)],
            appointments: [{ ...confirmed('past', 'Ana', '10:00'), status: 'completed', bufferMinutes: 5 }],
        }, { defaultView: true });
        const expected = context.getSlotsForDate(date, 25).slots;
        expect(host.querySelector('.agenda-interruption, .agenda-free, .agenda-now')).toBeNull();
        clickButton('Agenda');
        expect(host.querySelectorAll('.agenda-interruption')).toHaveLength(2);
        expect(host.querySelector('.agenda-now')).toBeTruthy();
        expect(availableTimes()).toEqual(expected);
        clickButton('Disponibles');
        expect(availableTimes()).toEqual(expected);
        expect(host.querySelector('.agenda-interruption, .agenda-now, .agenda-appointment')).toBeNull();
        expect(host.textContent).not.toContain('servicios al inicio');
        const services = host.querySelector('.agenda-compatible');
        act(() => services.querySelector('summary').click());
        expect(services.open).toBe(true);
        expect(services.textContent).toContain('Corte 25');
        expect(services.textContent).not.toContain('Corte 60');
        openBlock('09:30');
        expect(host.querySelector('#appt-service input[data-service-id="25"]').checked).toBe(true);
        expect(host.querySelector('#appt-start-time').value).toBe('09:30');
    });

    it.each([[0, '09:30', 30], [5, '09:25', 25]])('muestra el hueco real antes de las 9:30 con %i min de margen histórico', (bufferMinutes, end, length) => {
        mount({ services: [service(25)], appointments: [{ ...confirmed('a', 'Ana', '09:30'), bufferMinutes }] });
        const space = row('09:00');
        expect(space.querySelector('time:last-child').dateTime).toBe(end);
        expect(space.textContent).toContain(length + ' min libres');
        expect(availableTimes()).toEqual(context.getSlotsForDate(date, 25).slots);
    });

    it('impide completar mañana, incluso con cobro, pero permite un anticipo sin marcar la cita atendida', () => {
        const tomorrow = '2027-01-05';
        mount({ appointments: [{ ...confirmed('future', 'Ana', '09:30'), date: tomorrow }] }, { defaultView: true });
        setField('.calendario-nav__date-input', tomorrow);
        const before = localStorage.getItem(storageKey);
        const payment = { method: 'in-person', amountCents: 50000, confirmedManually: true, effectiveNow: true };
        expect(appointmentAction('Completar cita de Ana').disabled).toBe(true);
        act(() => {
            expect(context.changeAppointmentStatus('future', 'completed').code).toBe('APPOINTMENT_NOT_STARTED');
            expect(context.collectAppointmentPayment('future', { ...payment, complete: true }).code).toBe('APPOINTMENT_NOT_STARTED');
        });
        expect(localStorage.getItem(storageKey)).toBe(before);
        act(() => { expect(context.collectAppointmentPayment('future', payment).ok).toBe(true); });
        expect(row('09:30').querySelector('.agenda-payment').textContent).toContain('Pago verificado');
        expect(row('09:30').querySelector('.calendario-status-pill').textContent).toBe('Confirmada');
        expect(appointmentAction('Completar cita de Ana').disabled).toBe(true);
        expect(JSON.parse(localStorage.getItem(storageKey)).appointments[0].status).toBe('confirmed');
    });

    it('muestra un registro futuro ya completado sin reescribirlo ni volver a ofrecer su horario', () => {
        const future = { ...confirmed('old', 'Ana', '09:30'), date: '2027-01-11', status: 'completed' };
        mount({ appointments: [future] }, { defaultView: true });
        const before = localStorage.getItem(storageKey);
        act(() => appointmentAction('Semana siguiente').click());
        expect(row('09:30').textContent).toContain('Completada');
        expect(appointmentAction('Completar cita de Ana')).toBeNull();
        clickButton('Disponibles');
        expect(availableTimes()).not.toContain('09:30');
        expect(availableTimes()).toEqual(context.getSlotsForDate(future.date, 30).slots);
        expect(localStorage.getItem(storageKey)).toBe(before);
    });

    it('inicia las instalaciones nuevas con intervalos de 30 minutos', () => {
        renderCalendar();
        const [firstTime, secondTime] = availableTimes();
        function minutes(time) {
            const [hours, mins] = time.split(':').map(Number);
            return hours * 60 + mins;
        }
        expect(minutes(secondTime) - minutes(firstTime)).toBe(30);
    });

    it.each([15, 20, 25, 30, 35, 40, undefined])('usa la cuadrícula fija con intervalo guardado %s', (slotStepMinutes) => {
        mount({ rules: { slotStepMinutes } });
        expect(row('09:15')).toBeUndefined();
        expect(availableTimes()).toContain('09:30');
    });

    it('al completar un arreglo de barba mantiene su intervalo y su margen ocupados en ambas agendas', () => {
        vi.setSystemTime(new Date('2027-01-04T09:30:00-04:00'));
        const appointment = { ...confirmed('beard', 'Cliente', '09:30', 20), serviceName: 'Arreglo de barba', price: 300, bufferMinutes: 15 };
        mount({
            appointments: [appointment],
            services: [service(20)],
            rules: { slotStepMinutes: 15, bufferMinutes: 15, minLeadMinutes: 0 },
        }, { includePublic: true });

        const complete = row('09:30').querySelector('button[aria-label="Completar cita de Cliente"]');
        act(() => complete.click());

        expect(context.appointments).toEqual([{ ...appointment, status: 'completed', visitCreditPending: true }]);
        expect(row('09:30').querySelector('.calendario-status-pill').textContent).toBe('Completada');
        expect(row('10:00').textContent).toContain('Margen entre citas');
        for (const time of ['09:30', '10:00']) expect(bookButton(time)).toBeNull();
        expect(bookButton('10:30')).not.toBeNull();

        const publicTimes = [...host.querySelectorAll('.reservar-slot')].map((slot) => slot.textContent.trim());
        const privateTimes = availableTimes();
        expect(publicTimes).toEqual(privateTimes);
        expect(publicTimes).not.toContain('09:30');
        expect(publicTimes).not.toContain('10:00');
    });

    it('retira de la reserva pública una hora que caduca mientras la página sigue abierta', () => {
        vi.setSystemTime(new Date('2027-01-04T09:00:00-04:00'));
        mount({ appointments: [] }, { includePublic: true });
        const publicTimes = () => [...host.querySelectorAll('.reservar-slot')].map((slot) => slot.textContent.trim());
        expect(publicTimes()).toContain('09:00');
        act(() => vi.advanceTimersByTime(15_000));
        expect(publicTimes()).not.toContain('09:00');
        expect(bookButton('09:00')).toBeNull();
    });

    it('Calendario y Reservar siguen el día de la barbería al cruzar medianoche sin reutilizar la hora elegida', () => {
        vi.setSystemTime(new Date('2027-01-01T03:20:00Z'));
        const lateSchedule = schedule.map((day) => ({ ...day, isOpen: true, openTime: '00:00', closeTime: '23:59' }));
        mount({ schedule: lateSchedule, appointments: [], services: [service(20)] }, { includePublic: true });
        const calendarDate = host.querySelector('.calendario-nav__date-input');
        const publicDate = host.querySelector('.reservar-date-input');
        const publicForm = host.querySelector('.reservar-form');
        const publicSlots = () => [...publicForm.querySelectorAll('.reservar-slot')].map((button) => button.textContent.trim());
        const calendarSlots = availableTimes;
        expect(calendarDate.value).toBe('2026-12-31');
        expect(publicDate.value).toBe(calendarDate.value);
        expect(publicSlots()).toEqual(calendarSlots());
        expect(publicSlots()).toEqual(['23:30']);
        expect(publicForm.textContent).toContain('hora de Santo Domingo');
        act(() => publicForm.querySelector('.reservar-slot').click());
        expect(publicForm.querySelector('.reservar-slot').getAttribute('aria-checked')).toBe('true');

        vi.setSystemTime(new Date('2027-01-01T04:00:00Z'));
        act(() => vi.advanceTimersByTime(15_000));
        expect(calendarDate.value).toBe('2027-01-01');
        expect(publicDate.value).toBe(calendarDate.value);
        expect(publicDate.min).toBe(calendarDate.value);
        expect(publicSlots()).toEqual(calendarSlots());
        expect(publicSlots()).toContain('23:30');
        expect(publicForm.querySelector('.reservar-slot[aria-checked="true"]')).toBeNull();
    });

    it('Estadísticas aplica siete días civiles y cambia de mes al cruzar medianoche en Santo Domingo', () => {
        vi.setSystemTime(new Date('2027-01-01T03:59:45Z'));
        const appointments = [
            { ...confirmed('a24', 'Ana', '10:00'), date: '2026-12-24', serviceName: 'Fuera de los siete días' },
            { ...confirmed('a25', 'Ana', '10:00'), date: '2026-12-25', serviceName: 'Primer día del período' },
            { ...confirmed('a31', 'Ana', '10:00'), date: '2026-12-31', serviceName: 'Turno del 31' },
            { ...confirmed('a01', 'Ana', '10:00'), date: '2027-01-01', serviceName: 'Turno del 1' },
        ];
        mount({ appointments }, { includeReports: true });
        const reports = host.querySelector('.stats-page');
        clickButton('Últimos 7 días');
        expect(reports.textContent).toContain('Primer día del período');
        expect(reports.textContent).toContain('Turno del 31');
        expect(reports.textContent).not.toMatch(/Fuera de los siete días|Turno del 1/);

        clickButton('Este mes');
        expect(reports.textContent).toContain('Fuera de los siete días');
        expect(reports.textContent).not.toContain('Turno del 1');
        act(() => vi.advanceTimersByTime(15_000));
        expect(reports.textContent).toContain('Turno del 1');
        expect(reports.textContent).not.toContain('Turno del 31');
    });

    it('Citas habilita Completar al llegar la hora de inicio', () => {
        mount({}, { showCitas: true });
        const raw = localStorage.getItem(storageKey);
        const complete = host.querySelector('button[aria-label="Marcar como completada la cita de Alberto"]');
        expect(complete.disabled).toBe(true);
        act(() => complete.click());
        expect(context.appointments).toEqual(morningAppointments);
        expect(localStorage.getItem(storageKey)).toBe(raw);
        vi.setSystemTime(new Date('2027-01-04T10:00:00-04:00'));
        act(() => window.dispatchEvent(new Event('focus')));
        expect(complete.disabled).toBe(false);
        act(() => complete.click());
        expect(context.appointments[0].status).toBe('completed');
    });

    it('Citas señala un registro histórico incompleto sin fabricar fecha, hora, duración ni precio', () => {
        const appointment = { id: 'unknown', status: 'completed', clientName: 'Cliente histórico', price: null, startTime: null };
        mount({ appointments: [appointment] }, { showCitas: true });
        const raw = localStorage.getItem(storageKey);
        clickButton('Todas las fechas');
        expect(host.querySelector('[role="alert"]').textContent).toContain('Hay datos del historial que requieren revisión');
        const card = host.querySelector('.appointment-card');
        expect(card.textContent).toContain('Fecha de cita inválida');
        for (const label of ['Fecha no disponible', 'Hora no disponible', 'Duración no disponible', 'Precio no disponible']) {
            expect(card.textContent).toContain(label);
        }
        expect(localStorage.getItem(storageKey)).toBe(raw);
    });

    it('Inicio, Estadísticas, Calendario y Reserva pública protegen la lectura de un historial con elementos inválidos', () => {
        const objectField = { toString: null };
        mount({ appointments: [null, {
            ...confirmed('unknown', objectField, '09:00'), status: objectField, serviceName: objectField, price: objectField,
        }] }, { includePublic: true, includeReports: true });
        expect(host.querySelector('.inicio-page').textContent).toContain('Los totales de hoy no se pueden verificar');
        expect(host.querySelector('.stats-page').textContent).toContain('Totales no verificables para este período');
        expect(host.querySelector('.stats-kpi-grid')).toBeNull();
        expect(host.querySelector('.calendario-page').textContent).toContain('Historial por revisar');
        expect(host.querySelector('.calendario-page').textContent).toContain('Turnos del día: Sin verificar');
        expect(bookButton('10:00')).toBeNull();
        expect(host.querySelector('.reservar-shell').textContent).toContain('Las reservas no están disponibles temporalmente.');
        expect(host.querySelector('.reservar-shell').textContent).not.toContain('historial por revisar');
        expect(host.querySelector('.reservar-slot')).toBeNull();
    });

    it('Inicio separa las próximas citas de la agenda del día y habilita completar desde el inicio', () => {
        vi.setSystemTime(new Date('2027-01-04T10:00:00-04:00'));
        mount({ appointments: [
            confirmed('next', 'Cliente futuro', '12:00'),
            { ...confirmed('cancelled', 'Cliente cancelado', '11:00'), status: 'cancelled' },
            confirmed('started', 'Cliente en hora', '10:00'),
            { ...confirmed('completed', 'Cliente atendido', '09:00'), status: 'completed' },
        ] }, { includeReports: true });
        const todayAgenda = host.querySelector('[aria-labelledby="inicio-agenda-heading"]');
        const upcoming = host.querySelector('[aria-label="Próxima cita"]');
        expect([...todayAgenda.querySelectorAll('li summary strong')].map((item) => item.textContent))
            .toEqual(['Cliente atendido', 'Cliente en hora', 'Cliente cancelado', 'Cliente futuro']);
        expect(upcoming.querySelectorAll('details')).toHaveLength(1);
        expect(upcoming.textContent).toContain('Cliente futuro');
        expect(upcoming.textContent).not.toContain('Cliente en hora');
        expect([...todayAgenda.querySelectorAll('.inicio-state')].map((state) => state.textContent))
            .toEqual(['Completada', 'Confirmada', 'Cancelada', 'Confirmada']);
        expect(host.querySelector('[aria-label="Resumen del día"]').textContent).toContain('Citas pendientes2');
        expect(host.querySelector('.inicio-badge').textContent).toBe('Recibiendo reservas');
        expect(todayAgenda.querySelectorAll('button')).toHaveLength(1);
        act(() => todayAgenda.querySelector('button').closest('details').querySelector('summary').click());
        act(() => todayAgenda.querySelector('button').click());
        expect(context.appointments.find(({ id }) => id === 'started').status).toBe('completed');
        expect(document.activeElement).toBe(todayAgenda.querySelectorAll('summary')[1]);
        expect(todayAgenda.querySelector('[role="status"]').textContent).toBe('Cita completada.');
    });

    it('muestra ausencia de horarios hoy y un cumplimiento sin datos cuando solo hay turnos futuros', () => {
        mount({ appointments: [{ ...confirmed('next', 'Cliente futuro', '12:00'), date: '2027-01-11' }],
            blockedDates: [{ id: 'block-today', startDate: date, endDate: date, mode: 'full-day', reason: 'Prueba' }],
        }, { includeReports: true });
        expect(host.querySelector('[aria-labelledby="inicio-agenda-heading"]').textContent).toContain('No quedan horarios disponibles para hoy.');
        expect(host.querySelector('.inicio-badge').textContent).toBe('Sin horarios disponibles hoy');
        clickButton('Últimos 7 días');
        const stats = host.querySelector('.stats-page');
        expect(stats.querySelector('.stats-kpi-grid').textContent).toContain('Sin citas finalizadas');
        expect(stats.querySelector('.stats-kpi-grid').textContent).toContain('0 confirmadas');
        expect(stats.querySelector('[aria-label="Resumen financiero"]').textContent).toContain('RD$ 500.00 · 1 cita');
    });

    it('mantiene los indicadores en un período sano y reserva Citas para revisar el historial anterior', () => {
        const old = { ...confirmed('old', 'Cliente anterior', '09:00'), date: '2026-12-01', price: null, status: 'completed' };
        mount({ appointments: [old, ...morningAppointments] }, { showCitas: true, includeReports: true });
        expect(host.querySelector('.inicio-page').textContent).not.toContain('Los totales de hoy no se pueden verificar');
        expect(host.querySelector('.stats-kpi-grid')).toBeNull();
        clickButton('Este mes');
        expect(host.querySelector('.stats-kpi-grid').textContent).toContain('Total de reservas');
        expect(host.querySelector('.stats-page').textContent).toContain('Clasificación sin verificar');
        clickButton('Ver todas las citas');
        const citas = host.querySelector('.citas-page');
        expect(citas.textContent).toContain('Totales no verificables para estas fechas');
        expect([...citas.querySelectorAll('.appointment-card')].find((card) => card.textContent.includes('Cliente anterior')).textContent)
            .toContain('Precio histórico inválido');
    });

    it('Citas ofrece una corrección explícita para una referencia aislada', () => {
        const client = { id: 'verified', name: 'Cliente verificado', phone: '8095550123', visitsCount: 2 };
        const appointment = { ...confirmed('repairable', 'Cliente histórico', '10:00'), clientId: 'missing' };
        mount({ clients: [client], appointments: [appointment] }, { showCitas: true });
        const card = host.querySelector('.appointment-card');
        expect(card.querySelector('[aria-label^="Marcar como completada"]')).toBeNull();
        clickButton('Corregir referencia a cliente');
        expect(card.querySelector('select').value).toBe('');
        expect([...card.querySelectorAll('button')].find((item) => item.textContent === 'Confirmar corrección').disabled).toBe(true);
        setField('.appointment-card select', 'verified');
        clickButton('Confirmar corrección');
        expect(context.appointments[0]).toEqual({ ...appointment, clientId: 'verified', clientReferenceBeforeRepair: 'missing' });
        expect(context.clients).toEqual([client]);
        expect(card.querySelector('[aria-label^="Marcar como completada"]')).not.toBeNull();
    });
});
