// Supprime les données laissées par les tests d'intégration et les scénarios BDD, sans toucher au jeu de démo
// ni aux données saisies à la main. Les comptes de test ont des emails reconnaissables (test-, bdd- et
// charge-…@example.com) : leurs événements et inscriptions partent en cascade (ON DELETE CASCADE).
// Lancé automatiquement après `make test`, `make bdd`, `make coverage` et `make charge` ; à la main : npm run clean:test-data
import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_HOST_PORT ?? 3307),
  user: process.env.DB_USER ?? 'events',
  password: process.env.DB_PASSWORD ?? 'events',
  database: process.env.DB_NAME ?? 'events',
});

try {
  const [r] = await conn.query(
    `DELETE FROM users WHERE email LIKE 'test-%@example.com' OR email LIKE 'bdd-%@example.com'
       OR email LIKE 'charge-%@example.com'`,
  );
  console.log(`[clean] ${r.affectedRows} compte(s) de test supprimé(s), avec leurs événements et inscriptions`);
} catch (err) {
  console.error(`[clean] Nettoyage impossible (${err.code ?? err.message}) : la base tourne-t-elle ? (make up)`);
  process.exitCode = 1;
} finally {
  await conn.end();
}
