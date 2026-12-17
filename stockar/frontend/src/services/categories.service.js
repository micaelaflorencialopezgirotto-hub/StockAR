import axios from 'axios';

const BASE_URL = '/api/categories';

// El backend responde { status, data } → devolvemos solo data.
export async function getAll(params) {
  const res = await axios.get(BASE_URL, { params });
  return res.data.data;
}

// Crea una categoría ({ nombre, categoria_padre_id? }) y devuelve la creada.
export async function create(category) {
  const res = await axios.post(BASE_URL, category);
  return res.data.data;
}

export default { getAll, create };
