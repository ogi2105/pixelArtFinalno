import { Router } from 'express'
import { requireAuth } from './auth'
import type { Collaboration } from './collaboration'
import {
  createPicture,
  deletePicture,
  getOwnPicture,
  getPicture,
  listPictures,
  updatePicture,
} from './pictures'
import {
  assertPictureData,
  listQuerySchema,
  parse,
  pictureSchema,
  pictureUpdateSchema,
} from './validation'

export function createPicturesRouter(collaboration: Collaboration) {
  const router = Router()

  router.post('/', requireAuth, (req, res) => {
    const { name, picture_data } = parse(pictureSchema, req.body)
    assertPictureData(picture_data)
    const pictureId = createPicture(res.locals.user.user_id, name, picture_data)
    res.status(201).json({ failed: false, picture_id: pictureId })
  })

  router.get('/', (req, res) => {
    res.json(listPictures(parse(listQuerySchema, req.query)))
  })

  router.get('/:pictureId', (req, res) => {
    res.json({ failed: false, picture: getPicture(req.params.pictureId) })
  })

  router.patch('/:pictureId', requireAuth, (req, res) => {
    const picture = getOwnPicture(String(req.params.pictureId), res.locals.user.user_id)
    const changes = parse(pictureUpdateSchema, req.body)
    if (changes.picture_data) assertPictureData(changes.picture_data)

    const updated = updatePicture(picture, changes)
    // Oni koji trenutno gledaju crtež odmah vide izmenu.
    collaboration.pictureUpdated(updated, changes.picture_data !== undefined)
    res.json({ failed: false })
  })

  router.delete('/:pictureId', requireAuth, (req, res) => {
    const picture = getOwnPicture(String(req.params.pictureId), res.locals.user.user_id)
    deletePicture(picture.picture_id)
    collaboration.pictureDeleted(picture.picture_id)
    res.json({ failed: false })
  })

  return router
}
