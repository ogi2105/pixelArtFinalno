const DEV_SECRET = 'pixelart-dev-secret'

if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET mora biti podešen u produkciji.')
  }
  console.warn('JWT_SECRET nije podešen, koristi se razvojna vrednost (videti .env.example).')
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || DEV_SECRET,
  dbPath: process.env.DB_PATH || 'data/pixelart.db',
  tokenLifetimeSeconds: 7 * 24 * 60 * 60,
}
