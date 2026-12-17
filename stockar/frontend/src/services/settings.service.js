import axios from 'axios';

const BASE_URL = '/api/settings';

// El backend responde { status, data } → devolvemos solo data.
// Configuración general (una sola fila): iva_default, margen_default, tipo_cambio_usd, dias_vigencia_default.
export async function get() {
  const res = await axios.get(BASE_URL);
  return res.data.data;
}

export default { get };
