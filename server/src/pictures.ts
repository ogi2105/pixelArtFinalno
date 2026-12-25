import { randomUUID } from 'node:crypto'
import { db } from './db'
import { ApiError } from './errors'
import type { User } from './users'

export interface Picture {
  picture_id: string
  name: string
  picture_data: string[][]
  author: User
  created_at: string
  updated_at: string
}

interface PictureRow {
  picture_id: string
  name: string
  picture_data: string
  author_id: string
  username: string
  created_at: string
  updated_at: string
}

const SELECT_PICTURE = `
  SELECT p.*, u.username
  FROM pictures p JOIN users u ON u.user_id = p.author_id
`

function toPicture(row: PictureRow): Picture {
  return {
    picture_id: row.picture_id,
    name: row.name,
    picture_data: JSON.parse(row.picture_data),
    author: { user_id: row.author_id, username: row.username },
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function getPicture(pictureId: string): Picture {
  const row = db.prepare(`${SELECT_PICTURE} WHERE p.picture_id = ?`).get(pictureId)
  if (!row) throw new ApiError('NO_SUCH_ENTITY')
  return toPicture(row as unknown as PictureRow)
}

/** Kao getPicture, ali baca NOT_YOURS ako korisnik nije autor. */
export function getOwnPicture(pictureId: string, userId: string): Picture {
  const picture = getPicture(pictureId)
  if (picture.author.user_id !== userId) throw new ApiError('NOT_YOURS')
  return picture
}

export function listPictures(options: {
  limit: number
  page: number
  author?: string
  older_first: boolean
}) {
  const where = options.author ? 'WHERE p.author_id = ?' : ''
  const params = options.author ? [options.author] : []
  const direction = options.older_first ? 'ASC' : 'DESC'

  const { total } = db
    .prepare(`SELECT COUNT(*) AS total FROM pictures p ${where}`)
    .get(...params) as { total: number }

  const offset = (options.page - 1) * options.limit
  if (offset >= total) return { pictures: [], total }

  const rows = db
    .prepare(
      `${SELECT_PICTURE} ${where}
       ORDER BY p.created_at ${direction}, p.rowid ${direction}
       LIMIT ? OFFSET ?`,
    )
    .all(...params, options.limit, offset) as unknown as PictureRow[]

  return { pictures: rows.map(toPicture), total }
}

export function createPicture(authorId: string, name: string, data: string[][]): string {
  const pictureId = randomUUID()
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO pictures (picture_id, author_id, name, picture_data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(pictureId, authorId, name, JSON.stringify(data), now, now)
  return pictureId
}

/** Menja samo prosleđena polja i vraća izmenjenu sliku. */
export function updatePicture(
  picture: Picture,
  changes: { name?: string; picture_data?: string[][] },
): Picture {
  const updated: Picture = {
    ...picture,
    name: changes.name ?? picture.name,
    picture_data: changes.picture_data ?? picture.picture_data,
    updated_at: new Date().toISOString(),
  }
  db.prepare(
    'UPDATE pictures SET name = ?, picture_data = ?, updated_at = ? WHERE picture_id = ?',
  ).run(updated.name, JSON.stringify(updated.picture_data), updated.updated_at, updated.picture_id)
  return updated
}

export function deletePicture(pictureId: string) {
  db.prepare('DELETE FROM pictures WHERE picture_id = ?').run(pictureId)
}
