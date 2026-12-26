import { createClient } from '@supabase/supabase-js';

const isTestMode = import.meta.env.MODE === 'test';
const supabaseUrl = isTestMode ? '' : (import.meta.env.VITE_SUPABASE_URL?.trim() || '');
const supabaseAnonKey = isTestMode ? '' : (import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '');

let cachedClient = null;

/**
 * Indica si las variables mínimas de entorno para Supabase están definidas.
 * Nota: VITE_SUPABASE_ANON_KEY también admite la clave pública moderna
 * ("publishable key", p. ej. sb_publishable_...) manteniendo una única convención.
 */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Bloquea la inicialización si se detecta accidentalmente una clave privilegiada
 * (`sb_secret_...` o JWT con `role: "service_role"`) en el entorno de navegador.
 */
export function assertPublicSupabaseKey(key) {
  if (typeof key !== 'string' || !key.trim()) {
    return;
  }

  const trimmed = key.trim();
  if (/^sb_secret_/i.test(trimmed)) {
    throw new Error(
      'SEGURIDAD: Se detectó una Secret Key (sb_secret_) en VITE_SUPABASE_ANON_KEY. Usa únicamente la clave pública anon/publishable.',
    );
  }

  const parts = trimmed.split('.');
  if (parts.length === 3 && typeof atob === 'function') {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
      const payload = JSON.parse(atob(padded));
      if (payload?.role === 'service_role') {
        throw new Error(
          'SEGURIDAD: Se detectó un JWT service_role en VITE_SUPABASE_ANON_KEY. Abortando inicialización en frontend.',
        );
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('SEGURIDAD:')) {
        throw error;
      }
    }
  }
}

/**
 * Devuelve la instancia única del cliente Supabase bajo demanda.
 * Lanza un error controlado si faltan variables de entorno requeridas o si
 * se intenta usar una credencial privilegiada en el navegador.
 */
export function getSupabaseClient() {
  if (cachedClient) {
    return cachedClient;
  }

  const missingVars = [];
  if (!supabaseUrl) {
    missingVars.push('VITE_SUPABASE_URL');
  }
  if (!supabaseAnonKey) {
    missingVars.push('VITE_SUPABASE_ANON_KEY');
  }

  if (missingVars.length > 0) {
    throw new Error(
      `Configuración de Supabase incompleta. Faltan las variables de entorno: ${missingVars.join(', ')}.`,
    );
  }

  assertPublicSupabaseKey(supabaseAnonKey);

  cachedClient = createClient(supabaseUrl, supabaseAnonKey);
  return cachedClient;
}
