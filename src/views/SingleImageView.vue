<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import { getPictureById, deletePicture } from '@/services/pictures'
import { useAuthStore } from '@/stores/auth'
import { useNotify } from '@/composables/useNotify'
import PictureThumbnail from '@/components/PictureThumbnail.vue'
import CollabCanvas from '@/components/CollabCanvas.vue'
import type { PictureUpdate } from '@/composables/useCollaboration'
import type { PictureDto } from '@/types/api'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const notify = useNotify()

const picture = ref<PictureDto | null>(null)
const isLoading = ref(false)
const isDeleting = ref(false)
const notFound = ref(false)

const isOwner = computed(() => {
  if (!picture.value || !authStore.userId) return false
  return picture.value.author.user_id === authStore.userId
})

async function loadPicture() {
  const id = String(route.params.id || '')
  if (!id) {
    notFound.value = true
    return
  }

  isLoading.value = true
  notFound.value = false
  try {
    const res = await getPictureById(id)
    picture.value = res.picture
  } catch (err) {
    notFound.value = true
    notify.error(err, 'Nije moguće učitati crtež.')
  } finally {
    isLoading.value = false
  }
}

async function handleDelete() {
  if (!picture.value || isDeleting.value) return

  const confirmed = window.confirm(
    `Da li ste sigurni da želite da obrišete crtež "${picture.value.name}"?`,
  )
  if (!confirmed) return

  isDeleting.value = true
  try {
    await deletePicture(picture.value.picture_id)
    notify.success('Crtež je uspešno obrisan.')
    await router.push('/gallery')
  } catch (err) {
    notify.error(err, 'Brisanje crteža nije uspelo.')
  } finally {
    isDeleting.value = false
  }
}

// Autor je sačuvao novu verziju dok gledamo crtež
function handleRemoteUpdate(update: PictureUpdate) {
  if (picture.value) Object.assign(picture.value, update)
}

function handleRemoteDelete() {
  if (isDeleting.value) return
  notify.error(new Error('Autor je obrisao ovaj crtež.'))
  void router.push('/gallery')
}

function handleEdit() {
  if (!picture.value) return
  void router.push({ path: '/drawing', query: { edit: picture.value.picture_id } })
}

watch(() => route.params.id, loadPicture)
onMounted(loadPicture)
</script>

<template>
  <div class="single-image-page">
    <div class="top-bar">
      <RouterLink to="/gallery" class="back-link">← Nazad na galeriju</RouterLink>
    </div>

    <div v-if="isLoading" class="state-box">Učitavanje crteža...</div>

    <div v-else-if="notFound || !picture" class="state-box">
      <h2>Crtež nije pronađen</h2>
      <p>Traženi crtež ne postoji ili je uklonjen.</p>
      <RouterLink to="/gallery" class="btn btn-primary">Povratak u galeriju</RouterLink>
    </div>

    <div v-else class="detail-card">
      <div class="preview-panel">
        <CollabCanvas
          v-if="authStore.isAuthenticated"
          :key="picture.picture_id"
          :picture-id="picture.picture_id"
          :initial-data="picture.picture_data"
          :is-owner="isOwner"
          @updated="handleRemoteUpdate"
          @deleted="handleRemoteDelete"
        />
        <template v-else>
          <PictureThumbnail :picture-data="picture.picture_data" :size="320" />
          <p class="guest-note">
            <RouterLink :to="{ name: 'login', query: { redirect: route.fullPath } }"
              >Prijavite se</RouterLink
            >
            da biste crtali zajedno sa drugima.
          </p>
        </template>
      </div>

      <div class="info-panel">
        <h2>{{ picture.name }}</h2>
        <p class="meta-line"><strong>Autor:</strong>{{ ' ' }}
          <RouterLink
            :to="{ name: 'gallery', query: { author: picture.author.user_id } }"
            title="Svi crteži ovog autora"
            class="author-link"
            >@{{ picture.author.username }}</RouterLink
          >
        </p>
        <p class="meta-line">
          <strong>Kreirano:</strong> {{ new Date(picture.created_at).toLocaleString('sr-RS') }}
        </p>
        <p class="meta-line">
          <strong>Ažurirano:</strong> {{ new Date(picture.updated_at).toLocaleString('sr-RS') }}
        </p>

        <div v-if="isOwner" class="owner-actions">
          <button type="button" class="btn btn-primary" @click="handleEdit">
            Izmeni u editoru
          </button>
          <button
            type="button"
            class="btn btn-danger"
            :disabled="isDeleting"
            @click="handleDelete"
          >
            {{ isDeleting ? 'Brisanje...' : 'Obriši crtež' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.single-image-page {
  max-width: 960px;
  margin: 0 auto;
}

.top-bar {
  margin-bottom: 1.25rem;
}

.back-link {
  color: #42b883;
  font-weight: 600;
  text-decoration: none;
}

.back-link:hover {
  text-decoration: underline;
}

.state-box {
  background: #ffffff;
  border: 1px solid #e9ecef;
  border-radius: 12px;
  padding: 2.5rem 1.5rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.detail-card {
  display: flex;
  flex-wrap: wrap;
  gap: 2rem;
  background: #ffffff;
  border: 1px solid #e9ecef;
  border-radius: 14px;
  padding: 2rem;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.05);
}

.author-link,
.guest-note a {
  color: #42b883;
  font-weight: 600;
}

.guest-note {
  margin: 0.75rem 0 0;
  color: #495057;
  font-size: 0.92rem;
}

.preview-panel {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}

.info-panel {
  flex: 1;
  min-width: 240px;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.info-panel h2 {
  margin: 0 0 0.5rem;
  color: #2c3e50;
}

.meta-line {
  margin: 0;
  color: #495057;
  font-size: 0.95rem;
}

.owner-actions {
  margin-top: 1.25rem;
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.btn {
  padding: 0.65rem 1.2rem;
  border-radius: 8px;
  border: none;
  font-size: 0.92rem;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  transition: all 0.2s ease;
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-primary {
  background-color: #42b883;
  color: #ffffff;
}

.btn-primary:hover:not(:disabled) {
  background-color: #369f6f;
}

.btn-danger {
  background-color: #e03131;
  color: #ffffff;
}

.btn-danger:hover:not(:disabled) {
  background-color: #c92a2a;
}
</style>
