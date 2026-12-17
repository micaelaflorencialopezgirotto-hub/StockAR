import { useEffect, useState } from 'react';
import { create, update, getAll as getProducts } from '../services/products.service.js';
import { getAll as getSuppliers } from '../services/suppliers.service.js';
import { getAll as getBrands, create as createBrand } from '../services/brands.service.js';
import { getAll as getCategories, create as createCategory } from '../services/categories.service.js';
import { getAll as getWarehouses, create as createWarehouse } from '../services/warehouses.service.js';
import { getAll as getProductSuppliers } from '../services/productSuppliers.service.js';
import { get as getSettings } from '../services/settings.service.js';
import { resizeImage } from '../lib/image.js';
import { costoNetoFinal, precioVentaSugerido } from '../lib/pricing.js';
import {
  CATALOG_STATES,
  SelectIcon,
  UNIDADES_MEDIDA,
  errorClass,
  fieldClass,
  formatMoney,
  formatQty,
  inputClass,
  labelClass,
  secondaryButton,
  selectClass,
} from './ui.jsx';

// Campos del producto que se cargan en P3 (docs/modelo-datos.md). El stock no está: lo mueven los movimientos.
const TEXT_FIELDS = ['nombre', 'sku', 'codigo_barras', 'modelo', 'descripcion_tecnica', 'ubicacion', 'imagen'];
const ID_FIELDS = ['categoria_id', 'marca_id', 'deposito_id', 'proveedor_principal_id'];
const ENUM_FIELDS = ['unidad_medida', 'estado_catalogo'];
const NUMBER_FIELDS = ['unidades_por_paquete', 'stock_minimo', 'alicuota_iva', 'margen_pct', 'costo_neto', 'precio_venta'];
const FIELDS = [...TEXT_FIELDS, ...ID_FIELDS, ...ENUM_FIELDS, ...NUMBER_FIELDS];
// Valor de los selects de categoría, marca, unidad de medida y depósito que habilita escribir uno nuevo.
const NEW_OPTION = '__nueva__';
// Selects que aceptan "Otra…": de qué lista de opciones salen y cómo se crea la nueva.
const CREATABLE = {
  categoria_id: { optionsKey: 'categories', create: (nombre) => createCategory({ nombre }), nuevo: 'la nueva categoría' },
  marca_id: { optionsKey: 'brands', create: (nombre) => createBrand({ nombre }), nuevo: 'la nueva marca' },
  deposito_id: { optionsKey: 'warehouses', create: (nombre) => createWarehouse({ nombre }), nuevo: 'el nuevo depósito' },
};
const EMPTY_NEW_NAMES = { categoria_id: '', marca_id: '', unidad_medida: '', deposito_id: '' };
const UNIDAD_MEDIDA_MAX = 20; // igual que el backend
const sameText = (a, b) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');
const cleanName = (text) => text.trim().replace(/\s+/g, ' ');

// Unidades sugeridas + las escritas a mano que ya usan otros productos (sin repetir).
function unitOptions(products) {
  const units = [...UNIDADES_MEDIDA];
  for (const p of products) {
    const u = p.unidad_medida;
    if (u && !units.some((o) => sameText(o.value, u))) units.push({ value: u, label: u });
  }
  return units;
}

const EMPTY = { ...Object.fromEntries(FIELDS.map((f) => [f, ''])), unidad_medida: 'u', estado_catalogo: 'activo' };

// Producto nuevo: IVA y margen de Configuración, depósito predeterminado.
function newValues(settings, warehouses) {
  const deposito = warehouses.find((w) => w.es_predeterminado) ?? warehouses[0];
  return {
    ...EMPTY,
    alicuota_iva: settings?.iva_default != null ? String(settings.iva_default) : '',
    margen_pct: settings?.margen_default != null ? String(settings.margen_default) : '',
    deposito_id: deposito?.id ?? '',
  };
}

function toFormValues(product) {
  return Object.fromEntries(
    FIELDS.map((key) => [key, product[key] == null ? EMPTY[key] : String(product[key])])
  );
}

// especificaciones { clave: valor } ↔ filas editables.
const toSpecRows = (specs) => Object.entries(specs ?? {}).map(([clave, valor]) => ({ clave, valor: String(valor) }));
function toSpecs(rows) {
  return Object.fromEntries(
    rows
      .filter((r) => r.clave.trim() !== '')
      .map((r) => {
        const valor = r.valor.trim();
        return [r.clave.trim(), /^-?\d+(\.\d+)?$/.test(valor) ? Number(valor) : valor];
      })
  );
}

// Vacío → null; números como número. En el alta se omiten los null para que apliquen los defaults del backend.
function toPayload(values, specRows, { omitNulls }) {
  const payload = {};
  for (const key of FIELDS) {
    const raw = values[key].trim();
    const value = raw === '' ? null : NUMBER_FIELDS.includes(key) ? Number(raw) : raw;
    if (value === null && omitNulls) continue;
    payload[key] = value;
  }
  payload.especificaciones = toSpecs(specRows);
  return payload;
}

// "Tornillería › Hexagonales" para subcategorías.
function categoryLabel(category, byId) {
  const parent = category.categoria_padre_id ? byId[category.categoria_padre_id] : null;
  return parent ? `${parent.nombre} › ${category.nombre}` : category.nombre;
}

// product: producto a editar, o null para crear uno nuevo.
// onSaved(product, { created }): se creó o editó un producto.
// onCancel(): se canceló la edición.
// suppliersRefreshTrigger: cuando cambia (p. ej. se creó un proveedor), recarga las opciones de los selects.
export default function ProductForm({ product = null, onSaved, onCancel, suppliersRefreshTrigger }) {
  const [values, setValues] = useState(EMPTY);
  const [specRows, setSpecRows] = useState([]);
  const [newNames, setNewNames] = useState(EMPTY_NEW_NAMES); // nombres escritos a mano en "Otra categoría/marca/unidad"
  const [options, setOptions] = useState({ suppliers: [], brands: [], categories: [], warehouses: [], settings: null, units: UNIDADES_MEDIDA });
  const [offers, setOffers] = useState([]); // ProductoProveedor de este producto (candidatos a proveedor principal)
  const [optionsError, setOptionsError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [imageError, setImageError] = useState(null);
  const [imageKey, setImageKey] = useState(0); // para vaciar el <input type="file">

  const isEditing = product !== null;

  useEffect(() => {
    let cancelled = false;
    setOptionsError(null);
    Promise.all([getSuppliers(), getBrands(), getCategories(), getWarehouses(), getSettings(), getProducts()])
      .then(([suppliers, brands, categories, warehouses, settings, products]) => {
        if (!cancelled) setOptions({ suppliers, brands, categories, warehouses, settings, units: unitOptions(products) });
      })
      .catch((err) => {
        if (!cancelled) setOptionsError(err.response?.data?.data?.message || 'No se pudieron cargar las opciones del formulario');
      });
    return () => {
      cancelled = true;
    };
  }, [suppliersRefreshTrigger]);

  // Al abrir un producto (o uno nuevo) se cargan sus valores.
  useEffect(() => {
    setValues(product ? toFormValues(product) : newValues(options.settings, options.warehouses));
    setSpecRows(product ? toSpecRows(product.especificaciones) : []);
    setNewNames(EMPTY_NEW_NAMES);
    setError(null);
    setImageError(null);
    setImageKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product]);

  // Producto nuevo: cuando llegan Configuración y depósitos, completa los defaults que sigan vacíos.
  useEffect(() => {
    if (product) return;
    const defaults = newValues(options.settings, options.warehouses);
    setValues((v) => ({
      ...v,
      alicuota_iva: v.alicuota_iva || defaults.alicuota_iva,
      margen_pct: v.margen_pct || defaults.margen_pct,
      deposito_id: v.deposito_id || defaults.deposito_id,
    }));
  }, [product, options.settings, options.warehouses]);

  // Proveedores que venden este producto: solo existen si el producto ya está creado.
  useEffect(() => {
    if (!product) {
      setOffers([]);
      return;
    }
    let cancelled = false;
    getProductSuppliers({ producto_id: product.id })
      .then((data) => {
        if (!cancelled) setOffers(data);
      })
      .catch(() => {
        if (!cancelled) setOffers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [product, suppliersRefreshTrigger]);

  function handleChange(e) {
    setValues({ ...values, [e.target.name]: e.target.value });
  }

  async function handleImage(e) {
    const file = e.target.files?.[0];
    setImageError(null);
    if (!file) return;
    try {
      const imagen = await resizeImage(file);
      setValues((v) => ({ ...v, imagen }));
    } catch (err) {
      setImageError(err.message);
      setImageKey((k) => k + 1);
    }
  }

  function removeImage() {
    setValues({ ...values, imagen: '' });
    setImageError(null);
    setImageKey((k) => k + 1);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payloadValues = { ...values };
      for (const field of Object.keys(CREATABLE)) {
        if (values[field] === NEW_OPTION) payloadValues[field] = await resolveNewOption(field);
      }
      if (values.unidad_medida === NEW_OPTION) payloadValues.unidad_medida = resolveNewUnit();
      const saved = isEditing
        ? await update(product.id, toPayload(payloadValues, specRows, { omitNulls: false }))
        : await create(toPayload(payloadValues, specRows, { omitNulls: true }));
      if (!isEditing) {
        setValues(newValues(options.settings, options.warehouses));
        setSpecRows([]);
        setNewNames(EMPTY_NEW_NAMES);
        setImageKey((k) => k + 1);
      }
      onSaved?.(saved, { created: !isEditing });
    } catch (err) {
      setError(
        err.response?.data?.data?.message ||
          (err.response ? null : err.message) ||
          (isEditing ? 'No se pudo guardar el producto' : 'No se pudo crear el producto')
      );
    } finally {
      setSubmitting(false);
    }
  }

  // "Otra categoría/marca": si el nombre ya existe se reutiliza; si no, se crea antes de guardar el producto.
  async function resolveNewOption(field) {
    const { optionsKey, create: createOption, nuevo } = CREATABLE[field];
    const nombre = cleanName(newNames[field]);
    if (!nombre) throw new Error(`Escribí el nombre de ${nuevo}`);
    const existing = options[optionsKey].find((o) => sameText(o.nombre, nombre));
    const item = existing ?? (await createOption(nombre));
    if (!existing) setOptions((o) => ({ ...o, [optionsKey]: [...o[optionsKey], item] }));
    setValues((v) => ({ ...v, [field]: item.id }));
    setNewNames((n) => ({ ...n, [field]: '' }));
    return item.id;
  }

  // "Otra unidad": no es una tabla, se guarda el texto en el producto. Si coincide con una existente se usa esa.
  function resolveNewUnit() {
    const unidad = cleanName(newNames.unidad_medida);
    if (!unidad) throw new Error('Escribí la nueva unidad de medida');
    const existing = options.units.find((u) => sameText(u.value, unidad) || sameText(u.label, unidad));
    const value = existing?.value ?? unidad;
    if (!existing) setOptions((o) => ({ ...o, units: [...o.units, { value, label: value }] }));
    setValues((v) => ({ ...v, unidad_medida: value }));
    setNewNames((n) => ({ ...n, unidad_medida: '' }));
    return value;
  }

  // Campo de texto que aparece debajo del select al elegir "Otra…".
  const newOptionInput = (field, inputName, { nuevo = CREATABLE[field]?.nuevo, maxLength = 60 } = {}) =>
    values[field] === NEW_OPTION && (
      <input
        name={inputName}
        aria-label={`Nombre de ${nuevo}`}
        value={newNames[field]}
        onChange={(e) => setNewNames({ ...newNames, [field]: e.target.value })}
        placeholder={`Escribí ${nuevo}`}
        required
        maxLength={maxLength}
        autoFocus
        className={inputClass}
      />
    );

  // Cálculos del modelo de datos (no se guardan).
  const suppliersById = Object.fromEntries(options.suppliers.map((s) => [s.id, s]));
  const categoriesById = Object.fromEntries(options.categories.map((c) => [c.id, c]));
  const principal = offers.find((o) => o.id === values.proveedor_principal_id);
  const costoPrincipal = principal ? costoNetoFinal(principal, suppliersById[principal.proveedor_id]) : null;
  const num = (v) => (v.trim() === '' ? null : Number(v));
  const costo = num(values.costo_neto);
  const precio = num(values.precio_venta);
  const iva = num(values.alicuota_iva);
  const sugerido = precioVentaSugerido(costo, num(values.margen_pct));
  const ganancia = costo != null && precio != null ? precio - costo : null;
  const precioConIva = precio != null && iva != null ? precio * (1 + iva / 100) : null;

  const numberInput = (name, { step = 'any', min = '0', prefix } = {}) => (
    <span className="relative">
      {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-label-code text-label-code text-outline">{prefix}</span>}
      <input
        type="number"
        name={name}
        value={values[name]}
        onChange={handleChange}
        min={min}
        step={step}
        className={`${inputClass} text-right font-label-tabular text-label-tabular ${prefix ? 'pl-12' : ''}`}
      />
    </span>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-space-md font-sans">
      <FormSection number="01" title="Información general">
        <div className="grid grid-cols-1 gap-space-md md:grid-cols-3">
          <label className={`${fieldClass} md:col-span-2`}>
            <span className={labelClass}>Nombre <span className="text-error">*</span></span>
            <input name="nombre" value={values.nombre} onChange={handleChange} required maxLength={120} className={inputClass} />
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Código (SKU) <span className="text-error">*</span></span>
            <input name="sku" value={values.sku} onChange={handleChange} required maxLength={30} className={`${inputClass} bg-surface-container-low font-label-code text-label-code uppercase`} />
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Código de barras (EAN)</span>
            <input name="codigo_barras" value={values.codigo_barras} onChange={handleChange} maxLength={14} inputMode="numeric" className={`${inputClass} font-label-code text-label-code`} />
          </label>

          <label className={`${fieldClass} md:col-span-2`}>
            <span className={labelClass}>Categoría</span>
            <span className="relative">
              <select name="categoria_id" value={values.categoria_id} onChange={handleChange} className={selectClass}>
                <option value="">— Sin categoría —</option>
                {options.categories.map((c) => (
                  <option key={c.id} value={c.id}>{categoryLabel(c, categoriesById)}</option>
                ))}
                <option value={NEW_OPTION}>+ Otra categoría…</option>
              </select>
              <SelectIcon />
            </span>
            {newOptionInput('categoria_id', 'nueva_categoria')}
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Marca</span>
            <span className="relative">
              <select name="marca_id" value={values.marca_id} onChange={handleChange} className={selectClass}>
                <option value="">— Sin marca —</option>
                {options.brands.map((b) => (
                  <option key={b.id} value={b.id}>{b.nombre}</option>
                ))}
                <option value={NEW_OPTION}>+ Otra marca…</option>
              </select>
              <SelectIcon />
            </span>
            {newOptionInput('marca_id', 'nueva_marca')}
          </label>

          <label className={`${fieldClass} md:col-span-2`}>
            <span className={labelClass}>Modelo</span>
            <input name="modelo" value={values.modelo} onChange={handleChange} maxLength={60} className={inputClass} />
          </label>

          <label className={`${fieldClass} md:col-span-3`}>
            <span className={labelClass}>Descripción técnica</span>
            <textarea
              name="descripcion_tecnica"
              value={values.descripcion_tecnica}
              onChange={handleChange}
              rows={3}
              className="w-full resize-y rounded border border-outline-variant bg-surface-container-lowest p-3 font-body-md text-body-md text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
        </div>
      </FormSection>

      <FormSection number="02" title="Catálogo y stock">
        <div className="grid grid-cols-1 gap-space-md md:grid-cols-3">
          <label className={fieldClass}>
            <span className={labelClass}>Unidad de medida</span>
            <span className="relative">
              <select name="unidad_medida" value={values.unidad_medida} onChange={handleChange} className={selectClass}>
                {options.units.map((u) => (
                  <option key={u.value} value={u.value}>{u.label}</option>
                ))}
                {values.unidad_medida && values.unidad_medida !== NEW_OPTION && !options.units.some((u) => u.value === values.unidad_medida) && (
                  <option value={values.unidad_medida}>{values.unidad_medida}</option>
                )}
                <option value={NEW_OPTION}>+ Otra unidad…</option>
              </select>
              <SelectIcon />
            </span>
            {newOptionInput('unidad_medida', 'nueva_unidad', { nuevo: 'la nueva unidad de medida', maxLength: UNIDAD_MEDIDA_MAX })}
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Unidades por paquete</span>
            {numberInput('unidades_por_paquete', { step: '1', min: '1' })}
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Stock mínimo (punto de pedido)</span>
            {numberInput('stock_minimo')}
          </label>

          <fieldset className="md:col-span-3">
            <legend className={`mb-1.5 ${labelClass}`}>Estado en el catálogo</legend>
            <div className="grid grid-cols-1 gap-space-sm sm:grid-cols-3">
              {Object.entries(CATALOG_STATES).map(([value, state]) => (
                <label
                  key={value}
                  className="flex cursor-pointer items-center gap-space-sm rounded border border-outline-variant bg-surface-container-lowest p-3 hover:border-outline has-[:checked]:border-primary-container has-[:checked]:bg-surface-container-low"
                >
                  <input type="radio" name="estado_catalogo" value={value} checked={values.estado_catalogo === value} onChange={handleChange} className="size-4 accent-primary-container" />
                  <span className="font-body-md text-body-md font-medium text-on-surface">{state.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className={fieldClass}>
            <span className={labelClass}>Depósito</span>
            <span className="relative">
              <select name="deposito_id" value={values.deposito_id} onChange={handleChange} className={selectClass}>
                <option value="">— Sin depósito —</option>
                {options.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.nombre}{w.es_predeterminado ? ' (predeterminado)' : ''}</option>
                ))}
                <option value={NEW_OPTION}>+ Otro depósito…</option>
              </select>
              <SelectIcon />
            </span>
            {newOptionInput('deposito_id', 'nuevo_deposito')}
          </label>

          <label className={`${fieldClass} md:col-span-2`}>
            <span className={labelClass}>Ubicación en el depósito</span>
            <input name="ubicacion" value={values.ubicacion} onChange={handleChange} maxLength={40} placeholder="Pasillo B · Est. 04" className={`${inputClass} font-label-code text-label-code`} />
          </label>

          <p className="font-body-sm text-body-sm text-outline md:col-span-3">
            {isEditing
              ? <>Stock actual: <span className="font-label-code text-label-code text-on-surface">{formatQty(product.stock_actual, product.unidad_medida)}</span> · reservado: <span className="font-label-code text-label-code text-on-surface">{formatQty(product.stock_reservado, product.unidad_medida)}</span>. El stock se modifica registrando movimientos.</>
              : 'El producto se crea con stock 0. Para cargar el stock inicial, registrá una entrada en Movimientos.'}
          </p>
        </div>
      </FormSection>

      <FormSection number="03" title="Precio y proveedor principal">
        <div className="grid grid-cols-1 gap-space-md md:grid-cols-4">
          <label className={`${fieldClass} md:col-span-3`}>
            <span className={labelClass}>Proveedor principal</span>
            <span className="relative">
              <select
                name="proveedor_principal_id"
                value={values.proveedor_principal_id}
                onChange={handleChange}
                disabled={!isEditing || offers.length === 0}
                className={`${selectClass} disabled:bg-surface-container-low disabled:text-outline`}
              >
                <option value="">— Sin proveedor principal —</option>
                {offers.map((o) => {
                  const supplier = suppliersById[o.proveedor_id];
                  return (
                    <option key={o.id} value={o.id}>
                      {supplier?.razon_social ?? o.proveedor_id} · {o.codigo_proveedor} · {formatMoney(o.precio_lista, o.moneda)}{o.activo ? '' : ' (inactivo)'}
                    </option>
                  );
                })}
              </select>
              <SelectIcon />
            </span>
            <span className="font-body-sm text-body-sm text-outline">
              {!isEditing
                ? 'Se elige entre los proveedores que venden el producto: creá el producto y cargá sus precios en Listas de precios.'
                : offers.length === 0
                  ? 'Ningún proveedor tiene este producto en su lista. Cargá precios en Listas de precios.'
                  : costoPrincipal != null
                    ? `Costo neto final del proveedor (con descuento, bonificación y gastos): ${formatMoney(costoPrincipal, principal?.moneda)}`
                    : 'Elegí uno de los proveedores que venden este producto.'}
            </span>
          </label>

          <div className="flex items-start md:pt-6">
            <button
              type="button"
              disabled={costoPrincipal == null}
              onClick={() => setValues({ ...values, costo_neto: String(costoPrincipal) })}
              className={`${secondaryButton} w-full justify-center py-2 disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <span className="material-symbols-outlined text-[16px]">sync</span>
              Usar su costo
            </button>
          </div>

          <label className={fieldClass}>
            <span className={labelClass}>Costo neto</span>
            {numberInput('costo_neto', { prefix: 'ARS $' })}
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Margen comercial (%)</span>
            {numberInput('margen_pct')}
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Alícuota IVA (%)</span>
            {numberInput('alicuota_iva')}
          </label>

          <label className={fieldClass}>
            <span className={labelClass}>Precio de venta (sin IVA)</span>
            {numberInput('precio_venta', { prefix: 'ARS $' })}
          </label>

          <div className="flex flex-wrap items-center gap-x-space-lg gap-y-space-xs rounded border border-outline-variant bg-surface-container-low px-space-md py-space-sm font-body-sm text-body-sm text-on-surface-variant md:col-span-4">
            <span>
              Sugerido (costo + margen): <span className="font-label-code text-label-code text-on-surface">{formatMoney(sugerido)}</span>
              {sugerido != null && sugerido !== precio && (
                <button type="button" onClick={() => setValues({ ...values, precio_venta: String(sugerido) })} className="ml-space-sm font-medium text-info hover:underline">
                  Usar
                </button>
              )}
            </span>
            <span>
              Ganancia unitaria:{' '}
              <span className={`font-label-code text-label-code ${ganancia != null && ganancia < 0 ? 'text-on-danger-container' : 'text-on-surface'}`}>{formatMoney(ganancia)}</span>
            </span>
            <span>
              Precio final con IVA: <span className="font-label-code text-label-code text-on-surface">{formatMoney(precioConIva)}</span>
            </span>
          </div>
        </div>
      </FormSection>

      <FormSection number="04" title="Especificaciones técnicas">
        <div className="space-y-space-sm">
          {specRows.length === 0 && (
            <p className="font-body-sm text-body-sm text-outline">Sin especificaciones. Sumá las que sirvan para buscar equivalencias: diámetro, RPM, grano, medida…</p>
          )}
          {specRows.map((row, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-space-sm">
              <input
                aria-label="Característica"
                placeholder="Característica (ej. diametro_mm)"
                value={row.clave}
                onChange={(e) => setSpecRows(specRows.map((r, j) => (j === i ? { ...r, clave: e.target.value } : r)))}
                className={`${inputClass} font-label-code text-label-code`}
              />
              <input
                aria-label="Valor"
                placeholder="Valor (ej. 115)"
                value={row.valor}
                onChange={(e) => setSpecRows(specRows.map((r, j) => (j === i ? { ...r, valor: e.target.value } : r)))}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setSpecRows(specRows.filter((_, j) => j !== i))}
                aria-label="Quitar especificación"
                className="rounded border border-outline-variant bg-surface-container-lowest px-2 text-outline hover:bg-surface-container-low hover:text-error"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setSpecRows([...specRows, { clave: '', valor: '' }])} className={secondaryButton}>
            <span className="material-symbols-outlined text-[16px]">add</span>
            Agregar especificación
          </button>
        </div>
      </FormSection>

      <FormSection number="05" title="Imagen">
        <div className="flex flex-col gap-space-md sm:flex-row sm:items-start">
          <div className="flex aspect-square w-40 shrink-0 items-center justify-center overflow-hidden rounded border border-outline-variant bg-surface-container-low">
            {values.imagen ? (
              <img src={values.imagen} alt="Vista previa del producto" className="size-full object-contain" />
            ) : (
              <span className="material-symbols-outlined text-[40px] text-outline-variant">image</span>
            )}
          </div>
          <div className="flex flex-col gap-space-sm">
            <label className={fieldClass}>
              <span className={labelClass}>{values.imagen ? 'Reemplazar imagen' : 'Subir imagen'}</span>
              <input
                key={imageKey}
                type="file"
                accept="image/*"
                onChange={handleImage}
                className="font-body-md text-body-md text-on-surface-variant file:mr-space-sm file:rounded file:border file:border-outline-variant file:bg-surface-container-lowest file:px-3 file:py-1.5 file:font-body-sm file:text-body-sm file:font-medium file:text-on-surface hover:file:bg-surface-container-low"
              />
            </label>
            <span className="font-body-sm text-body-sm text-outline">JPG, PNG o WebP. Se achica a 480 px antes de guardarse.</span>
            {values.imagen && (
              <button
                type="button"
                onClick={removeImage}
                className="inline-flex w-fit items-center gap-1 rounded border border-error-container bg-surface-container-lowest px-3 py-1.5 font-body-sm text-body-sm font-medium text-error hover:bg-error-container/40"
              >
                <span className="material-symbols-outlined text-[16px]">delete</span>
                Quitar imagen
              </button>
            )}
            {imageError && <p className={errorClass}>{imageError}</p>}
          </div>
        </div>
      </FormSection>

      {optionsError && <p className={errorClass}>{optionsError}</p>}
      {error && <p className={errorClass}>{error}</p>}

      <div className="flex justify-end gap-space-sm">
        {isEditing && (
          <button
            type="button"
            onClick={() => onCancel?.()}
            disabled={submitting}
            className="rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-body-md text-body-md font-medium text-on-surface hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded bg-primary-container px-4 py-2 font-body-md text-body-md font-medium text-on-primary hover:bg-on-primary-fixed-variant disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
        >
          <span className="material-symbols-outlined text-[18px]">save</span>
          {submitting ? 'Guardando…' : isEditing ? 'Guardar cambios' : 'Crear producto'}
        </button>
      </div>
    </form>
  );
}

function FormSection({ number, title, children }) {
  return (
    <section className="rounded border border-outline-variant bg-surface-container-lowest p-space-lg">
      <div className="mb-space-lg flex items-center gap-space-sm border-b border-surface-container-high pb-space-md">
        <span className="rounded bg-surface-container-low px-1.5 py-0.5 font-label-code text-label-code text-on-surface-variant">{number}</span>
        <h3 className="font-headline-md text-headline-md text-on-surface">{title}</h3>
      </div>
      {children}
    </section>
  );
}
