import { seed, pool } from "./db.ts";
await seed();
console.log((await pool.query("SELECT count(*) FROM twiggy.catalog")).rows);
await pool.end();
