<script setup lang="ts">
import { computed, ref } from 'vue'
import { useNotify } from '@/composables/useNotify'
import {
  useCollaboration,
  type PictureUpdate,
  type PixelChange,
} from '@/composables/useCollaboration'

const props = defineProps<{
  pictureId: string
  initialData: string[][]
  isOwner: boolean
}>()

const emit = defineEmits<{
  updated: [update: PictureUpdate]
  deleted: []
}>()

type Tool = 'pencil' | 'bucket' | 'eraser'
type Cell = { x: number; y: number }

const BACKGROUND = '#ffffff'
const TOOLS: { id: Tool; icon: string; title: string }[] = [
  { id: 'pencil', icon: '✏️', title: 'Olovka' },
  { id: 'bucket', icon: '🪣', title: 'Kantica' },
  { id: 'eraser', icon: '👝', title: 'Gumica' },
]

const notify = useNotify()
const { grid, collaborators, isConnected, hasUnsavedChanges, draw, moveCursor, save } =
  useCollaboration(props.pictureId, props.initialData, {
    onUpdated: (update) => emit('updated', update),
    onDeleted: () => emit('deleted'),
    onError: (err) => notify.error(err, 'Povezivanje na crtež nije uspelo.'),
  })

const size = computed(() => grid.value.length)
const activeTool = ref<Tool>('pencil')
const selectedColor = ref('#000000')
const isSaving = ref(false)
const gridRef = ref<HTMLElement | null>(null)

// Poslednja obojena ćelija dok je taster pritisnut; null znači da se trenutno ne crta.
let lastCell: Cell | null = null

function pointerPosition(e: PointerEvent) {
  const rect = gridRef.value!.getBoundingClientRect()
  return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
}

const isInside = ({ x, y }: Cell) => x >= 0 && x < 1 && y >= 0 && y < 1

function toCell({ x, y }: Cell): Cell {
  return { x: Math.floor(x * size.value), y: Math.floor(y * size.value) }
}

/** Sve ćelije na liniji između dve tačke, da brz pokret miša ne ostavlja rupe. */
function lineBetween(from: Cell, to: Cell): Cell[] {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1)
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: Math.round(from.x + ((to.x - from.x) * i) / steps),
    y: Math.round(from.y + ((to.y - from.y) * i) / steps),
  }))
}

function paint(cells: Cell[]) {
  const color = activeTool.value === 'eraser' ? BACKGROUND : selectedColor.value
  const changes: PixelChange[] = cells
    .filter(({ x, y }) => {
      const current = grid.value[x]?.[y]
      return current !== undefined && current !== color
    })
    .map((cell) => ({ ...cell, color }))
  draw(changes)
}

/** Kantica: povezana oblast iste boje kao početna ćelija. */
function connectedArea(start: Cell): Cell[] {
  const target = grid.value[start.x]?.[start.y]
  const area: Cell[] = []
  const visited = new Set<string>()
  const stack = [start]

  while (stack.length > 0) {
    const { x, y } = stack.pop()!
    const key = `${x},${y}`
    if (target === undefined || visited.has(key) || grid.value[x]?.[y] !== target) continue
    visited.add(key)
    area.push({ x, y })
    stack.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 })
  }
  return area
}

function handlePointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  const position = pointerPosition(e)
  if (!isInside(position)) return
  const cell = toCell(position)

  if (activeTool.value === 'bucket') {
    paint(connectedArea(cell))
    return
  }
  gridRef.value?.setPointerCapture(e.pointerId)
  lastCell = cell
  paint([cell])
}

function handlePointerMove(e: PointerEvent) {
  const position = pointerPosition(e)
  moveCursor(isInside(position) ? position : null)
  if (!lastCell) return

  const cell = toCell(position)
  if (cell.x === lastCell.x && cell.y === lastCell.y) return
  paint(lineBetween(lastCell, cell))
  lastCell = cell
}

function stopDrawing() {
  lastCell = null
}

function clearCanvas() {
  const changes: PixelChange[] = []
  grid.value.forEach((column, x) =>
    column.forEach((color, y) => {
      if (color !== BACKGROUND) changes.push({ x, y, color: BACKGROUND })
    }),
  )
  draw(changes)
}

async function handleSave() {
  if (isSaving.value) return
  isSaving.value = true
  try {
    await save()
    notify.success('Crtež je trajno sačuvan.')
  } catch (err) {
    notify.error(err, 'Čuvanje crteža nije uspelo.')
  } finally {
    isSaving.value = false
  }
}

/** Svaki korisnik dobija stalnu boju kursora izračunatu iz svog ID-ja. */
function userColor(id: string) {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360
  return `hsl(${hash} 70% 38%)`
}
</script>

<template>
  <div class="collab">
    <div class="toolbar">
      <label class="color-picker" title="Izaberi boju" :style="{ backgroundColor: selectedColor }">
        <input v-model="selectedColor" type="color" aria-label="Boja" />
      </label>
      <button
        v-for="tool in TOOLS"
        :key="tool.id"
        type="button"
        class="tool-btn"
        :class="{ active: activeTool === tool.id }"
        :title="tool.title"
        :disabled="!isConnected"
        @click="activeTool = tool.id"
      >
        {{ tool.icon }}
      </button>
      <button
        type="button"
        class="tool-btn"
        title="Obriši sve"
        :disabled="!isConnected"
        @click="clearCanvas"
      >
        ❌
      </button>
    </div>

    <div class="canvas-area">
      <div
        ref="gridRef"
        class="grid"
        :class="{ disabled: !isConnected }"
        :style="{ gridTemplateColumns: `repeat(${size}, 1fr)` }"
        @pointerdown.prevent="handlePointerDown"
        @pointermove="handlePointerMove"
        @pointerup="stopDrawing"
        @pointercancel="stopDrawing"
        @pointerleave="moveCursor(null)"
      >
        <!-- spolja y = red, unutra x = kolona -> grid[x][y] -->
        <template v-for="y in size" :key="y">
          <div
            v-for="x in size"
            :key="x"
            class="pixel"
            :style="{ backgroundColor: grid[x - 1]?.[y - 1] }"
          ></div>
        </template>
      </div>

      <template v-for="user in collaborators" :key="user.id">
        <div
          v-if="user.position"
          class="cursor"
          :style="{
            left: `${user.position.x * 100}%`,
            top: `${user.position.y * 100}%`,
            '--user-color': userColor(user.id),
          }"
        >
          <svg width="16" height="20" viewBox="0 0 16 20" aria-hidden="true">
            <path
              d="M1 1v15l4-4 3 7 3-1-3-7h6z"
              fill="var(--user-color)"
              stroke="#ffffff"
              stroke-width="1.2"
            />
          </svg>
          <span class="cursor-name">{{ user.username }}</span>
        </div>
      </template>
    </div>

    <p class="status">
      <span class="dot" :class="{ online: isConnected }"></span>
      <template v-if="!isConnected">Povezivanje...</template>
      <template v-else-if="collaborators.length === 0">Trenutno ste sami na crtežu.</template>
      <template v-else>
        Na crtežu su i:
        <span
          v-for="user in collaborators"
          :key="user.id"
          class="user-chip"
          :style="{ backgroundColor: userColor(user.id) }"
          >{{ user.username }}</span
        >
      </template>
    </p>

    <button
      v-if="isOwner"
      type="button"
      class="save-btn"
      :disabled="!isConnected || !hasUnsavedChanges || isSaving"
      @click="handleSave"
    >
      {{ isSaving ? 'Čuvanje...' : hasUnsavedChanges ? 'Sačuvaj trajno' : 'Sve je sačuvano' }}
    </button>
    <p v-else class="hint">Svi mogu da crtaju, ali samo autor može trajno da sačuva crtež.</p>
  </div>
</template>

<style scoped>
.collab {
  width: min(480px, 78vw);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.toolbar {
  display: flex;
  gap: 8px;
}

.color-picker,
.tool-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  cursor: pointer;
}

.color-picker {
  border: 2px solid #dee2e6;
  overflow: hidden;
}

.color-picker input {
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.tool-btn {
  border: none;
  background-color: #f1f3f5;
  font-size: 16px;
  transition: background-color 0.2s ease;
}

.tool-btn:hover:not(:disabled) {
  background-color: #e9ecef;
}

.tool-btn.active {
  background-color: #42b883;
}

.tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.canvas-area {
  position: relative;
  aspect-ratio: 1;
}

.grid {
  display: grid;
  gap: 1px;
  width: 100%;
  height: 100%;
  background-color: #dee2e6;
  outline: 1px solid #dee2e6;
  cursor: crosshair;
  touch-action: none;
  user-select: none;
}

.grid.disabled {
  opacity: 0.6;
  cursor: wait;
}

/* Kursori ne smeju da blokiraju crtanje ispod sebe */
.cursor {
  position: absolute;
  z-index: 10;
  pointer-events: none;
  transition:
    left 60ms linear,
    top 60ms linear;
}

.cursor svg {
  display: block;
}

.cursor-name {
  position: absolute;
  left: 13px;
  top: 15px;
  padding: 1px 6px;
  border-radius: 6px;
  background-color: var(--user-color);
  color: #ffffff;
  font-size: 0.75rem;
  white-space: nowrap;
}

.status {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: #495057;
  font-size: 0.9rem;
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background-color: #f08c00;
}

.dot.online {
  background-color: #42b883;
}

.user-chip {
  padding: 1px 8px;
  border-radius: 10px;
  color: #ffffff;
  font-size: 0.82rem;
}

.save-btn {
  padding: 0.65rem 1.2rem;
  border: none;
  border-radius: 8px;
  background-color: #42b883;
  color: #ffffff;
  font-size: 0.92rem;
  font-weight: 600;
  cursor: pointer;
}

.save-btn:hover:not(:disabled) {
  background-color: #369f6f;
}

.save-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.hint {
  margin: 0;
  color: #6c757d;
  font-size: 0.85rem;
}
</style>
