import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import { verifyToken } from './auth'
import { ApiError } from './errors'
import { getOwnPicture, getPicture, updatePicture, type Picture } from './pictures'
import type { User } from './users'
import { cursorSchema, drawSchema, parse } from './validation'

/**
 * Kolaborativno crtanje.
 *
 * Za svaki crtež koji neko trenutno gleda postoji "soba" sa radnom verzijom u memoriji.
 * Svi prijavljeni korisnici menjaju radnu verziju, a u bazu je upisuje samo autor ("save").
 * Kada poslednji korisnik izađe, soba se briše i nesačuvane izmene nestaju.
 *
 * Klijent šalje: join, draw, cursor, save
 * Server šalje:  user:joined, user:left, cursor, draw, picture:updated, picture:deleted
 */
interface Room {
  data: string[][]
  dirty: boolean
  users: Map<string, User> // ključ je socket.id, jer isti korisnik može imati više tabova
}

type Ack = (response: object) => void

export function createCollaboration(httpServer: HttpServer) {
  const io = new Server(httpServer, { cors: { origin: '*' } })
  const rooms = new Map<string, Room>()

  // Isti JWT token kao za REST API, samo što se šalje pri otvaranju konekcije.
  io.use((socket, next) => {
    const session = verifyToken(String(socket.handshake.auth.token ?? ''))
    if (!session) return next(new Error('NOT_AUTHENTICATED'))
    socket.data.user = session.user
    socket.data.expiresAt = session.expiresAt
    next()
  })

  io.on('connection', (socket) => {
    const user: User = socket.data.user
    let pictureId: string | null = null

    // Crtanje je dozvoljeno samo dok je korisnik ulogovan, tj. dok token važi.
    const expiry = setTimeout(() => socket.disconnect(true), socket.data.expiresAt - Date.now())

    function currentRoom(): Room {
      const room = pictureId ? rooms.get(pictureId) : undefined
      if (!room) throw new ApiError('NO_SUCH_ENTITY')
      return room
    }

    function leave() {
      if (!pictureId) return
      const room = rooms.get(pictureId)
      void socket.leave(pictureId)
      if (room?.users.delete(socket.id)) {
        socket.to(pictureId).emit('user:left', socket.id)
        if (room.users.size === 0) rooms.delete(pictureId)
      }
      pictureId = null
    }

    handle(socket, 'join', (id) => {
      const picture = getPicture(String(id))
      leave()

      let room = rooms.get(picture.picture_id)
      if (!room) {
        room = { data: picture.picture_data, dirty: false, users: new Map() }
        rooms.set(picture.picture_id, room)
      }

      const others = [...room.users].map(([socketId, u]) => ({
        id: socketId,
        username: u.username,
      }))
      room.users.set(socket.id, user)
      pictureId = picture.picture_id
      void socket.join(pictureId)
      socket.to(pictureId).emit('user:joined', { id: socket.id, username: user.username })

      return { picture_data: room.data, dirty: room.dirty, users: others }
    })

    handle(socket, 'draw', (payload) => {
      const room = currentRoom()
      const size = room.data.length
      const changes = parse(drawSchema, payload).filter(({ x, y }) => x < size && y < size)
      if (changes.length === 0) return {}

      for (const { x, y, color } of changes) room.data[x]![y] = color
      room.dirty = true

      // Šalje se svima, i pošiljaocu: tako svi primenjuju izmene istim redosledom,
      // pa svi završe sa istom slikom čak i kad dvoje istovremeno oboje isti piksel.
      io.to(pictureId!).emit('draw', changes)
      return {}
    })

    handle(socket, 'cursor', (payload) => {
      const position = parse(cursorSchema, payload)
      currentRoom()
      socket.to(pictureId!).volatile.emit('cursor', { id: socket.id, position })
      return {}
    })

    handle(socket, 'save', () => {
      const room = currentRoom()
      const picture = getOwnPicture(pictureId!, user.user_id)
      pictureUpdated(updatePicture(picture, { picture_data: room.data }), true)
      return {}
    })

    socket.on('disconnect', () => {
      clearTimeout(expiry)
      leave()
    })
  })

  /** Javlja svima u sobi da je u bazi nova verzija (iz REST PATCH-a ili iz "save"). */
  function pictureUpdated(picture: Picture, dataChanged: boolean) {
    const room = rooms.get(picture.picture_id)
    if (!room) return
    if (dataChanged) {
      room.data = picture.picture_data
      room.dirty = false
    }
    io.to(picture.picture_id).emit('picture:updated', {
      name: picture.name,
      updated_at: picture.updated_at,
      ...(dataChanged && { picture_data: picture.picture_data }),
    })
  }

  function pictureDeleted(pictureId: string) {
    io.to(pictureId).emit('picture:deleted')
    io.in(pictureId).socketsLeave(pictureId)
    rooms.delete(pictureId)
  }

  return { io, pictureUpdated, pictureDeleted }
}

export type Collaboration = ReturnType<typeof createCollaboration>

/** Registruje događaj i rezultat ili grešku vraća klijentu u istom obliku kao REST API. */
function handle(socket: Socket, event: string, handler: (payload: unknown) => object) {
  socket.on(event, (...args: unknown[]) => {
    const last = args.at(-1)
    const ack: Ack = typeof last === 'function' ? (args.pop() as Ack) : () => {}
    try {
      ack({ failed: false, ...handler(args[0]) })
    } catch (err) {
      if (!(err instanceof ApiError)) console.error(err)
      ack((err instanceof ApiError ? err : new ApiError('INTERNAL_ERROR')).toBody())
    }
  })
}
