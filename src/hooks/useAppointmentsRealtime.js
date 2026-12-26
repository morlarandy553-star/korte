import { useEffect, useRef } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client';

let sharedAudioContext = null;

function getAudioContextConstructor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext || null;
}

/**
 * Desbloquea el contexto de audio únicamente dentro de un gesto real del usuario
 * (touchstart / pointerdown / keydown) para cumplir con la política de autoplay.
 */
export function unlockRealtimeAudio() {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return null;

    try {
        if (!sharedAudioContext) {
            sharedAudioContext = new AudioCtx();
        }
        if (sharedAudioContext.state === 'suspended') {
            sharedAudioContext.resume().catch(() => {});
        }
        return sharedAudioContext;
    } catch {
        return null;
    }
}

/**
 * Reproduce un aviso sonoro breve cuando entra una cita nueva, solo si el audio
 * ya fue desbloqueado previamente por interacción del usuario.
 */
export function playNewAppointmentAlert() {
    if (!sharedAudioContext || sharedAudioContext.state !== 'running') {
        return false;
    }

    try {
        const now = sharedAudioContext.currentTime;
        const oscillator = sharedAudioContext.createOscillator();
        const gain = sharedAudioContext.createGain();

        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(880, now);
        oscillator.frequency.setValueAtTime(1174.66, now + 0.1);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

        oscillator.connect(gain);
        gain.connect(sharedAudioContext.destination);

        oscillator.start(now);
        oscillator.stop(now + 0.3);
        return true;
    } catch {
        return false;
    }
}

/**
 * Suscribe el panel operativo a `postgres_changes` en `public.appointments`
 * filtrado por `business_id`, refrescando automáticamente ante eventos Realtime
 * y al recuperar pantalla o conectividad (`visibilitychange` / `online`).
 */
export function useAppointmentsRealtime({
    businessId,
    onRefresh,
    enableSound = false,
} = {}) {
    const onRefreshRef = useRef(onRefresh);
    const enableSoundRef = useRef(enableSound);

    useEffect(() => {
        onRefreshRef.current = onRefresh;
        enableSoundRef.current = enableSound;
    });

    useEffect(() => {
        if (!enableSound || typeof window === 'undefined') return undefined;

        function handleFirstGesture() {
            unlockRealtimeAudio();
        }

        window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
        window.addEventListener('touchstart', handleFirstGesture, { once: true, passive: true });
        window.addEventListener('keydown', handleFirstGesture, { once: true });

        return () => {
            window.removeEventListener('pointerdown', handleFirstGesture);
            window.removeEventListener('touchstart', handleFirstGesture);
            window.removeEventListener('keydown', handleFirstGesture);
        };
    }, [enableSound]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;

        const canSubscribeRealtime =
            isSupabaseConfigured &&
            import.meta.env.MODE !== 'test' &&
            typeof businessId === 'string' &&
            Boolean(businessId.trim());

        let supabase = null;
        let channel = null;

        function subscribeChannel() {
            if (!canSubscribeRealtime) return;
            try {
                supabase = getSupabaseClient();
                if (channel) {
                    supabase.removeChannel(channel);
                    channel = null;
                }
                channel = supabase
                    .channel(`korte-appointments:${businessId.trim()}`)
                    .on(
                        'postgres_changes',
                        {
                            event: '*',
                            schema: 'public',
                            table: 'appointments',
                            filter: `business_id=eq.${businessId.trim()}`,
                        },
                        (payload) => {
                            if (payload?.eventType === 'INSERT' && enableSoundRef.current) {
                                playNewAppointmentAlert();
                            }
                            onRefreshRef.current?.({ reason: 'realtime', payload });
                        },
                    )
                    .subscribe();
            } catch {
                // La recuperación se reintenta al volver a online / visibilitychange.
            }
        }

        function handleRecovery(reason) {
            if (canSubscribeRealtime && (!channel || ['closed', 'errored'].includes(channel.state))) {
                subscribeChannel();
            }
            onRefreshRef.current?.({ reason });
        }

        function handleVisibilityChange() {
            if (typeof document === 'undefined' || document.visibilityState === 'visible') {
                handleRecovery('visibilitychange');
            }
        }

        function handleOnline() {
            handleRecovery('online');
        }

        subscribeChannel();
        window.addEventListener('online', handleOnline);
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleVisibilityChange);
        }

        return () => {
            window.removeEventListener('online', handleOnline);
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', handleVisibilityChange);
            }
            if (supabase && channel) {
                supabase.removeChannel(channel);
            }
        };
    }, [businessId]);
}
