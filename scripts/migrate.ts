import { runMigrations } from "../src/server/db/migrate";

runMigrations()
  .then(() => console.log("Migrations aplicadas."))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
