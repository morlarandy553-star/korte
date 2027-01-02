import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client';
import { BUSINESS_TIME_ZONE, getBusinessTime, MILLISECONDS_PER_MINUTE } from '../utils/businessTime';
import { minutesToTime } from '../utils/availability';
import { playNewAppointmentAlert, unlockRealtimeAudio } from './useAppointmentsRealtime';

const SOUND_STORAGE_KEY = 'korte_notifications_sound_enabled';
const MAX_NOTIFICATIONS = 25;

let subtleAudioContext = null;

function readSoundPreference() {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function getBrowserPermission() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

function playSubtleStatusAlert() {
  if (typeof window === 'undefined') return false;
  const AudioCtx = window.AudioContext || window.webkitAudioContext || null;
  if (!AudioCtx) return false;

  try {
    if (!subtleAudioContext) {
      subtleAudioContext = unlockRealtimeAudio() || new AudioCtx();
    }
    if (!subtleAudioContext || subtleAudioContext.state !== 'running') {
      return false;
    }

    const now = subtleAudioContext.currentTime;
    const oscillator = subtleAudioContext.createOscillator();
    const gain = subtleAudioContext.createGain();

    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(523.25, now);
    oscillator.frequency.setValueAtTime(392.0, now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    oscillator.connect(gain);
    gain.connect(subtleAudioContext.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.3);
    return true;
  } catch {
    return false;
  }
}

function formatRealtimeTimeLabel(startsAt, timeZone = BUSINESS_TIME_ZONE) {
  if (!startsAt) return '';
  const parsed = new Date(startsAt);
  if (!Number.isFinite(parsed.getTime())) return '';
  const bt = getBusinessTime(parsed, timeZone);
  const mins = Math.floor(bt.millisecondsOfDay / (MILLISECONDS_PER_MINUTE || 60_000));
  return `${bt.dateISO} ${minutesToTime(mins)}`;
}

export function useAppointmentNotifications({
  businessId,
  timeZone = BUSINESS_TIME_ZONE,
  onRefresh,
} = {}) {
  const [notifications, setNotifications] = useState([]);
  const [activeToast, setActiveToast] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(readSoundPreference);
  const [browserPermission, setBrowserPermission] = useState(getBrowserPermission);

  const onRefreshRef = useRef(onRefresh);
  const soundEnabledRef = useRef(soundEnabled);
  const timeZoneRef = useRef(timeZone);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
    soundEnabledRef.current = soundEnabled;
    timeZoneRef.current = timeZone;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || import.meta.env.MODE === 'test') return undefined;

    function handleFirstGesture() {
      unlockRealtimeAudio();
    }

    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('click', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('click', handleFirstGesture);
    };
  }, []);

  const toggleSound = useCallback(() => {
    unlockRealtimeAudio();
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SOUND_STORAGE_KEY, String(next));
      } catch {
        // Ignorar si localStorage no está disponible.
      }
      return next;
    });
  }, []);

  const requestBrowserPermission = useCallback(async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setBrowserPermission('unsupported');
      return 'unsupported';
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserPermission(result);
      return result;
    } catch {
      return Notification.permission;
    }
  }, []);

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const markAsRead = useCallback((notificationId) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === notificationId ? { ...item, read: true } : item)),
    );
  }, []);

  const dismissToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const canSubscribe =
      isSupabaseConfigured &&
      import.meta.env.MODE !== 'test' &&
      typeof businessId === 'string' &&
      Boolean(businessId.trim());

    if (!canSubscribe) return undefined;

    let supabase = null;
    let channel = null;

    function triggerBrowserNotification(item) {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      try {
        new Notification(item.title, {
          body: `${item.clientName} · ${item.serviceName} (${item.timeLabel || 'Hoy'})`,
          tag: item.id,
        });
      } catch {
        // Ignorar en entornos sin soporte de constructor Notification.
      }
    }

    function pushAlert(eventType, record) {
      const isInsert = eventType === 'INSERT';
      const title = isInsert
        ? 'Nueva reserva recibida'
        : record?.status === 'no_show'
          ? 'Cita marcada como No-show'
          : 'Cita cancelada';

      const item = {
        id: `${eventType}:${record?.id || Date.now()}:${record?.status || 'confirmed'}`,
        appointmentId: record?.id || '',
        eventType,
        title,
        clientName: record?.client_name || 'Cliente',
        serviceName: record?.service_name || 'Servicio',
        timeLabel: formatRealtimeTimeLabel(record?.starts_at, timeZoneRef.current),
        status: record?.status || 'confirmed',
        createdAt: new Date().toISOString(),
        read: false,
      };

      setNotifications((prev) => [item, ...prev.filter((existing) => existing.id !== item.id)].slice(0, MAX_NOTIFICATIONS));
      setActiveToast(item);

      if (soundEnabledRef.current) {
        if (isInsert) playNewAppointmentAlert();
        else playSubtleStatusAlert();
      }
      triggerBrowserNotification(item);
    }

    function subscribe() {
      try {
        supabase = getSupabaseClient();
        if (channel) {
          supabase.removeChannel(channel);
          channel = null;
        }
        channel = supabase
          .channel(`korte-notifications:${businessId.trim()}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'appointments',
              filter: `business_id=eq.${businessId.trim()}`,
            },
            (payload) => {
              if (payload?.new) {
                pushAlert('INSERT', payload.new);
              }
              onRefreshRef.current?.({ reason: 'realtime', payload });
            },
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'appointments',
              filter: `business_id=eq.${businessId.trim()}`,
            },
            (payload) => {
              const nextRow = payload?.new;
              const prevRow = payload?.old;
              if (
                nextRow &&
                ['cancelled', 'no_show'].includes(nextRow.status) &&
                prevRow?.status !== nextRow.status
              ) {
                pushAlert('UPDATE', nextRow);
              }
              onRefreshRef.current?.({ reason: 'realtime', payload });
            },
          )
          .subscribe();
      } catch {
        // Reintenta en visibilitychange / online.
      }
    }

    function handleVisibilityChange() {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        if (!channel || ['closed', 'errored'].includes(channel.state)) {
          subscribe();
        }
        onRefreshRef.current?.({ reason: 'visibilitychange' });
      }
    }

    function handleOnline() {
      if (!channel || ['closed', 'errored'].includes(channel.state)) {
        subscribe();
      }
      onRefreshRef.current?.({ reason: 'online' });
    }

    subscribe();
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

  const unreadCount = notifications.filter((item) => !item.read).length;

  return {
    notifications,
    unreadCount,
    activeToast,
    dismissToast,
    markAllAsRead,
    markAsRead,
    soundEnabled,
    toggleSound,
    browserPermission,
    requestBrowserPermission,
  };
}
