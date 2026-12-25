<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import { listPictures } from '@/services/pictures'
import { useNotify } from '@/composables/useNotify'
import PictureThumbnail from '@/components/PictureThumbnail.vue'
import type { PictureDto } from '@/types/api'

const route = useRoute()
const router = useRouter()
const notify = useNotify()

const pictures = ref<PictureDto[]>([])
const total = ref(0)
const isLoading = ref(false)

const limit = ref(12)
const currentPage = ref(1)
const authorFilter = ref('')
const appliedAuthor = ref('')

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit.value)))

function syncFromQuery() {
  const qPage = Number(route.query.page)
  currentPage.value = Number.isInteger(qPage) && qPage >= 1 ? qPage : 1

  const qAuthor = typeof route.query.author === 'string' ? route.query.author : ''
  authorFilter.value = qAuthor
  appliedAuthor.value = qAuthor
}

async function fetchGallery() {
  isLoading.value = true
  try {
    const res = await listPictures({
      page: currentPage.value,
      limit: limit.value,
      author: appliedAuthor.value || undefined,
    })
    pictures.value = res.pictures
    total.value = res.total
  } catch (err) {
    notify.error(err, 'Greška prilikom učitavanja galerije.')
  } finally {
    isLoading.value = false
  }
}

function updateUrlQuery(page: number, author: string) {
  const query: Record<string, string> = {}
  if (page > 1) query.page = String(page)
  if (author.trim()) query.author = author.trim()
  void router.push({ path: '/gallery', query })
}

function handleFilterSubmit() {
  updateUrlQuery(1, authorFilter.value)
}

function handleResetFilter() {
  authorFilter.value = ''
  updateUrlQuery(1, '')
}

function goToPage(page: number) {
  if (page < 1 || page > totalPages.value || page === currentPage.value) return
  updateUrlQuery(page, appliedAuthor.value)
}

watch(
  () => route.query,
  async () => {
    syncFromQuery()
    await fetchGallery()
  },
)

onMounted(async () => {
  syncFromQuery()
  await fetchGallery()
})
</script>

<template>
  <div class="gallery-page">
    <div class="gallery-header">
      <div>
        <h2>Galerija crteža</h2>
        <p class="subtitle">Ukupno pronađeno radova: {{ total }}</p>
      </div>

      <form class="filter-form" @submit.prevent="handleFilterSubmit">
        <input
          v-model="authorFilter"
          type="text"
          placeholder="ID autora..."
          class="filter-input"
        />
        <button type="submit" class="btn btn-primary">Filtriraj</button>
        <button
          v-if="appliedAuthor"
          type="button"
          class="btn btn-secondary"
          @click="handleResetFilter"
        >
          Resetuj
        </button>
      </form>
    </div>

    <div v-if="isLoading" class="state-box">Učitavanje crteža...</div>

    <div v-else-if="pictures.length === 0" class="state-box">
      <p>Nema crteža za izabrane kriterijume.</p>
      <RouterLink to="/drawing" class="btn btn-primary">Napravi novi crtež</RouterLink>
    </div>

    <div v-else class="gallery-grid">
      <RouterLink
        v-for="pic in pictures"
        :key="pic.picture_id"
        :to="`/image/${pic.picture_id}`"
        class="picture-card"
      >
        <PictureThumbnail :picture-data="pic.picture_data" :size="160" />
        <div class="card-info">
          <h3 class="card-title">{{ pic.name }}</h3>
          <span class="card-author">Autor: @{{ pic.author.username }}</span>
        </div>
      </RouterLink>
    </div>

    <div v-if="total > 0 && !isLoading" class="pagination">
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="currentPage <= 1"
        @click="goToPage(currentPage - 1)"
      >
        Prethodna
      </button>

      <span class="page-info">
        Strana {{ currentPage }} od {{ totalPages }}
      </span>

      <button
        type="button"
        class="btn btn-secondary"
        :disabled="currentPage >= totalPages"
        @click="goToPage(currentPage + 1)"
      >
        Sledeća
      </button>
    </div>
  </div>
</template>

<style scoped>
.gallery-page {
  max-width: 1120px;
  margin: 0 auto;
}

.gallery-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.gallery-header h2 {
  margin: 0 0 0.25rem;
  color: #2c3e50;
}

.subtitle {
  margin: 0;
  color: #6c757d;
  font-size: 0.92rem;
}

.filter-form {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.filter-input {
  padding: 0.55rem 0.8rem;
  border: 1px solid #ced4da;
  border-radius: 8px;
  font-size: 0.92rem;
}

.filter-input:focus {
  outline: none;
  border-color: #42b883;
}

.btn {
  padding: 0.55rem 1rem;
  border-radius: 8px;
  border: none;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background-color: #42b883;
  color: #ffffff;
}

.btn-primary:hover:not(:disabled) {
  background-color: #369f6f;
}

.btn-secondary {
  background-color: #e9ecef;
  color: #343a40;
}

.btn-secondary:hover:not(:disabled) {
  background-color: #dee2e6;
}

.state-box {
  text-align: center;
  padding: 3rem 1rem;
  background: #ffffff;
  border-radius: 12px;
  border: 1px solid #e9ecef;
  color: #495057;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 1.25rem;
}

.picture-card {
  background: #ffffff;
  border: 1px solid #e9ecef;
  border-radius: 12px;
  padding: 1rem;
  text-decoration: none;
  color: inherit;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.04);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.picture-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.08);
}

.card-info {
  width: 100%;
  text-align: left;
}

.card-title {
  margin: 0 0 0.25rem;
  font-size: 1rem;
  color: #2c3e50;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-author {
  font-size: 0.85rem;
  color: #6c757d;
}

.pagination {
  margin-top: 2rem;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 1rem;
}

.page-info {
  font-size: 0.92rem;
  font-weight: 600;
  color: #343a40;
}
</style>
