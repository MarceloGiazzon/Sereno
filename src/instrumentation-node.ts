// No Docker aplica as migrations antes de atender e liga o agendador interno; na Vercel as
// migrations rodam no build e o agendamento é do vercel.json.
export async function registerNode() {
  const { env } = await import("./server/env");
  if (env().RUN_MIGRATIONS_ON_START) {
    const { runMigrations } = await import("./server/db/migrate");
    try {
      await runMigrations();
    } catch (err) {
      // Com o `register` falho, o Next segue de pé respondendo 500 a tudo e não se recupera quando o
      // banco volta (visto no Docker). Isso acontece num reboot da VPS, quando o Docker religa o app
      // sem esperar o banco. Encerrar deixa o `restart: unless-stopped` tentar de novo.
      console.error("Falha ao aplicar as migrations; encerrando.", err);
      process.exit(1);
    }
    console.log("Migrations aplicadas.");
  }
  if (env().internalScheduler) {
    const { startScheduler } = await import("./server/jobs/scheduler");
    startScheduler();
  }
}
