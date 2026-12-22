# All In

Casino virtual de entretenimiento (dinero ficticio, sin dinero real).

## Qué incluye por ahora

- **Blackjack** contra la banca (NPC con reglas fijas: pide hasta 17).
- Saldo en fichas ficticias persistido en **base de datos local (SQLite)**.
- Historial de manos y transacciones (apuestas, pagos, recargas).
- Sesiones de juego guardadas en servidor (la lógica se resuelve en el servidor, no en el navegador).
- Motor de juego separado de la UI (testeable).

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS
- Prisma + SQLite (persistencia local)
- Vitest (tests de la lógica)

## Requisitos

- Node.js 20+ (probado con Node 24)

## Ejecutar en local

```bash
# 1. Instalar dependencias
npm install

# 2. Crear la base de datos (SQLite) y aplicar migraciones
npx prisma migrate dev

# 3. Levantar el servidor de desarrollo
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

> Si ya tienes `node_modules` instalado, para levantar solo necesitas: `npm run dev`.

## Scripts

- `npm run dev` — servidor de desarrollo
- `npm run build` — build de producción
- `npm run start` — ejecutar build
- `npm run test` — tests del motor (Vitest)
- `npm run lint` — lint

## Base de datos

- Archivo local: `prisma/dev.db` (SQLite, no se sube a Git).
- Esquema: `prisma/schema.prisma`
- Modelos: `Player`, `GameSession`, `Transaction`.
- El jugador se identifica mediante una cookie (`allin_player_id`) y se crea automáticamente al entrar.

Comandos útiles de Prisma:

```bash
npx prisma migrate dev    # aplicar migraciones en desarrollo
npx prisma studio         # ver/editar datos en una UI local
npx prisma generate       # regenerar el cliente Prisma
```

## Estructura

- `src/engine/cards/` — baraja, reparto, utilidades de cartas
- `src/engine/blackjack/` — reglas y máquina de estados del blackjack
- `src/features/blackjack/` — UI de la mesa
- `src/app/actions/` — server actions (apuestas, manos, saldo)
- `src/lib/` — Prisma client y utilidades de jugador
- `src/app/` — rutas (lobby y `/blackjack`)
- `prisma/` — esquema y migraciones
- `tests/` — tests del motor

## Nota

Proyecto solo para diversión. No hay apuestas ni pagos reales.
