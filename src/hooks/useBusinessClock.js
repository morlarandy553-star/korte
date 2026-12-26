import { useCallback, useEffect, useState } from 'react';
import { getTodayISO } from '../utils/businessTime';

function useClockValue(read) {
    const [value, setValue] = useState(read);
    const refresh = useCallback(() => setValue(read()), [read]);
    useEffect(() => {
        const timer = window.setInterval(refresh, 15_000);
        window.addEventListener('focus', refresh);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('focus', refresh);
        };
    }, [refresh]);
    return [value, refresh];
}

const readInstant = () => new Date();

export function useBusinessClock() {
    return useClockValue(readInstant);
}

export function useBusinessNow() {
    return useBusinessClock()[0];
}

export function useBusinessToday() {
    return useClockValue(getTodayISO)[0];
}
