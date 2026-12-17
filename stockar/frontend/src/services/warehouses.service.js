import axios from 'axios';

const BASE_URL = '/api/warehouses';

// El backend responde { status, data } → devolvemos solo data.
export async function getAll(params) {
  const res = await axios.get(BASE_URL, { params });
  return res.data.data;
}

// Crea un depósito ({ nombre, codigo?, es_predeterminado? }) y devuelve el creado.
export async function create(warehouse) {
  const res = await axios.post(BASE_URL, warehouse);
  return res.data.data;
}

export default { getAll, create };
