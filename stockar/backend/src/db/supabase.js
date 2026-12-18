// Conexión a Supabase (Postgres) para los modelos.
// DATA_STORE=supabase en backend/.env usa la base; si no, los modelos trabajan en memoria con los datos de ejemplo.
import { createClient } from '@supabase/supabase-js';
import { ValidationError } from '../controllers/crud.controller.js';

export const usaSupabase = (process.env.DATA_STORE ?? '').trim().toLowerCase() === 'supabase';

let client = null;

// La service role key solo vive en el backend: nunca va al frontend ni a GitHub (.env está en .gitignore).
export function getSupabase() {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('DATA_STORE=supabase necesita SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en backend/.env');
  }
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

// Devuelve data o lanza el error. Las restricciones de la base se informan igual que las validaciones de la API.
export function unwrap({ data, error }) {
  if (!error) return data;
  if (error.code === '23505') throw new ValidationError(409, 'Ya existe un registro con esos datos');
  if (error.code === '23503') throw new ValidationError(409, 'El registro está relacionado con otros datos');
  throw new Error(`Supabase: ${error.message}`);
}
