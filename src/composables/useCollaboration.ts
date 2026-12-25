import { onUnmounted, ref } from 'vue'
import { io } from 'socket.io-client'
import { ApiRequestError, SERVER_URL } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import type { APIErrorCommon } from '@/types/api'

export interface PixelChange {
  x: number
  y: number
  color: string
}

/** Pozicija kao udeo širine/visine platna (0-1), da ne zavisi od veličine ekrana. */
export interface CursorPosition {
  x: number
  y: number
}

export interface Collaborator {
  id: string
  username: string
  position: CursorPosition | null
}

export interface PictureUpdate {
  name: string
  updated_at: string
  picture_data?: string[][]
}

type JoinRes = {
  failed: false
  picture_data: string[][]
  dirty: boolean
  users: { id: string; username: string }[]
}

const CURSOR_INTERVAL_MS = 40
const ACK_TIMEOUT_MS = 5000

/** Povezuje se na sobu jednog crteža i drži lokalnu kopiju usklađenu sa serverom. */
export function useCollaboration(
  pictureId: string,
  initialData: string[][],
  handlers: {
    onUpdated: (update: PictureUpdate) => void
    onDeleted: () => void
    onError: (err: unknown) => void
  },
) {
  const authStore = useAuthStore()

  const grid = ref(copy(initialData))
  const collaborators = ref<Collaborator[]>([])
  const isConnected = ref(false)
  const hasUnsavedChanges = ref(false)

  const socket = io(SERVER_URL, { auth: { token: authStore.token } })

  function copy(data: string[][]) {
    return data.map((column) => [...column])
  }

  function applyChanges(changes: PixelChange[]) {
    for (const { x, y, color } of changes) {
      const column = grid.value[x]
      if (column && y < column.length) column[y] = color
    }
    hasUnsavedChanges.value = true
  }

  async function request<T extends object>(event: string, payload?: unknown): Promise<T> {
    const res: T | APIErrorCommon = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload)
    if ('failed' in res && res.failed === true) throw new ApiRequestError(res, 0)
    return res as T
  }

  // "connect" se dešava i posle prekida veze, pa se tada ponovo ulazi u sobu.
  socket.on('connect', async () => {
    try {
      const res = await request<JoinRes>('join', pictureId)
      grid.value = res.picture_data
      hasUnsavedChanges.value = res.dirty
      collaborators.value = res.users.map((user) => ({ ...user, position: null }))
      isConnected.value = true
    } catch (err) {
      handlers.onError(err)
    }
  })

  function sessionExpired() {
    handlers.onError(new ApiRequestError({ failed: true, code: 'NOT_AUTHENTICATED' }, 401))
    authStore.logout()
  }

  socket.on('connect_error', (err) => {
    if (err.message === 'NOT_AUTHENTICATED') sessionExpired()
  })

  socket.on('disconnect', (reason) => {
    isConnected.value = false
    collaborators.value = []
    // Server sam prekida vezu samo kada istekne token.
    if (reason === 'io server disconnect') sessionExpired()
  })

  socket.on('user:joined', (user: { id: string; username: string }) => {
    collaborators.value.push({ ...user, position: null })
  })

  socket.on('user:left', (id: string) => {
    collaborators.value = collaborators.value.filter((c) => c.id !== id)
  })

  socket.on('cursor', ({ id, position }: { id: string; position: CursorPosition | null }) => {
    const collaborator = collaborators.value.find((c) => c.id === id)
    if (collaborator) collaborator.position = position
  })

  socket.on('draw', applyChanges)

  socket.on('picture:updated', (update: PictureUpdate) => {
    if (update.picture_data) {
      grid.value = copy(update.picture_data)
      hasUnsavedChanges.value = false
    }
    handlers.onUpdated(update)
  })

  socket.on('picture:deleted', () => handlers.onDeleted())

  /** Izmena se odmah prikazuje lokalno, a zatim šalje ostalima. */
  function draw(changes: PixelChange[]) {
    if (!isConnected.value || changes.length === 0) return
    applyChanges(changes)
    socket.emit('draw', changes)
  }

  // Kursor se šalje najviše jednom u CURSOR_INTERVAL_MS, uvek sa poslednjom pozicijom.
  let pendingCursor: CursorPosition | null = null
  let cursorTimer: number | undefined

  function moveCursor(position: CursorPosition | null) {
    pendingCursor = position
    if (cursorTimer !== undefined) return
    cursorTimer = window.setTimeout(() => {
      cursorTimer = undefined
      if (isConnected.value) socket.emit('cursor', pendingCursor)
    }, CURSOR_INTERVAL_MS)
  }

  async function save() {
    await request('save')
  }

  onUnmounted(() => {
    window.clearTimeout(cursorTimer)
    socket.removeAllListeners()
    socket.disconnect()
  })

  return { grid, collaborators, isConnected, hasUnsavedChanges, draw, moveCursor, save }
}
