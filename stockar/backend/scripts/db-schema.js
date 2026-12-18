// Migra el esquema (supabase/schema.sql) a la base de Supabase.
// Uso: npm run db:schema   (usa DIRECT_URL del .env: conexión directa / session pooler, puerto 5432)
// Es seguro repetirlo: solo crea lo que falta.
import { readFileSync } from 'node:fs';
import pg from 'pg';

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DIRECT_URL (o DATABASE_URL) en backend/.env');
  process.exit(1);
}

const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

try {
  await client.connect();
  await client.query(schema);
  const { rows } = await client.query(
    `select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
  );
  console.log(`Esquema aplicado. Tablas en Supabase (${rows.length}): ${rows.map((r) => r.table_name).join(', ')}`);
} catch (error) {
  console.error('No se pudo aplicar el esquema:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
