import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { io as connect, type Socket } from 'socket.io-client'

process.env.DB_PATH = ':memory:'
process.env.JWT_SECRET = 'test'
const { createApp } = await import('../src/app')
const { httpServer, collaboration } = createApp()

let origin = ''
const sockets: Socket[] = []

before(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, resolve))
  origin = `http://localhost:${(httpServer.address() as AddressInfo).port}`
})
after(async () => {
  sockets.forEach((s) => s.disconnect())
  await collaboration.io.close()
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

async function api(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${origin}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  return { status: res.status, body: (await res.json()) as Json }
}

let counter = 0
async function newUser() {
  const creds = { username: `korisnik${++counter}`, password: 'lozinka123' }
  await api('POST', '/auth/register', creds)
  return (await api('POST', '/auth/login', creds)).body as Json
}

const matrix = (size: number, color = '#ffffff') =>
  Array.from({ length: size }, () => Array<string>(size).fill(color))

async function newPicture(token: string, size = 4) {
  const res = await api('POST', '/pictures/', { name: 'Test', picture_data: matrix(size) }, token)
  return res.body.picture_id as string
}

async function expectError(promise: ReturnType<typeof api>, status: number, code: string) {
  const res = await promise
  assert.equal(res.body.code, code)
  assert.equal(res.body.failed, true)
  assert.equal(res.status, status)
  return res.body
}

function openSocket(token: string) {
  const socket = connect(origin, { auth: { token }, forceNew: true })
  sockets.push(socket)
  return socket
}
const once = (s: Socket, event: string) =>
  new Promise<Json>((resolve) => s.once(event, (value) => resolve(value)))
const send = (s: Socket, event: string, payload?: unknown): Promise<Json> =>
  s.timeout(2000).emitWithAck(event, payload)

test('registracija i login', async () => {
  const creds = { username: 'pera', password: 'lozinka123' }
  const reg = await api('POST', '/auth/register', creds)
  assert.match(reg.body.user_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4/)

  await expectError(api('POST', '/auth/register', creds), 409, 'DUPLICATE_USERNAME')
  for (const password of ['1234567', 'a'.repeat(129)]) {
    const err = await expectError(
      api('POST', '/auth/register', { username: 'x', password }),
      400,
      'INVALID_DATA',
    )
    assert.deepEqual(err.extra[0].path, ['password'])
  }
  await expectError(api('POST', '/auth/login', '{nije json'), 400, 'INVALID_DATA')
  await expectError(api('POST', '/auth/login'), 400, 'INVALID_DATA')
  await expectError(
    api('POST', '/auth/login', { ...creds, password: 'pogresna1' }),
    401,
    'INCORRECT_CREDENTIALS',
  )

  const login = await api('POST', '/auth/login', creds)
  assert.equal(login.body.user_id, reg.body.user_id)
  assert.equal(login.body.username, 'pera')
  await expectError(api('POST', '/auth/login', creds, login.body.token), 403, 'LOGGED_IN')
  await expectError(api('POST', '/auth/register', creds, login.body.token), 403, 'LOGGED_IN')
  // nevažeći token ne sme da spreči login
  assert.equal((await api('POST', '/auth/login', creds, 'los.token')).status, 200)
})

test('validacija slike', async () => {
  const { token } = await newUser()
  const post = (body: unknown) => api('POST', '/pictures', body, token)

  await expectError(api('POST', '/pictures', {}), 401, 'NOT_AUTHENTICATED')
  await expectError(post({ name: '', picture_data: matrix(1) }), 400, 'INVALID_DATA')
  await expectError(post({ name: 'a'.repeat(41), picture_data: matrix(1) }), 400, 'INVALID_DATA')
  await expectError(post({ name: 'a', picture_data: [1] }), 400, 'INVALID_DATA')

  const bad = [[], [[]], matrix(25), matrix(200), [['#fff', '#fff']], [['red']], [['#ffff']]]
  for (const picture_data of bad) {
    await expectError(post({ name: 'a', picture_data }), 400, 'BAD_PICTURE_DATA')
  }
  assert.equal((await post({ name: 'a'.repeat(40), picture_data: matrix(24) })).status, 201)
  assert.equal((await post({ name: 'a', picture_data: [['#AbC']] })).status, 201)
})

test('listanje, paginacija i filter', async () => {
  const user = await newUser()
  const ids: string[] = []
  for (let i = 0; i < 12; i++) ids.push(await newPicture(user.token))
  const list = async (query: string) =>
    (await api('GET', `/pictures/?author=${user.user_id}${query}`)).body

  const first = await list('')
  assert.equal(first.total, 12)
  assert.equal(first.pictures.length, 10)
  assert.equal(first.pictures[0].picture_id, ids[11])
  assert.equal(first.pictures[0].author.username, user.username)
  assert.equal((await list('&page=2')).pictures.length, 2)
  assert.deepEqual((await list('&page=99999999999999')).pictures, [])
  assert.equal((await list('&older_first=true')).pictures[0].picture_id, ids[0])
  assert.equal((await api('GET', '/pictures?author=nepostojeci')).body.total, 0)
  for (const q of ['limit=0', 'limit=26', 'page=0', 'page=abc']) {
    await expectError(api('GET', `/pictures?${q}`), 400, 'INVALID_DATA')
  }
})

test('izmena i brisanje', async () => {
  const [owner, other] = [await newUser(), await newUser()]
  const id = await newPicture(owner.token)
  const missing = '/pictures/00000000-0000-4000-8000-000000000000'

  for (const method of ['PATCH', 'DELETE']) {
    await expectError(api(method, `/pictures/${id}`, {}), 401, 'NOT_AUTHENTICATED')
    await expectError(api(method, `/pictures/${id}`, {}, other.token), 403, 'NOT_YOURS')
    await expectError(api(method, missing, {}, owner.token), 404, 'NO_SUCH_ENTITY')
  }
  await expectError(
    api('PATCH', `/pictures/${id}`, { picture_data: [['x']] }, owner.token),
    400,
    'BAD_PICTURE_DATA',
  )
  await api('PATCH', `/pictures/${id}`, { name: 'Novo' }, owner.token)
  const { picture } = (await api('GET', `/pictures/${id}`)).body
  assert.equal(picture.name, 'Novo')
  assert.deepEqual(picture.picture_data, matrix(4))
  assert.ok(picture.updated_at > picture.created_at)

  assert.deepEqual((await api('DELETE', `/pictures/${id}`, undefined, owner.token)).body, {
    failed: false,
  })
  await expectError(api('GET', `/pictures/${id}`), 404, 'NO_SUCH_ENTITY')
})

test('kolaborativno crtanje', async () => {
  const [owner, guest] = [await newUser(), await newUser()]
  const id = await newPicture(owner.token)
  const saved = async () => (await api('GET', `/pictures/${id}`)).body.picture.picture_data

  const anonymous = openSocket('')
  assert.equal((await once(anonymous, 'connect_error')).message, 'NOT_AUTHENTICATED')

  const [a, b] = [openSocket(owner.token), openSocket(guest.token)]
  assert.equal((await send(a, 'draw', [{ x: 0, y: 0, color: '#000' }])).failed, true)
  assert.deepEqual((await send(a, 'join', id)).users, [])
  const joined = once(a, 'user:joined')
  assert.equal((await send(b, 'join', id)).users[0].username, owner.username)
  assert.equal((await joined).username, guest.username)

  const cursor = once(a, 'cursor')
  b.emit('cursor', { x: 0.5, y: 0.25 })
  assert.deepEqual(await cursor, { id: b.id, position: { x: 0.5, y: 0.25 } })

  const change = [{ x: 1, y: 2, color: '#ff0000' }]
  const received = Promise.all([once(a, 'draw'), once(b, 'draw')])
  await send(b, 'draw', change)
  assert.deepEqual(await received, [change, change])
  assert.equal((await send(b, 'draw', [{ x: 1, y: 2, color: 'red' }])).code, 'INVALID_DATA')

  // gost crta, ali ne može da sačuva
  assert.equal((await send(b, 'save')).code, 'NOT_YOURS')
  assert.deepEqual(await saved(), matrix(4))
  const updated = once(b, 'picture:updated')
  assert.equal((await send(a, 'save')).failed, false)
  assert.equal((await updated).picture_data[1][2], '#ff0000')
  assert.equal((await saved())[1][2], '#ff0000')

  // nesačuvane izmene nestaju kad svi izađu
  await send(b, 'draw', [{ x: 0, y: 0, color: '#00ff00' }])
  const left = once(a, 'user:left')
  b.disconnect()
  await left
  assert.equal((await send(a, 'join', id)).picture_data[0][0], '#ffffff')

  const deleted = once(a, 'picture:deleted')
  await api('DELETE', `/pictures/${id}`, undefined, owner.token)
  await deleted
  assert.equal((await send(a, 'join', id)).code, 'NO_SUCH_ENTITY')
})
