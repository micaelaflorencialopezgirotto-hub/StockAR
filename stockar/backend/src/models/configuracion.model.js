// Configuración general: una sola fila.
// Con DATA_STORE=supabase vive en la tabla configuracion; si no, en memoria.
import { getSupabase, unwrap, usaSupabase } from '../db/supabase.js';

export const CONFIG_ATTRIBUTES = ['iva_default', 'margen_default', 'tipo_cambio_usd', 'dias_vigencia_default'];

const CONFIG_ID = 'configuracion-01';

const SEED = {
  id: CONFIG_ID,
  iva_default: 21,
  margen_default: 30,
  tipo_cambio_usd: null, // carga manual
  dias_vigencia_default: 20,
  creado_en: '2026-11-20T12:00:00.000Z',
  actualizado_en: '2026-11-20T12:00:00.000Z',
};

function pickChanges(data) {
  return Object.fromEntries(CONFIG_ATTRIBUTES.filter((key) => Object.hasOwn(data, key)).map((key) => [key, data[key]]));
}

let configuracion = { ...SEED };

const memoria = {
  async get() {
    return { ...configuracion };
  },

  async update(data) {
    configuracion = { ...configuracion, ...pickChanges(data), actualizado_en: new Date().toISOString() };
    return { ...configuracion };
  },
};

const supabase = {
  async get() {
    return unwrap(await getSupabase().from('configuracion').select('*').eq('id', CONFIG_ID).single());
  },

  async update(data) {
    const cambios = { ...pickChanges(data), actualizado_en: new Date().toISOString() };
    return unwrap(await getSupabase().from('configuracion').update(cambios).eq('id', CONFIG_ID).select().single());
  },
};

export const configuracionModel = {
  table: 'configuracion',
  seed: [SEED],
  ...(usaSupabase ? supabase : memoria),
};

export default configuracionModel;
