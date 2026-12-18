// Fábrica de modelos con CRUD básico.
// Cada entidad define su tabla, atributos, valores por defecto y datos de ejemplo (seed).
// Con DATA_STORE=supabase los datos viven en Supabase; si no, en memoria (se reinician al reiniciar el servidor).
import { getSupabase, unwrap, usaSupabase } from '../db/supabase.js';

function copy(item) {
  return item ? { ...item } : null;
}

function pickAttributes(attributes, source = {}) {
  return attributes.reduce((result, attribute) => {
    if (Object.hasOwn(source, attribute)) {
      result[attribute] = source[attribute];
    }
    return result;
  }, {});
}

function resolveDefaults(defaults) {
  return Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, typeof value === 'function' ? value() : value]),
  );
}

// filters: { atributo: valor } — por ejemplo los query params (?proveedor_id=...). Se ignoran las claves desconocidas.
function validFilters(attributes, filters) {
  return Object.entries(filters).filter(([key]) => key === 'id' || attributes.includes(key));
}

function memoryModel({ attributes, defaults, seed }) {
  const items = seed.map((item) => ({ ...item }));

  return {
    async getAll(filters = {}) {
      const entries = validFilters(attributes, filters);
      return items
        .filter((item) => entries.every(([key, value]) => String(item[key]) === String(value)))
        .map(copy);
    },

    async getById(id) {
      return copy(items.find((item) => item.id === id));
    },

    async findOne(predicate) {
      return copy(items.find(predicate));
    },

    async create(data) {
      const now = new Date().toISOString();
      const nuevo = {
        id: crypto.randomUUID(),
        ...resolveDefaults(defaults),
        ...pickAttributes(attributes, data),
        creado_en: now,
        actualizado_en: now,
      };
      items.push(nuevo);
      return copy(nuevo);
    },

    async update(id, data) {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) return null;

      items[index] = {
        ...items[index],
        ...pickAttributes(attributes, data),
        actualizado_en: new Date().toISOString(),
      };
      return copy(items[index]);
    },

    async remove(id) {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) return null;
      const [eliminado] = items.splice(index, 1);
      return copy(eliminado);
    },
  };
}

function supabaseModel({ table, attributes, defaults }) {
  const from = () => getSupabase().from(table);

  const model = {
    async getAll(filters = {}) {
      let query = from().select('*');
      for (const [key, value] of validFilters(attributes, filters)) {
        query = value === null || value === 'null' ? query.is(key, null) : query.eq(key, value);
      }
      return unwrap(await query.order('creado_en').order('id'));
    },

    async getById(id) {
      return unwrap(await from().select('*').eq('id', id).maybeSingle());
    },

    // predicate es una función de JS: se evalúa sobre las filas (tablas chicas de un comercio).
    async findOne(predicate) {
      return (await model.getAll()).find(predicate) ?? null;
    },

    async create(data) {
      const now = new Date().toISOString();
      const nuevo = {
        id: crypto.randomUUID(),
        ...resolveDefaults(defaults),
        ...pickAttributes(attributes, data),
        creado_en: now,
        actualizado_en: now,
      };
      return unwrap(await from().insert(nuevo).select().single());
    },

    async update(id, data) {
      const cambios = { ...pickAttributes(attributes, data), actualizado_en: new Date().toISOString() };
      return unwrap(await from().update(cambios).eq('id', id).select().maybeSingle());
    },

    async remove(id) {
      return unwrap(await from().delete().eq('id', id).select().maybeSingle());
    },
  };
  return model;
}

export function createModel({ table, attributes, defaults = {}, seed = [] }) {
  const impl = usaSupabase ? supabaseModel({ table, attributes, defaults }) : memoryModel({ attributes, defaults, seed });
  // table y seed los usa scripts/db-seed.js para cargar los datos de ejemplo en Supabase.
  return { table, attributes, seed, ...impl };
}

export default createModel;
