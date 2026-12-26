import { useCallback, useEffect, useState } from 'react';
import { getTodayISO } from '../utils/businessTime';

function useClockValue(read) {
    const [value, setValue] = useState(read);
    const refresh = useCallback(() => setValue(read()), [read]);
    useEffect(() => {
        function handleVisibilityChange() {
            if (typeof document === 'undefined' || document.visibilityState === 'visible') {
                refresh();
            }
        }
        const timer = window.setInterval(refresh, 15_000);
        window.addEventListener('focus', refresh);
        window.addEventListener('online', refresh);
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleVisibilityChange);
        }
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('focus', refresh);
            window.removeEventListener('online', refresh);
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', handleVisibilityChange);
            }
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
