import { createServer } from 'node:http'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { authRouter } from './auth'
import { createCollaboration } from './collaboration'
import { ApiError } from './errors'
import { createPicturesRouter } from './picturesRouter'

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err

  // Greške iz express.json() (neispravan JSON, prevelik zahtev) i neispravan URL.
  const status = (err as { status?: unknown } | null)?.status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new ApiError('INVALID_DATA', [
      { code: 'custom', path: [], message: (err as Error).message },
    ])
  }

  console.error(err)
  return new ApiError('INTERNAL_ERROR')
}

export function createApp() {
  const app = express()
  const httpServer = createServer(app)
  const collaboration = createCollaboration(httpServer)

  app.use(cors())
  app.use(express.json({ limit: '1mb' }))

  app.use('/api/auth', authRouter)
  app.use('/api/pictures', createPicturesRouter(collaboration))

  app.use(() => {
    throw new ApiError('NO_SUCH_ENTITY')
  })

  // Express prepoznaje error handler po tome što ima četiri parametra.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const apiError = toApiError(err)
    res.status(apiError.status).json(apiError.toBody())
  })

  return { httpServer, collaboration }
}
