import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { db } from './db'
import { ApiError } from './errors'

export interface User {
  user_id: string
  username: string
}

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  length: number,
) => Promise<Buffer>

const HASH_LENGTH = 64

// Lozinka se nikad ne čuva u bazi, već samo "salt:hash".
async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const hash = await scryptAsync(password, salt, HASH_LENGTH)
  return `${salt}:${hash.toString('hex')}`
}

async function verifyPassword(password: string, stored: string) {
  const [salt = '', hash = ''] = stored.split(':')
  const actual = await scryptAsync(password, salt, HASH_LENGTH)
  return timingSafeEqual(actual, Buffer.from(hash, 'hex'))
}

export function findUserById(userId: string) {
  return db.prepare('SELECT user_id, username FROM users WHERE user_id = ?').get(userId) as
    User | undefined
}

export async function createUser(username: string, password: string): Promise<string> {
  const userId = randomUUID()
  const passwordHash = await hashPassword(password)

  // UNIQUE kolona sprečava duplikat čak i kad dva zahteva stignu istovremeno.
  const result = db
    .prepare(
      `INSERT INTO users (user_id, username, password_hash) VALUES (?, ?, ?)
       ON CONFLICT (username) DO NOTHING`,
    )
    .run(userId, username, passwordHash)

  if (Number(result.changes) === 0) throw new ApiError('DUPLICATE_USERNAME')
  return userId
}

export async function checkCredentials(username: string, password: string): Promise<User> {
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
    (User & { password_hash: string }) | undefined

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    throw new ApiError('INCORRECT_CREDENTIALS')
  }
  return { user_id: row.user_id, username: row.username }
}
