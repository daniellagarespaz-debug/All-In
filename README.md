# All In

Casino virtual de entretenimiento con **fichas ficticias** (sin dinero real, sin pagos ni apuestas reales).

## Qué incluye

- **Acceso obligatorio con cuenta**: pantallas dedicadas de inicio de sesión (`/login`) y registro (`/register`). Solo nombre de usuario y contraseña (sin email), hasheadas con `bcryptjs`. Sin modo invitado: todas las acciones requieren sesión iniciada.
- **Blackjack** contra la banca con todas las opciones habituales:
  - Pedir, plantarse, **doblar**, **dividir pares** (hasta 4 manos), **rendirse** y **seguro** contra Blackjack.
  - Banca que pide hasta 17, Blackjack natural 3:2, comprobación de Blackjack natural de la banca.
  - **Reparto animado desde la zapatilla**: cada carta vuela una a una, a ritmo pausado (850 ms por carta, escalonadas 360 ms), desde la zapatilla del croupier hasta su casilla, con un pequeño movimiento de la zapatilla al sacar cada carta. La carta tapada gira en 3D y el veredicto no aparece hasta que termina el revelado (incluidos los empates), así siempre se ve lo ocurrido. Sonido sintetizado de cartas, fichas y resultados (Web Audio, sin archivos externos; se puede silenciar desde la cabecera). Todo respeta `prefers-reduced-motion`.
- **Saldo e historial persistentes**: cada apuesta, pago, seguro, rescate y saldo inicial queda registrado en `Transaction`. Al entrar se recupera exactamente el saldo y el historial guardados.
- **Apuestas sin techo fijo**: mínimo de 10 fichas; el máximo es todo tu saldo, así que al empezar puedes apostar hasta 1.000 y, si ganas más fichas, puedes apostar cantidades mayores.
- **Rescate pequeño**: si bajas de 10 fichas puedes solicitar **100 fichas** gratis cuando quieras (nunca recarga el saldo completo ni requiere espera).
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

Abre [http://localhost:3000](http://localhost:3000): te llevará a `/login` si aún no has iniciado sesión. Crea tu cuenta en `/register` (1.000 fichas iniciales) y juega en `/blackjack`.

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
  - `Player`: identificador, `username` único, `passwordHash` y `balance`.
  - `GameSession`: estado completo de cada mano (JSON), apuesta, resultado, beneficio neto y estado (`active`/`settled`/`abandoned`).
  - `Transaction`: movimiento de fichas (`bonus`, `bet`, `payout`, `recharge`) con importe y saldo resultante.
- La sesión se identifica con la cookie httpOnly `allin_player_id`; solo se aceptan cuentas registradas (con `username` y `passwordHash`).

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
- `src/features/blackjack/` — UI de la mesa, abanico y animación de reparto (`CardFan.tsx`).
- `src/components/` — logo, cartas con giro 3D, control de sonido y formularios de cuenta.
- `src/lib/sound.ts` — efectos sintetizados con Web Audio API.
- `src/app/actions/` — server actions (autenticación, apuestas, manos, saldo e historial).
- `src/app/login/`, `src/app/register/` — pantallas de acceso y registro.
- `src/lib/` — cliente Prisma y sesión de jugador.
- `src/app/` — rutas (lobby y `/blackjack`).
- `prisma/` — esquema y migraciones.
- `public/` — logo y fichas.
- `tests/` — tests del motor.

## Nota

Proyecto solo para diversión. Todas las fichas son ficticias: no hay dinero real, pagos ni apuestas reales.
