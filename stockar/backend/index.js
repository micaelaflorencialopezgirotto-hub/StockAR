import app from './src/app.js';
import { usaSupabase } from './src/db/supabase.js';

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor escuchando en el puerto ${PORT}`);
  console.log(usaSupabase ? 'Datos: Supabase' : 'Datos: en memoria (se reinician al reiniciar el servidor)');
});
