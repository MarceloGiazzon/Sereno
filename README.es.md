# Sereno

**[English](README.md)** · **[Português](README.pt-BR.md)** · **[Español](README.es.md)**

Una playlist en la que quien escucha recibe **una canción por día**.

Quien la crea pega enlaces de YouTube o Spotify y escribe una nota para cada pista. Quien escucha abre un enlace, sin cuenta y sin instalar nada: ve la pista de hoy con su nota y, con el reloj en marcha, la nota de la siguiente pista **ordenándose poco a poco** durante las 24 horas previas a su liberación. Ni siquiera el título de la canción aparece antes de la hora.

![La página de presentación de Sereno: la nota de la próxima pista en tres momentos, desordenada, a la mitad y completa](docs/media/sobre-es.png)

<!-- 🧑 Grabar el GIF de la nota ordenándose en docs/media/sereno.gif (390 px de ancho) y ponerlo aquí:
![La nota de la próxima pista ordenándose](docs/media/sereno.gif)
-->

## Cómo funciona

1. **Pega los enlaces**, una canción para cada día, en el orden que quieras.
2. **Escribe una nota para cada canción.** Llega desordenada y se va acomodando hasta que se libera la canción. La letra, una traducción o los acordes son opcionales.
3. **Envía un solo enlace.** Quien lo recibe solo ve la canción del día y la abre en su propia app de YouTube o Spotify.

La app tiene una página de presentación en `/sobre` (se muestra en el idioma del navegador de quien la visita, con un selector de idioma en el pie de página).

## Qué lo hace distinto

- **Sin registro.** Quien crea recibe un enlace secreto de edición; quien escucha solo abre el enlace público. Iniciar sesión con Google, Facebook o correo y contraseña solo aparece si quien aloja la instancia lo activa.
- **Sin claves.** No hace falta ninguna cuenta ni clave de API de terceros. La única variable obligatoria es `DATABASE_URL`.
- **Sin spoilers, por diseño.** Una pista que aún no se libera no llega al navegador de nadie: ni título, ni artista, ni portada, ni enlace, ni el texto de la nota. La hora la decide el servidor.
- **Solo enlaces.** Sereno no guarda audio ni pone un reproductor en la página; abre la canción en la app de YouTube o Spotify de quien escucha.
- Letra y traducción, calendario (`.ics`), avisos push, modo "Al ritmo de cada uno" (cada oyente empieza en su propio día 1) y la interfaz en español, English y Português (pt-BR).
- Exportar, duplicar e importar; un folleto para leer e imprimir; un feed Atom; un epílogo; responder a la nota; temas por playlist.

## Levanta tu propia instancia

Cualquiera puede alojar Sereno. Los pasos completos están en **[docs/self-hosting.md](docs/self-hosting.md)** (por ahora en portugués).

**En Vercel, gratis** (con una base de datos Neon; el aviso push sale en el instante exacto de cada pista mediante Vercel Queues, en beta, y un cron diario es la red de seguridad):

[![Desplegar en Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/MarceloGiazzon/Sereno)

Al importar, define `CRON_SECRET` y `ENABLE_EXPERIMENTAL_COREPACK=1`. El primer despliegue falla sin base de datos: créala en **Storage → Neon** (solo en el entorno Production) y vuelve a desplegar. `PUBLIC_URL` se recomienda para fijar el dominio (la guía explica por qué).

**En un VPS con Docker** (HTTPS automático con Caddy y avisos push a la hora exacta):

```bash
git clone https://github.com/MarceloGiazzon/Sereno.git && cd Sereno/deploy
printf "DOMAIN=sereno.tudominio.com\nPOSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > .env
docker compose -f docker-compose.prod.yml up -d --build
```

El DNS del dominio debe apuntar al VPS antes de arrancar. Para ver el producto funcionando en media hora, la guía incluye una playlist de demostración en la que cada "día" dura 5 minutos (`scripts/examples/demo.json`).

## Desarrollo

Requisitos: Node 24 (`.nvmrc`), pnpm 10 y Docker (para Postgres).

```bash
pnpm install
cp .env.example .env
pnpm db:up          # Postgres de desarrollo
pnpm db:migrate
pnpm dev            # http://127.0.0.1:3000 (usa 127.0.0.1, no localhost)
```

| Comando | Qué hace |
|---|---|
| `pnpm verify` | lint, typecheck y pruebas unitarias (ejecútalo antes de cada commit) |
| `pnpm test:int` | pruebas de integración, contra la base de datos |
| `pnpm test:e2e` | pruebas de extremo a extremo (Playwright), con el reloj controlado |
| `pnpm perf` | build de producción y presupuesto de rendimiento (Lighthouse CI) |
| `pnpm seed:json <archivo>` | crea una playlist desde un JSON (ejemplos en `scripts/examples/`) |
| `pnpm db:generate` / `pnpm db:migrate` | genera y aplica migraciones |

Quien escriba código aquí (persona o agente) debe leer [AGENTS.md](AGENTS.md). El plan de implementación, el progreso y las dudas abiertas están en [docs/implementacao/](docs/implementacao/README.md) (en portugués).

## Arquitectura en 10 líneas

1. Una sola app **Next.js 16** (App Router, React 19, TypeScript) y una base **PostgreSQL** con Drizzle. Sin monorepo y sin servicios externos; en Vercel, el aviso exacto usa Vercel Queues (beta) de la propia plataforma.
2. `src/core/` es **puro**: calendario de liberación, motor de la nota desordenada, lectura de enlaces. No importa `next`, `react`, base de datos ni reloj; recibe `now` como parámetro.
3. `src/server/` contiene el acceso a la base, los servicios (crear, editar, escuchar), las rutas de API y los jobs (aviso push, revisión de enlaces).
4. Los datos del oyente salen **solo** de `toListenerView()`, que decide qué ya puede mostrarse. Páginas, JSON, feed, folleto, imagen para compartir, `.ics` y push pasan por ella.
5. La nota en revelación se calcula en el servidor en cada consulta; el cliente solo anima lo que recibió.
6. Quien crea se identifica con un token largo en el enlace; la base guarda solo su hash. Quien escucha al ritmo de cada uno tiene una cookie anónima.
7. `src/components/` y `src/styles/` implementan el prototipo de `mockup/`, en CSS propio, sin Tailwind ni biblioteca de componentes.
8. Los textos de la interfaz pasan por `t()` (`src/i18n/`), en tres idiomas.
9. Las pruebas incluyen un E2E obligatorio que descarga todas las salidas públicas con el reloj antes de la liberación y exige que no aparezca nada de la pista cerrada.
10. Una instancia corre con Docker Compose (app, Postgres, Caddy) o en Vercel; la app ejecuta sus propios jobs, o Vercel los llama por cron.

## Decisiones de arquitectura

Están escritas en portugués.

- [ADR 0001 · Stack: Next.js + PostgreSQL + Drizzle](docs/adr/0001-stack.md)
- [ADR 0002 · Modelo anti-spoiler](docs/adr/0002-anti-spoiler.md)
- [ADR 0003 · Solo enlaces y sin registro](docs/adr/0003-so-links-zero-cadastro.md)
- [ADR 0004 · Una sola app en lugar de un monorepo](docs/adr/0004-app-unico.md)

## Licencia

[MIT](LICENSE).
