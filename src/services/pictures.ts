import { apiRequest } from '@/services/api'
import type {
  DeletePictureRes,
  GetPictureRes,
  NewPictureReq,
  NewPictureRes,
  PictureListingPage,
  UpdatePictureRes,
} from '@/types/api'

export interface ListPicturesParams {
  page?: number
  limit?: number
  author?: string
}

export async function listPictures(params: ListPicturesParams = {}): Promise<PictureListingPage> {
  return await apiRequest<PictureListingPage>('/pictures', {
    method: 'GET',
    query: {
      page: params.page,
      limit: params.limit,
      author: params.author?.trim() || undefined,
    },
  })
}

export async function getPictureById(id: string): Promise<GetPictureRes> {
  return await apiRequest<GetPictureRes>(`/pictures/${encodeURIComponent(id)}`, {
    method: 'GET',
  })
}

export async function createPicture(payload: NewPictureReq): Promise<NewPictureRes> {
  return await apiRequest<NewPictureRes>('/pictures', {
    method: 'POST',
    body: payload,
  })
}

export async function updatePicture(id: string, payload: NewPictureReq): Promise<UpdatePictureRes> {
  return await apiRequest<UpdatePictureRes>(`/pictures/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  })
}

export async function deletePicture(id: string): Promise<DeletePictureRes> {
  return await apiRequest<DeletePictureRes>(`/pictures/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
