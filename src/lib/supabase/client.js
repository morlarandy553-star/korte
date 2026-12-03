import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

let cachedClient = null;

/**
 * Indica si las variables mínimas de entorno para Supabase están definidas.
 * Nota: VITE_SUPABASE_ANON_KEY también admite la clave pública moderna
 * ("publishable key", p. ej. sb_publishable_...) manteniendo una única convención.
 */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Devuelve la instancia única del cliente Supabase bajo demanda.
 * Lanza un error controlado si faltan variables de entorno requeridas,
 * evitando fallos al cargar la aplicación cuando aún no hay credenciales.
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

  cachedClient = createClient(supabaseUrl, supabaseAnonKey);
  return cachedClient;
}
