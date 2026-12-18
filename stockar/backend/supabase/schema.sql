-- StockAR: tablas para Supabase (Postgres).
-- Se ejecuta una vez en Supabase → SQL Editor → New query → pegar todo → Run.
-- Las columnas son los atributos de src/models/*.model.js. Las validaciones de negocio siguen en la API;
-- acá quedan las claves, las relaciones y los únicos como red de seguridad.

create table if not exists usuarios (
  id text primary key,
  nombre text not null,
  email text not null,
  rol text,
  avatar text,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists categorias (
  id text primary key,
  nombre text not null,
  categoria_padre_id text references categorias (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists marcas (
  id text primary key,
  nombre text not null unique,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists depositos (
  id text primary key,
  nombre text not null,
  codigo text,
  es_predeterminado boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists proveedores (
  id text primary key,
  razon_social text not null,
  cuit text,
  rubro text,
  contacto_nombre text,
  email text,
  telefono text,
  calificacion numeric,
  plazo_entrega_hs numeric,
  pedido_minimo numeric,
  condicion_pago text,
  moneda_lista text,
  descuento_pct numeric,
  bonificacion_pct numeric,
  gasto_adicional_pct numeric,
  dias_vigencia_lista numeric,
  mapeo_columnas jsonb not null default '{}',
  estado text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists productos (
  id text primary key,
  sku text not null unique,
  nombre text not null,
  descripcion_tecnica text,
  codigo_barras text,
  categoria_id text references categorias (id),
  marca_id text references marcas (id),
  modelo text,
  especificaciones jsonb not null default '{}',
  imagen text,
  unidad_medida text,
  unidades_por_paquete numeric,
  estado_catalogo text,
  stock_actual numeric not null default 0,
  stock_reservado numeric not null default 0,
  stock_minimo numeric,
  deposito_id text references depositos (id),
  ubicacion text,
  proveedor_principal_id text, -- FK a productos_proveedores, se agrega más abajo
  alicuota_iva numeric,
  margen_pct numeric,
  costo_neto numeric,
  precio_venta numeric,
  precio_venta_actualizado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists productos_proveedores (
  id text primary key,
  producto_id text not null references productos (id),
  proveedor_id text not null references proveedores (id),
  codigo_proveedor text not null,
  descripcion_proveedor text,
  precio_lista numeric,
  moneda text,
  descuento_pct_propio numeric,
  stock_proveedor numeric,
  precio_actualizado_en timestamptz,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proveedor_id, codigo_proveedor)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'productos_proveedor_principal_fk') then
    alter table productos
      add constraint productos_proveedor_principal_fk
      foreign key (proveedor_principal_id) references productos_proveedores (id);
  end if;
end $$;

create table if not exists listas_precios (
  id text primary key,
  proveedor_id text not null references proveedores (id),
  archivo_nombre text not null,
  formato text not null,
  fecha_vigencia date,
  importada_en timestamptz,
  usuario_id text references usuarios (id),
  total_filas numeric,
  filas_nuevas numeric,
  filas_con_cambio numeric,
  filas_error numeric,
  estado text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists historial_precios (
  id text primary key,
  producto_proveedor_id text not null references productos_proveedores (id),
  lista_precios_id text references listas_precios (id),
  precio numeric not null,
  vigente_desde date not null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists listas_precios_items (
  id text primary key,
  lista_precios_id text not null references listas_precios (id),
  nro_fila numeric not null,
  codigo_proveedor text,
  descripcion text,
  precio_nuevo numeric,
  precio_anterior numeric,
  tipo_cambio text not null,
  producto_proveedor_id text references productos_proveedores (id),
  producto_sugerido_id text references productos (id),
  mensaje_error text,
  resuelto boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists ordenes_compra (
  id text primary key,
  numero text not null unique,
  proveedor_id text not null references proveedores (id),
  estado text,
  fecha_entrega_estimada date,
  creada_por text references usuarios (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists ordenes_compra_items (
  id text primary key,
  orden_compra_id text not null references ordenes_compra (id),
  producto_id text not null references productos (id),
  cantidad numeric not null,
  precio_unitario numeric,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Kárdex: solo se insertan filas.
create table if not exists movimientos (
  id text primary key,
  producto_id text not null references productos (id),
  deposito_id text not null references depositos (id),
  tipo text not null,
  cantidad numeric not null,
  saldo_posterior numeric,
  fecha_hora timestamptz not null default now(),
  usuario_id text references usuarios (id),
  comprobante_ref text,
  orden_compra_id text references ordenes_compra (id),
  costo_unitario numeric,
  detalle text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Configuración general: una sola fila (id 'configuracion-01').
create table if not exists configuracion (
  id text primary key,
  iva_default numeric,
  margen_default numeric,
  tipo_cambio_usd numeric,
  dias_vigencia_default numeric,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Row Level Security activado y sin políticas: con la anon key (pública) no se puede leer ni escribir nada.
-- El backend usa la service role key, que no pasa por RLS.
alter table usuarios enable row level security;
alter table categorias enable row level security;
alter table marcas enable row level security;
alter table depositos enable row level security;
alter table proveedores enable row level security;
alter table productos enable row level security;
alter table productos_proveedores enable row level security;
alter table listas_precios enable row level security;
alter table historial_precios enable row level security;
alter table listas_precios_items enable row level security;
alter table ordenes_compra enable row level security;
alter table ordenes_compra_items enable row level security;
alter table movimientos enable row level security;
alter table configuracion enable row level security;
