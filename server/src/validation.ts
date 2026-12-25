import { z } from 'zod'
import { ApiError } from './errors'

export const MAX_SIZE = 24
const COLOR_REGEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
})

export const registerSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(8).max(128),
})

export const pictureSchema = z.object({
  name: z.string().min(1).max(40),
  picture_data: z.array(z.array(z.string())),
})

export const pictureUpdateSchema = pictureSchema.partial()

// Query parametri su uvek stringovi; prazan string tretiramo kao da parametar nije poslat.
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value)

export const listQuerySchema = z.object({
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(25).default(10)),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  author: z.preprocess(emptyToUndefined, z.string().optional()),
  older_first: z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  ),
})

const coordinate = z
  .number()
  .int()
  .min(0)
  .max(MAX_SIZE - 1)

/** Izmene piksela koje stižu preko socket-a. */
export const drawSchema = z
  .array(z.object({ x: coordinate, y: coordinate, color: z.string().regex(COLOR_REGEX) }))
  .min(1)
  .max(MAX_SIZE * MAX_SIZE)

/** Pozicija kursora kao udeo širine/visine platna (0-1), ili null kada kursor napusti platno. */
export const cursorSchema = z
  .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
  .nullable()

/** Proverava podatke po šemi; ako nisu ispravni baca INVALID_DATA sa nizom ZodIssue objekata. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data)
  if (!result.success) throw new ApiError('INVALID_DATA', result.error.issues)
  return result.data
}

/** Slika mora biti kvadratna matrica od 1x1 do 24x24, sa bojama u formatu #rgb ili #rrggbb. */
export function assertPictureData(data: string[][]) {
  const size = data.length
  const valid =
    size >= 1 &&
    size <= MAX_SIZE &&
    data.every((column) => column.length === size && column.every((c) => COLOR_REGEX.test(c)))
  if (!valid) throw new ApiError('BAD_PICTURE_DATA')
}
