<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createPicture, getPictureById, updatePicture } from '@/services/pictures'
import { useNotify } from '@/composables/useNotify'

const cols = 24
const rows = 24

type Tool = 'pencil' | 'bucket' | 'eraser'

const route = useRoute()
const router = useRouter()
const notify = useNotify()

const activeTool = ref<Tool>('pencil')
const selectedColor = ref('#000000')
const showGrid = ref(true)

function createEmptyGrid(): string[][] {
  return Array.from({ length: cols }, () => Array<string>(rows).fill('#ffffff'))
}

const grid = ref<string[][]>(createEmptyGrid())
const pictureName = ref('')
const isSaving = ref(false)
const isLoadingPicture = ref(false)

const isDrawing = ref(false)
const isSidebarOpen = ref(true)

const showContextMenu = ref(false)
const menuPosition = ref({ x: 0, y: 0 })

const editPictureId = computed(() => {
  const qEdit = route.query.edit
  return typeof qEdit === 'string' && qEdit.trim().length > 0 ? qEdit.trim() : null
})

const isEditMode = computed(() => Boolean(editPictureId.value))

const toggleSidebar = () => {
  isSidebarOpen.value = !isSidebarOpen.value
}

const handleContextMenu = (e: MouseEvent) => {
  e.preventDefault()
  menuPosition.value = { x: e.clientX, y: e.clientY }
  showContextMenu.value = true
}

const closeContextMenu = () => {
  showContextMenu.value = false
}

const selectTool = (tool: Tool, closeMenu = false) => {
  activeTool.value = tool
  if (closeMenu) {
    showContextMenu.value = false
  }
}

const toggleGrid = (closeMenu = false) => {
  showGrid.value = !showGrid.value
  if (closeMenu) {
    showContextMenu.value = false
  }
}

// x = kolona (0..cols-1), y = red (0..rows-1) -> grid[x][y]
const handleMouseDown = (x: number, y: number) => {
  isDrawing.value = true
  if (activeTool.value === 'bucket') {
    fillCanvas(x, y)
  } else {
    applyTool(x, y)
  }
}

const handleMouseOver = (x: number, y: number) => {
  if (isDrawing.value && activeTool.value !== 'bucket') {
    applyTool(x, y)
  }
}

const stopDrawing = () => {
  isDrawing.value = false
}

const applyTool = (x: number, y: number) => {
  const column = grid.value[x]
  if (!column || y < 0 || y >= rows) return

  if (activeTool.value === 'pencil') {
    column[y] = selectedColor.value
  } else if (activeTool.value === 'eraser') {
    column[y] = '#ffffff'
  }
}

const fillCanvas = (startX: number, startY: number) => {
  const startColumn = grid.value[startX]
  if (!startColumn) return

  const targetColor = startColumn[startY]
  const fillColor = selectedColor.value

  if (!targetColor || targetColor === fillColor) return

  const queue: [number, number][] = [[startX, startY]]
  const visited = new Set<string>()

  while (queue.length > 0) {
    const current = queue.shift()
    if (!current) continue

    const [x, y] = current
    const key = `${x},${y}`

    if (x < 0 || x >= cols || y < 0 || y >= rows || visited.has(key)) {
      continue
    }

    const column = grid.value[x]
    if (!column || column[y] !== targetColor) {
      continue
    }

    visited.add(key)
    column[y] = fillColor

    queue.push([x + 1, y])
    queue.push([x - 1, y])
    queue.push([x, y + 1])
    queue.push([x, y - 1])
  }
}

const clearCanvas = (closeMenu = false) => {
  grid.value = createEmptyGrid()
  if (closeMenu) {
    showContextMenu.value = false
  }
}


 function normalizeIncomingData(data: string[][]): string[][] {
  const normalized = createEmptyGrid()
  for (let x = 0; x < cols; x++) {
    const srcCol = data[x]
    const dstCol = normalized[x]
    if (!srcCol || !dstCol) continue
    for (let y = 0; y < rows; y++) {
      const cell = srcCol[y]
      if (typeof cell === 'string') {
        dstCol[y] = cell
      }
    }
  }
  return normalized
 }

async function loadPictureForEdit() {
  if (!editPictureId.value) {
    pictureName.value = ''
    grid.value = createEmptyGrid()
    return
  }

  isLoadingPicture.value = true
  try {
    const res = await getPictureById(editPictureId.value)
    pictureName.value = res.picture.name
    grid.value = normalizeIncomingData(res.picture.picture_data)
  } catch (err) {
    notify.error(err, 'Nije moguće učitati crtež za izmenu.')
    await router.push('/gallery')
  } finally {
    isLoadingPicture.value = false
  }
}

function clonePictureData(): string[][] {
  return grid.value.map((col) => [...col])
}

async function handleSavePicture() {
  if (isSaving.value) return

  const trimmedName = pictureName.value.trim()
  if (!trimmedName || trimmedName.length > 40) {
    notify.error(new Error('Naziv crteža mora imati između 1 i 40 karaktera.'))
    return
  }

  isSaving.value = true
  try {
    const payload = {
      name: trimmedName,
      picture_data: clonePictureData(),
    }

    if (editPictureId.value) {
      await updatePicture(editPictureId.value, payload)
      notify.success('Crtež je uspešno ažuriran.')
      await router.push(`/image/${editPictureId.value}`)
    } else {
      const res = await createPicture(payload)
      notify.success('Crtež je uspešno sačuvan.')
      await router.push(`/image/${res.picture_id}`)
    }
  } catch (err) {
    notify.error(err, 'Čuvanje crteža nije uspelo.')
  } finally {
    isSaving.value = false
  }
}

watch(editPictureId, () => {
  void loadPictureForEdit()
})

onMounted(() => {
  window.addEventListener('click', closeContextMenu)
  void loadPictureForEdit()
})

onUnmounted(() => {
  window.removeEventListener('click', closeContextMenu)
})
</script>

<template>
  <div
    class="drawing-page"
    @mouseup="stopDrawing"
    @mouseleave="stopDrawing"
    @contextmenu="handleContextMenu"
  >
    <!-- Gornja traka za naziv i čuvanje -->
    <div class="save-bar" @click.stop>
      <input
        v-model="pictureName"
        type="text"
        maxlength="40"
        placeholder="Naziv crteža (1–40 znaka)..."
        class="name-input"
        :disabled="isSaving || isLoadingPicture"
      />
      <button
        type="button"
        class="save-btn"
        :disabled="isSaving || isLoadingPicture"
        @click="handleSavePicture"
      >
        {{ isSaving ? 'Čuvanje...' : isEditMode ? 'Sačuvaj izmene' : 'Sačuvaj crtež' }}
      </button>
    </div>

    <!-- Fiksirani meni sa leve strane -->
    <div class="fixed-sidebar">
      <button
        class="toggle-btn"
        @click="toggleSidebar"
        :title="isSidebarOpen ? 'Zatvori meni' : 'Otvori alate'"
      >
        {{ isSidebarOpen ? '◀' : '▶' }}
      </button>

      <div class="sidebar-content" v-show="isSidebarOpen">
        <div class="menu-header">Alati</div>

        <div class="color-picker-wrapper" title="Izaberi boju">
          <input type="color" v-model="selectedColor" class="color-input" />
          <div class="color-preview" :style="{ backgroundColor: selectedColor }"></div>
        </div>

        <hr class="divider" />

        <button
          class="tool-btn"
          :class="{ active: activeTool === 'pencil' }"
          @click="selectTool('pencil')"
          title="Olovka"
        >
          ✏️
        </button>

        <button
          class="tool-btn"
          :class="{ active: activeTool === 'bucket' }"
          @click="selectTool('bucket')"
          title="Kantica"
        >
          🪣
        </button>

        <button
          class="tool-btn"
          :class="{ active: activeTool === 'eraser' }"
          @click="selectTool('eraser')"
          title="Gumica"
        >
          👝
        </button>

        <hr class="divider" />

        <button
          class="tool-btn"
          :class="{ active: !showGrid }"
          @click="toggleGrid(false)"
          :title="showGrid ? 'Isključi grid' : 'Uključi grid'"
        >
          🔲
        </button>

        <button class="tool-btn clear-btn" @click="clearCanvas(false)" title="Obriši sve">
          ❌
        </button>
      </div>
    </div>

    <!-- Kontekstni meni -->
    <div
      v-if="showContextMenu"
      class="context-menu"
      :style="{ top: `${menuPosition.y}px`, left: `${menuPosition.x}px` }"
      @click.stop
    >
      <div class="ctx-menu-header">Alati</div>

      <div class="ctx-color-wrapper" title="Izaberi boju">
        <input type="color" v-model="selectedColor" class="ctx-color-input" />
        <div class="ctx-color-preview" :style="{ backgroundColor: selectedColor }"></div>
      </div>

      <hr class="ctx-divider" />

      <button
        class="ctx-tool-btn"
        :class="{ active: activeTool === 'pencil' }"
        @click="selectTool('pencil', true)"
        title="Olovka"
      >
        ✏️
      </button>

      <button
        class="ctx-tool-btn"
        :class="{ active: activeTool === 'bucket' }"
        @click="selectTool('bucket', true)"
        title="Kantica"
      >
        🪣
      </button>

      <button
        class="ctx-tool-btn"
        :class="{ active: activeTool === 'eraser' }"
        @click="selectTool('eraser', true)"
        title="Gumica"
      >
        👝
      </button>

      <hr class="ctx-divider" />

      <button
        class="ctx-tool-btn"
        :class="{ active: !showGrid }"
        @click="toggleGrid(true)"
        :title="showGrid ? 'Isključi grid' : 'Uključi grid'"
      >
        🔲
      </button>

      <button class="ctx-tool-btn ctx-clear-btn" @click="clearCanvas(true)" title="Obriši sve">
        ❌
      </button>
    </div>

    <!-- Platno (spolja po y = red, unutra po x = kolona -> matrica[x][y]) -->
    <div class="canvas-wrapper">
      <div v-if="isLoadingPicture" class="loading-overlay">Učitavanje crteža...</div>
      <div
        v-else
        class="grid"
        :class="{ 'no-grid': !showGrid }"
        :style="{ gridTemplateColumns: `repeat(${cols}, 1fr)` }"
      >
        <template v-for="y in rows" :key="y">
          <div
            v-for="x in cols"
            :key="`${x - 1}-${y - 1}`"
            class="pixel"
            :style="{ backgroundColor: grid[x - 1]?.[y - 1] ?? '#ffffff' }"
            @mousedown.prevent="handleMouseDown(x - 1, y - 1)"
            @mouseover="handleMouseOver(x - 1, y - 1)"
          ></div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.drawing-page {
  width: 100%;
  height: calc(100vh - 70px);
  position: relative;
  user-select: none;
  background-color: #f1f3f5;
  overflow: hidden;
  touch-action: none;
}

.save-bar {
  position: fixed;
  top: 78px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 998;
  display: flex;
  gap: 8px;
  background: #ffffff;
  padding: 8px 12px;
  border-radius: 10px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.08);
  border: 1px solid #dee2e6;
}

.name-input {
  padding: 6px 10px;
  border: 1px solid #ced4da;
  border-radius: 6px;
  font-size: 0.9rem;
  min-width: 220px;
}

.name-input:focus {
  outline: none;
  border-color: #42b883;
}

.save-btn {
  padding: 6px 14px;
  border: none;
  border-radius: 6px;
  background-color: #42b883;
  color: #ffffff;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;
  transition: background-color 0.2s;
}

.save-btn:hover:not(:disabled) {
  background-color: #369f6f;
}

.save-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.loading-overlay {
  font-weight: 600;
  color: #495057;
}

.fixed-sidebar {
  position: fixed;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  background: #ffffff;
  border-radius: 0 16px 16px 0;
  box-shadow: 4px 0 20px rgba(0, 0, 0, 0.12);
  display: flex;
  align-items: center;
  z-index: 999;
  border: 1px solid #dee2e6;
  border-left: none;
}

.sidebar-content {
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.toggle-btn {
  position: absolute;
  right: -24px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 48px;
  background: #ffffff;
  border: 1px solid #dee2e6;
  border-left: none;
  border-radius: 0 8px 8px 0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  color: #495057;
  box-shadow: 2px 0 5px rgba(0, 0, 0, 0.05);
}

.toggle-btn:hover {
  background: #f8f9fa;
  color: #42b883;
}

.context-menu {
  position: fixed;
  z-index: 9999;
  background: #ffffff;
  padding: 10px;
  border-radius: 12px;
  box-shadow: 0 8px 25px rgba(0, 0, 0, 0.18);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  border: 1px solid #dee2e6;
}

.ctx-menu-header {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: #adb5bd;
  margin-bottom: -2px;
}

.ctx-divider {
  width: 80%;
  border: none;
  border-top: 1px solid #e9ecef;
  margin: 2px 0;
}

.ctx-color-wrapper {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  overflow: hidden;
  cursor: pointer;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.15);
  flex-shrink: 0;
  border: 2px solid #dee2e6;
  transition: transform 0.15s ease;
}

.ctx-color-wrapper:hover {
  transform: scale(1.08);
}

.ctx-color-input {
  position: absolute;
  top: -10px;
  left: -10px;
  width: 60px;
  height: 60px;
  opacity: 0;
  cursor: pointer;
}

.ctx-color-preview {
  width: 100%;
  height: 100%;
  border-radius: 50%;
}

.ctx-tool-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: none;
  background-color: #f8f9fa;
  font-size: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.2s ease;
}

.ctx-tool-btn:hover {
  background-color: #e9ecef;
  transform: scale(1.08);
}

.ctx-tool-btn.active {
  background-color: #42b883;
  box-shadow: 0 3px 8px rgba(66, 184, 131, 0.4);
}

.ctx-clear-btn:hover {
  background-color: #ffe3e3;
}

.color-picker-wrapper {
  position: relative;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  overflow: hidden;
  cursor: pointer;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.15);
  flex-shrink: 0;
  transition: transform 0.15s ease;
  border: 2px solid #dee2e6;
}

.color-picker-wrapper:hover {
  transform: scale(1.08);
}

.color-input {
  position: absolute;
  top: -10px;
  left: -10px;
  width: 60px;
  height: 60px;
  opacity: 0;
  cursor: pointer;
}

.color-preview {
  width: 100%;
  height: 100%;
  border-radius: 50%;
}

.tool-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: none;
  background-color: #f8f9fa;
  font-size: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.2s ease;
}

.tool-btn:hover {
  background-color: #e9ecef;
  transform: scale(1.08);
}

.tool-btn.active {
  background-color: #42b883;
  box-shadow: 0 3px 8px rgba(66, 184, 131, 0.4);
}

.clear-btn:hover {
  background-color: #ffe3e3;
}

.canvas-wrapper {
  position: absolute;
  top: 54%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: white;
  padding: 10px;
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
  border: 1px solid #dee2e6;
  display: flex;
  justify-content: center;
  align-items: center;
  width: min(74vh, 74vw);
  height: min(74vh, 74vw);
}

.grid {
  display: grid;
  gap: 1px;
  background-color: #dee2e6;
  width: 100%;
  height: 100%;
}

.grid.no-grid {
  gap: 0;
  background-color: transparent;
}

.pixel {
  width: 100%;
  height: 100%;
  background-color: #ffffff;
  cursor: pointer;
}
</style>
