import { getDayKeyFromISO, timeToMinutes } from '../utils/availability';
import { hasAppointmentStarted, historyDataUnavailable, historyTotalsUnavailable } from '../utils/appointmentHistory';
import { formatCents, PAYMENT_STATUS_LABELS } from '../utils/bookingPayment';
import { addCivilDays, formatCivilDate, getBusinessTime, MILLISECONDS_PER_MINUTE } from '../utils/businessTime';
import { summarizeFinances } from '../utils/financialSummary';

const pesos = new Intl.NumberFormat('es-DO');

export function money(cents) {
    if (cents === null) return 'Sin verificar';
    const [whole, fraction] = formatCents(cents).split('.');
    return 'RD$' + pesos.format(whole) + (fraction === '00' ? '' : '.' + fraction);
}

export function dateLabel(date, today) {
    return formatCivilDate(date, {
        weekday: 'long', day: 'numeric', month: 'long',
        year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    });
}

export function countdown({ date, startTime }, now) {
    const { dateISO: today, millisecondsOfDay } = getBusinessTime(now);
    if (date === addCivilDays(today, 1)) return 'Mañana';
    if (date > today) return '';
    const minutes = timeToMinutes(startTime) - Math.floor(millisecondsOfDay / MILLISECONDS_PER_MINUTE);
    if (date < today || minutes <= 0) return 'Hora de inicio alcanzada';
    if (minutes === 1) return 'En 1 minuto';
    if (minutes < 60) return `En ${minutes} min`;
    const rest = minutes % 60;
    return `En ${Math.floor(minutes / 60)} h` + (rest ? ` ${rest} min` : '');
}

function reception(context, today, now, millisecondsOfDay) {
    const { integrity, rules, paymentSettings, activeServices, getSlotsForDate, schedule, appointmentHistory } = context;
    const unknown = { label: 'Disponibilidad sin verificar', message: 'Revisa los datos de la agenda antes de reservar.' };
    if (integrity.status !== 'healthy' || !integrity.scheduleValid || appointmentHistory.availabilityError(today)) return unknown;
    if (!paymentSettings) return { label: 'Pagos sin verificar', message: 'Revisa la configuración de pagos.' };
    if (rules.isEmergencyPaused) return { label: 'Reservas pausadas', message: 'Las reservas están pausadas.' };
    const day = schedule.find(({ key }) => key === getDayKeyFromISO(today));
    if (!day) return unknown;
    if (!day.isOpen) return { label: 'Cerrado hoy', message: 'Hoy no tienes jornada laboral.' };
    if (millisecondsOfDay >= timeToMinutes(day.closeTime) * MILLISECONDS_PER_MINUTE) {
        return { label: 'Jornada finalizada', message: 'La jornada de hoy ha finalizado.' };
    }
    if (!activeServices.length) return { label: 'Sin servicios activos', message: 'No hay servicios disponibles para reservar.' };

    const byDuration = new Map();
    const byTime = new Map();
    for (const service of activeServices) {
        const duration = Number(service.durationMinutes);
        if (!byDuration.has(duration)) {
            const { slots, code } = getSlotsForDate(today, duration, null, now);
            if (code) return unknown;
            byDuration.set(duration, slots);
        }
        for (const time of byDuration.get(duration)) {
            if (!byTime.has(time)) byTime.set(time, []);
            byTime.get(time).push(service.name);
        }
    }
    if (!byTime.size) return { label: 'Sin horarios disponibles hoy', message: 'No quedan horarios disponibles para hoy.' };
    const slots = [...byTime.keys()].sort().map((time) => ({
        time, services: byTime.get(time), partial: byTime.get(time).length < activeServices.length,
    }));
    return { label: 'Recibiendo reservas', slots, message: 'Tu agenda está libre hoy.' };
}

function agendaMessage(agenda, incomplete, booking) {
    if (incomplete) return agenda.length ? 'Solo se muestran las citas verificadas.' : 'No hay citas verificables para hoy.';
    if (!agenda.length) return booking.message;
    if (agenda.every((item) => item.status === 'completed')) return 'Has completado todas tus citas de hoy.';
    if (agenda.every((item) => item.status === 'cancelled')) return 'Todas las citas de hoy fueron canceladas.';
    if (agenda.every((item) => item.status === 'no_show')) return 'Todas las citas de hoy se registraron como inasistencia.';
    return '';
}

// Cada integrante aporta solo el precio de su cita, incluso si comparte el pago.
function dailyProjection(agenda) {
    let total = 0;
    for (const item of agenda) {
        if (item.status !== 'confirmed' && item.status !== 'completed') continue;
        total += Math.round(item.price * 100);
        if (!Number.isSafeInteger(total)) return null;
    }
    return total;
}

export function paymentLabel(appointment, status, issues) {
    if (status) return PAYMENT_STATUS_LABELS[status];
    if (issues || appointment.paymentId) return 'Pago sin verificar';
    return appointment.status === 'cancelled' || appointment.status === 'no_show' ? '' : 'Por cobrar';
}

export function getInicioModel(context, now) {
    const {
        appointments, appointmentHistory, integrity,
        managedPayments, managedRefunds, refundsVerifiable, paymentHistoryIssues,
    } = context;
    const { dateISO: today, millisecondsOfDay } = getBusinessTime(now);
    const isToday = (date) => date === today;
    const unavailable = historyDataUnavailable(appointmentHistory, integrity);
    const incomplete = historyTotalsUnavailable(appointmentHistory, integrity, isToday);
    const upcomingIncomplete = historyTotalsUnavailable(appointmentHistory, integrity, (date) => date >= today);
    // Si la fuente quedó desactualizada, conserva las filas legibles como referencia.
    const valid = appointments.filter((item) =>
        appointmentHistory.entries.get(item)?.messages.length === 0 && item.date >= today);
    const agenda = valid.filter((item) => isToday(item.date)).sort((a, b) => a.startTime.localeCompare(b.startTime));
    const pending = agenda.filter((item) => item.status === 'confirmed');
    const started = new Set(pending.filter((item) => hasAppointmentStarted(item, now)));
    const upcoming = valid.filter((item) => item.status === 'confirmed' && !started.has(item))
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
        .slice(0, 5);
    const booking = reception(context, today, now, millisecondsOfDay);

    const payments = new Map();
    for (const { payment } of unavailable ? [] : managedPayments) {
        for (const { appointmentId } of payment.allocations) payments.set(appointmentId, payment.status);
    }

    const finances = summarizeFinances({
        appointments, appointmentHistory, managedPayments, managedRefunds, refundsVerifiable, includesDate: isToday, now,
    });
    const projection = incomplete ? null : dailyProjection(agenda);
    const uncertain = incomplete || paymentHistoryIssues;
    const financialIssues = paymentHistoryIssues || refundsVerifiable === false;
    const metrics = [
        ['Cobrado hoy', money(uncertain ? null : finances.grossReceived)],
        ['Proyección del día', money(projection)],
        ['Citas pendientes', incomplete ? 'Sin verificar' : String(pending.length)],
        ['Cobros pendientes', money(uncertain ? null : finances.completedUncollected)],
    ];
    return {
        today, agenda, upcoming, started, payments, booking, projection, canComplete: integrity.status === 'healthy' && !unavailable,
        agendaMessage: agendaMessage(agenda, incomplete, booking),
        finances, metrics, unavailable, incomplete, upcomingIncomplete, financialIssues,
    };
}
