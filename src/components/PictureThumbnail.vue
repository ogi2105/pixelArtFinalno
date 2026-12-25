<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'

const props = withDefaults(
  defineProps<{
    pictureData: string[][]
    size?: number
  }>(),
  {
    size: 160,
  },
)

const canvasRef = ref<HTMLCanvasElement | null>(null)

function renderThumbnail() {
  const canvas = canvasRef.value
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const cols = props.pictureData?.length ?? 0
  const rows = cols > 0 ? (props.pictureData[0]?.length ?? 0) : 0

  if (cols === 0 || rows === 0) {
    canvas.width = props.size
    canvas.height = props.size
    ctx.fillStyle = '#f8f9fa'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return
  }

  canvas.width = cols
  canvas.height = rows

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, cols, rows)

  for (let x = 0; x < cols; x++) {
    const column = props.pictureData[x]
    if (!column) continue
    for (let y = 0; y < rows; y++) {
      const color = column[y]
      if (color) {
        ctx.fillStyle = color
        ctx.fillRect(x, y, 1, 1)
      }
    }
  }
}

onMounted(renderThumbnail)
watch(() => props.pictureData, renderThumbnail, { deep: true })
</script>

<template>
  <canvas
    ref="canvasRef"
    class="thumb-canvas"
    :style="{ width: `${size}px`, height: `${size}px` }"
  />
</template>

<style scoped>
.thumb-canvas {
  display: block;
  border-radius: 8px;
  border: 1px solid #e9ecef;
  background-color: #ffffff;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
</style>
