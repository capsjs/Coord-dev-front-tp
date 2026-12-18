// Remet la base à zéro avec le jeu de démo (SCRUM-71). Lancé dans le conteneur par `make seed`.
import { migrate, pool, waitForDb } from './db.js';
import { resetData } from './seed.js';

await waitForDb();
await migrate();
await resetData();
await pool.end();
console.log('[seed] Base remise à zéro : admin + jeu de démo');
