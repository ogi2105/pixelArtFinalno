import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { config } from './config'

if (config.dbPath !== ':memory:') {
  mkdirSync(dirname(config.dbPath), { recursive: true })
}

export const db = new DatabaseSync(config.dbPath)

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    user_id       TEXT PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pictures (
    picture_id   TEXT PRIMARY KEY,
    author_id    TEXT NOT NULL REFERENCES users(user_id),
    name         TEXT NOT NULL,
    picture_data TEXT NOT NULL, -- matrica sačuvana kao JSON
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_pictures_author ON pictures(author_id);
`)
