// Carga los datos de ejemplo (el seed de cada modelo) en Supabase.
// Uso: npm run db:seed   (necesita SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env y las tablas de supabase/schema.sql)
// Es seguro repetirlo: hace upsert por id, así que solo restablece las filas de ejemplo y no toca las demás.
import { getSupabase } from '../src/db/supabase.js';
import usuarioModel from '../src/models/usuario.model.js';
import categoriaModel from '../src/models/categoria.model.js';
import marcaModel from '../src/models/marca.model.js';
import depositoModel from '../src/models/deposito.model.js';
import proveedorModel from '../src/models/proveedor.model.js';
import productoModel from '../src/models/producto.model.js';
import productoProveedorModel from '../src/models/productoProveedor.model.js';
import listaPreciosModel from '../src/models/listaPrecios.model.js';
import historialPrecioModel from '../src/models/historialPrecio.model.js';
import listaPreciosItemModel from '../src/models/listaPreciosItem.model.js';
import ordenCompraModel from '../src/models/ordenCompra.model.js';
import ordenCompraItemModel from '../src/models/ordenCompraItem.model.js';
import movimientoModel from '../src/models/movimiento.model.js';
import configuracionModel from '../src/models/configuracion.model.js';

// Orden de carga: primero las tablas a las que apuntan las demás.
const MODELS = [
  usuarioModel,
  categoriaModel,
  marcaModel,
  depositoModel,
  proveedorModel,
  productoModel,
  productoProveedorModel,
  listaPreciosModel,
  historialPrecioModel,
  listaPreciosItemModel,
  ordenCompraModel,
  ordenCompraItemModel,
  movimientoModel,
  configuracionModel,
];

const supabase = getSupabase();
let fallo = false;

for (const { table, seed } of MODELS) {
  // Categorías: primero las raíz, después las subcategorías (apuntan a su padre).
  const rows = [...seed].sort((a, b) => Number(Boolean(a.categoria_padre_id)) - Number(Boolean(b.categoria_padre_id)));
  const { error } = await supabase.from(table).upsert(rows, { onConflict: 'id' });
  if (error) {
    fallo = true;
    console.error(`✗ ${table}: ${error.message}`);
  } else {
    console.log(`✓ ${table}: ${rows.length} fila(s)`);
  }
}

if (fallo) {
  console.error('\nAlgunas tablas fallaron. ¿Ejecutaste supabase/schema.sql en el SQL Editor de Supabase?');
  process.exit(1);
}
console.log('\nDatos de ejemplo cargados en Supabase.');
