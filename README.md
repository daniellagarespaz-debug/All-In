# All In

Casino virtual de entretenimiento con **fichas ficticias** (sin dinero real, sin pagos ni apuestas reales).

## Qué incluye

- **Blackjack** contra la banca con todas las opciones habituales:
  - Pedir, plantarse, **doblar**, **dividir pares** (hasta 4 manos), **rendirse** y **seguro** contra Blackjack.
  - Banca que pide hasta 17, Blackjack natural 3:2, comprobación de Blackjack natural de la banca.
  - Animaciones de reparto, fichas, resultados y mesas con soporte para `prefers-reduced-motion`.
- **Cuentas sencillas**: nombre de usuario y contraseña (sin email), con contraseñas hasheadas (`bcryptjs`).
  - Los invitados empiezan con 1.000 fichas; al crear una cuenta se conserva el saldo del invitado.
  - Iniciar sesión recupera tus fichas y tu historial desde la base de datos.
- **Saldo e historial persistentes**: cada apuesta, pago, seguro, recarga y saldo inicial queda registrado en `Transaction`.
- **Recarga de rescate**: si te quedas a 0 fichas puedes recargar 100 fichas gratis para seguir jugando.
- **Lógica autoritativa en servidor**: el motor del juego es puro y testeable; el cliente solo envía acciones.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS 4
- Prisma + SQLite (base de datos local)
- Vitest (tests del motor)
- bcryptjs (hash de contraseñas)

## Requisitos

- Node.js 20+ (probado con Node 24)

## Ejecutar en local

```bash
# 1. Instalar dependencias
npm install

# 2. Crear/actualizar la base de datos SQLite y aplicar migraciones
npx prisma migrate dev

# 3. Levantar el servidor de desarrollo
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

> Si ya tienes `node_modules` y `prisma/dev.db`, basta con `npm run dev`.

## Scripts

| Script | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run start` | Ejecutar build de producción |
| `npm run test` | Tests del motor (Vitest) |
| `npm run lint` | ESLint |

## Base de datos

- Archivo local: `prisma/dev.db` (SQLite, ignorado por Git).
- Esquema: `prisma/schema.prisma`; migraciones: `prisma/migrations/`.
- Modelos:
  - `Player`: identificador, nombre, `username` único, `passwordHash` opcional (invitados), `balance`.
  - `GameSession`: estado completo de cada mano (JSON), apuesta, resultado, beneficio neto y estado (`active`/`settled`/`abandoned`).
  - `Transaction`: movimiento de fichas (`bonus`, `bet`, `payout`, `recharge`) con importe y saldo resultante.
- Identificación de invitados mediante cookie httpOnly `allin_player_id`; al iniciar sesión la cookie pasa a apuntar a la cuenta.

Comandos útiles de Prisma:

```bash
npx prisma migrate dev    # aplicar migraciones en desarrollo
npx prisma migrate status # comprobar estado de migraciones
npx prisma studio         # explorar datos en una UI local
npx prisma generate       # regenerar el cliente Prisma
```

## Estructura

- `src/engine/cards/` — baraja, barajado y reparto.
- `src/engine/blackjack/` — reglas y máquina de estados (multi-mano, doble, split, rendición, seguro).
- `src/features/blackjack/` — UI de la mesa.
- `src/components/` — logo, cartas y panel de cuenta.
- `src/app/actions/` — server actions (autenticación, apuestas, manos, saldo e historial).
- `src/lib/` — cliente Prisma y gestión de jugador/cookie.
- `src/app/` — rutas (lobby y `/blackjack`).
- `prisma/` — esquema y migraciones.
- `public/` — logo y fichas.
- `tests/` — tests del motor.

## Nota

Proyecto solo para diversión. Todas las fichas son ficticias: no hay dinero real, pagos ni apuestas reales.
