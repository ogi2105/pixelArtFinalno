# Pixel Art – Ognjen Manić, Projekat 2 (KT3)

Aplikacija za crtanje pixel art slika sa galerijom i kolaborativnim crtanjem.

- **Frontend** (`src/`): Vue 3, Pinia, Vue Router, socket.io-client
- **Backend** (`server/`): Express, Zod, JWT, Socket.IO, SQLite (ugrađen u Node.js)

## Pokretanje

Potreban je Node.js 22.18+ ili 24.12+. Baza se pravi sama pri prvom pokretanju.

```sh
npm install
npm --prefix server install
```

Zatim u dva terminala:

```sh
npm run server   # backend, http://localhost:3000/api
npm run dev      # frontend, http://localhost:5173
```

Podešavanja su opciona: `server/.env` (videti `server/.env.example`) i `VITE_SERVER_URL` za frontend.

## Provere

```sh
npm --prefix server test     # testovi API-ja i kolaborativnog crtanja
npm run build                # provera tipova i build frontend-a
```

## Kolaborativno crtanje

1. Kada prijavljen korisnik otvori stranicu crteža, klijent se povezuje preko Socket.IO i šalje JWT token.
2. Server za svaki otvoreni crtež drži radnu verziju u memoriji i svima prosleđuje izmene i pozicije kursora.
3. Samo autor može da upiše radnu verziju u bazu (dugme „Sačuvaj trajno“).
4. Kada poslednji korisnik izađe sa crteža, nesačuvane izmene se odbacuju.
