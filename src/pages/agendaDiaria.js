import { BOOKING_SLOT_STEP_MINUTES, FAMILY_BUFFER_MODES, getStoredAppointmentBuffer, isGroupAppointment, timeToMinutes } from '../utils/availability';
import { getHistoricalInterval } from '../utils/appointmentHistory';
import { getBusinessTime, MILLISECONDS_PER_MINUTE } from '../utils/businessTime';

// El motor decide qué inicios existen. Los límites reales solo recortan la franja dibujada.
export function freeBlocks(day, interruptions, history) {
    const starts = day.rows.filter((row) => row.compatibleServices.length);
    if (!starts.length) return [];
    const limits = [timeToMinutes(day.daySchedule.closeTime), ...interruptions.map((event) => event.start)];
    for (const item of history.blockingAppointments) {
        if (item.date !== day.dateISO) continue;
        limits.push(timeToMinutes(item.startTime) - getStoredAppointmentBuffer(item));
    }
    limits.sort((a, b) => a - b);
    const blocks = [];
    for (const row of starts) {
        const start = timeToMinutes(row.time);
        const previous = blocks.at(-1);
        if (previous && start < previous.end &&
            start - timeToMinutes(previous.slots.at(-1).time) === BOOKING_SLOT_STEP_MINUTES) {
            previous.slots.push(row);
        } else {
            blocks.push({ type: 'free', start, end: limits.find((limit) => limit > start), slots: [row] });
        }
    }
    return blocks;
}

function followsMember(prev, item) {
    if (!prev || !isGroupAppointment(item) || !isGroupAppointment(prev) ||
        item.bookingGroupId !== prev.bookingGroupId || item.bookingGroupSize !== prev.bookingGroupSize ||
        item.bookingGroupIndex !== prev.bookingGroupIndex + 1) return false;
    const end = getHistoricalInterval(prev)?.endMin;
    const gap = timeToMinutes(item.startTime) - end;
    return gap === 0 || (gap > 0 && gap === prev.bufferMinutes &&
        prev.bookingGroupBufferMode === FAMILY_BUFFER_MODES.BETWEEN_MEMBERS &&
        prev.bookingGroupOriginalSlot?.startTime === prev.startTime && item.bookingGroupOriginalSlot?.startTime === item.startTime &&
        prev.bookingGroupOriginalSlot.date === prev.date && item.bookingGroupOriginalSlot.date === item.date);
}

function annotateFamilies(events, history) {
    let run = [];
    for (const event of events) {
        if (event.type === 'now') continue;
        if (!event.item || history.entries.get(event.item).messages.length) {
            run = [];
            continue;
        }
        if (!followsMember(run.at(-1)?.item, event.item)) run = [];
        run.push(event);
        if (run.length > 1) {
            const cents = run.reduce((sum, { item }) => sum + Math.round(item.price * 100), 0);
            run[0].family = { count: run.length, cents: Number.isSafeInteger(cents) ? cents : null };
            event.joined = true;
        }
    }
}

export function restrictedStarts(rows) {
    const groups = [];
    for (const row of rows) {
        if (row.type !== 'unavailable' && row.type !== 'buffer') continue;
        const reason = row.reason || row.label;
        const prev = groups.at(-1);
        const minute = timeToMinutes(row.time);
        if (prev?.reason === reason && prev.end + BOOKING_SLOT_STEP_MINUTES === minute) {
            prev.end = minute;
        } else {
            groups.push({ start: minute, end: minute, reason });
        }
    }
    return groups;
}

export function dailyTimeline(day, history, now) {
    const { dateISO, millisecondsOfDay } = getBusinessTime(now);
    const interruptions = [];
    if (day.daySchedule?.isOpen && !day.fullBlock) {
        for (const rest of day.daySchedule.breaks) {
            interruptions.push({ type: 'break', start: timeToMinutes(rest.startTime), end: timeToMinutes(rest.endTime),
                label: rest.label ? 'Descanso · ' + rest.label : 'Descanso' });
        }
    }
    for (const block of day.blocks) {
        if (block.mode === 'hours') {
            interruptions.push({ type: 'blocked', start: timeToMinutes(block.startTime), end: timeToMinutes(block.endTime),
                label: block.reason ? 'Bloqueado · ' + block.reason : 'Bloqueado' });
        }
    }
    const events = [];
    const minute = Math.floor(millisecondsOfDay / MILLISECONDS_PER_MINUTE);
    if (dateISO === day.dateISO) events.push({ type: 'now', start: minute });
    events.push(...interruptions, ...freeBlocks(day, interruptions, history));
    for (const item of day.dayAppointments) {
        events.push({ type: 'appointment', start: timeToMinutes(item.startTime), item });
    }
    events.sort((a, b) => a.start - b.start);
    annotateFamilies(events, history);
    return events;
}
