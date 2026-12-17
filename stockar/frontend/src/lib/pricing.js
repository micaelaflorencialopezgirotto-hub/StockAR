// Cálculos de precio del modelo de datos ("Valores calculados que no se guardan").

// Costo neto final de una oferta: precio_lista × (1 − desc) × (1 − bonif) × (1 + gastos).
// El descuento propio de la oferta (descuento_pct_propio) pisa el descuento general del proveedor.
export function costoNetoFinal(offer, supplier) {
  if (offer?.precio_lista == null) return null;
  const pct = (v) => Number(v ?? 0) / 100;
  const descuento = offer.descuento_pct_propio ?? supplier?.descuento_pct;
  const costo =
    Number(offer.precio_lista) *
    (1 - pct(descuento)) *
    (1 - pct(supplier?.bonificacion_pct)) *
    (1 + pct(supplier?.gasto_adicional_pct));
  return Math.round(costo * 100) / 100;
}

// Precio de venta sugerido (sin IVA): costo neto × (1 + margen).
export function precioVentaSugerido(costoNeto, margenPct) {
  if (costoNeto == null || margenPct == null) return null;
  return Math.round(Number(costoNeto) * (1 + Number(margenPct) / 100) * 100) / 100;
}
