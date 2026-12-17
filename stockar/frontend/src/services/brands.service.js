import axios from 'axios';

const BASE_URL = '/api/brands';

// El backend responde { status, data } → devolvemos solo data.
export async function getAll(params) {
  const res = await axios.get(BASE_URL, { params });
  return res.data.data;
}

// Crea una marca ({ nombre }) y devuelve la creada.
export async function create(brand) {
  const res = await axios.post(BASE_URL, brand);
  return res.data.data;
}

export default { getAll, create };
