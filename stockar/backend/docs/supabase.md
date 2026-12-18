# Conectar el backend con Supabase

El backend guarda los datos en memoria (se reinician al reiniciar el servidor) o en Supabase, según `DATA_STORE` en `backend/.env`. La API y el frontend funcionan igual en los dos casos.

## 1. Crear el proyecto

1. Entrá a <https://supabase.com/dashboard> y creá un proyecto (**New project**).
2. En **Project Settings → API** copiá estos datos a `backend/.env`:

   ```env
   SUPABASE_URL=https://<tu-proyecto>.supabase.co
   SUPABASE_ANON_KEY=<anon public>
   SUPABASE_SERVICE_ROLE_KEY=<service_role secret>
   ```

   La **service role key** salta todos los permisos: va solo en `backend/.env`, que no se sube a GitHub. Nunca la pongas en el frontend.

## 2. Crear las tablas

En Supabase abrí **SQL Editor → New query**, pegá todo el contenido de [`supabase/schema.sql`](../supabase/schema.sql) y tocá **Run**. Se puede volver a ejecutar sin problema: solo crea lo que falta.

## 3. Cargar los datos de ejemplo (opcional)

```bash
cd stockar/backend
npm run db:seed
```

Carga los mismos datos de ejemplo que usa el modo en memoria. Repetirlo restablece esas filas y no toca las demás.

## 4. Activar Supabase

En `backend/.env`:

```env
DATA_STORE=supabase
```

Al reiniciar el backend (`npm run dev`) la consola muestra `Datos: Supabase`. Para volver a memoria: `DATA_STORE=memoria`.

## Notas

- Las tablas tienen Row Level Security activado sin políticas: con la anon key no se lee ni se escribe nada. Solo el backend accede, con la service role key.
- Las validaciones de negocio siguen en la API (controllers). La base agrega claves, relaciones y únicos (`sku`, nombre de marca, número de orden, código de proveedor).
- Registrar un movimiento hace dos escrituras (el movimiento y el stock del producto) que todavía no van en una transacción.
