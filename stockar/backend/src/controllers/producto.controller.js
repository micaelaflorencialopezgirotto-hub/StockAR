import productoModel, { ESTADOS_CATALOGO, UNIDAD_MEDIDA_MAX } from '../models/producto.model.js';
import movimientoModel from '../models/movimiento.model.js';
import productoProveedorModel from '../models/productoProveedor.model.js';
import ordenCompraItemModel from '../models/ordenCompraItem.model.js';
import listaPreciosItemModel from '../models/listaPreciosItem.model.js';
import categoriaModel from '../models/categoria.model.js';
import marcaModel from '../models/marca.model.js';
import depositoModel from '../models/deposito.model.js';
import configuracionModel from '../models/configuracion.model.js';
import { createController, getBody, handleError, ValidationError } from './crud.controller.js';

// Stock: es la caché del último saldo del kárdex. Solo lo cambian los movimientos.
const STOCK_FIELDS = ['stock_actual', 'stock_reservado'];

// Números que no pueden ser negativos (null = sin dato).
const NON_NEGATIVE = ['stock_minimo', 'unidades_por_paquete', 'alicuota_iva', 'margen_pct', 'costo_neto', 'precio_venta'];

async function validate(producto, current) {
  for (const field of NON_NEGATIVE) {
    const value = producto[field];
    if (value != null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) {
      return `El campo ${field} debe ser un número mayor o igual a 0`;
    }
  }
  if (producto.unidades_por_paquete != null && !Number.isInteger(producto.unidades_por_paquete)) {
    return 'El campo unidades_por_paquete debe ser un número entero';
  }
  // Unidad de medida: texto libre (las de UNIDADES_MEDIDA son solo sugerencias).
  if (producto.unidad_medida != null) {
    const unidad = producto.unidad_medida;
    if (typeof unidad !== 'string' || unidad.trim() === '' || unidad.trim().length > UNIDAD_MEDIDA_MAX) {
      return `El campo unidad_medida debe ser un texto de 1 a ${UNIDAD_MEDIDA_MAX} caracteres`;
    }
  }
  if (producto.especificaciones != null && (typeof producto.especificaciones !== 'object' || Array.isArray(producto.especificaciones))) {
    return 'El campo especificaciones debe ser un objeto { clave: valor }';
  }

  // Proveedor principal: una fila de ProductoProveedor de este mismo producto.
  if (producto.proveedor_principal_id != null) {
    if (!current) return 'El proveedor principal se asigna después de crear el producto y cargar sus precios';
    const oferta = await productoProveedorModel.getById(producto.proveedor_principal_id);
    if (!oferta || oferta.producto_id !== current.id) {
      return 'El proveedor principal tiene que ser uno de los proveedores que venden este producto';
    }
  }
  return null;
}

const base = createController(productoModel, {
  notFoundMessage: 'Producto no encontrado',
  required: ['sku', 'nombre'],
  enums: { estado_catalogo: ESTADOS_CATALOGO },
  references: { categoria_id: categoriaModel, marca_id: marcaModel, deposito_id: depositoModel },
  unique: [['sku']],
  validate,
  usedBy: [
    { model: movimientoModel, field: 'producto_id', label: ['movimiento', 'movimientos'] },
    { model: productoProveedorModel, field: 'producto_id', label: ['relación producto-proveedor', 'relaciones producto-proveedor'] },
    { model: ordenCompraItemModel, field: 'producto_id', label: ['ítem de orden de compra', 'ítems de orden de compra'] },
    { model: listaPreciosItemModel, field: 'producto_sugerido_id', label: ['ítem de lista de precios', 'ítems de lista de precios'] },
  ],
});

function rejectStockFields(body) {
  const enviados = STOCK_FIELDS.filter((field) => Object.hasOwn(body, field));
  if (enviados.length) {
    throw new ValidationError(400, `El stock no se edita directo (${enviados.join(', ')}): registrá un movimiento`);
  }
}

// Si cambia el precio de venta, se registra cuándo.
function stampPrecioVenta(body, current) {
  if (Object.hasOwn(body, 'precio_venta') && body.precio_venta !== current?.precio_venta) {
    body.precio_venta_actualizado_en = new Date().toISOString();
  }
}

async function create(req, res) {
  try {
    const body = { ...getBody(req) };
    rejectStockFields(body);
    delete body.precio_venta_actualizado_en;

    const [config, depositos] = await Promise.all([configuracionModel.get(), depositoModel.getAll()]);
    const predeterminado = depositos.find((d) => d.es_predeterminado) ?? depositos[0];
    const producto = {
      estado_catalogo: 'activo',
      unidad_medida: 'u',
      especificaciones: {},
      alicuota_iva: config.iva_default,
      deposito_id: predeterminado?.id ?? null,
      ...body,
      stock_actual: 0,
      stock_reservado: 0,
      stock_minimo: body.stock_minimo ?? 0,
    };
    stampPrecioVenta(producto, null);

    await base.check(producto);
    const data = await productoModel.create(producto);
    return res.status(201).json({ status: 201, data });
  } catch (error) {
    return handleError(res, error);
  }
}

async function update(req, res) {
  try {
    const current = await productoModel.getById(req.params.id);
    if (!current) {
      return res.status(404).json({ status: 404, data: { message: 'Producto no encontrado' } });
    }
    const body = { ...getBody(req) };
    rejectStockFields(body);
    delete body.precio_venta_actualizado_en;
    stampPrecioVenta(body, current);

    await base.check(body, current);
    const data = await productoModel.update(req.params.id, body);
    return res.status(200).json({ status: 200, data });
  } catch (error) {
    return handleError(res, error);
  }
}

export const getAll = base.getAll;
export const getById = base.getById;
export const remove = base.remove;
export { create, update };

export const productoController = { getAll, getById, create, update, remove };
export default productoController;
