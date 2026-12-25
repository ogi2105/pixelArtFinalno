import { Router, type NextFunction, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import { config } from './config'
import { ApiError } from './errors'
import { checkCredentials, createUser, findUserById, type User } from './users'
import { loginSchema, parse, registerSchema } from './validation'

export function createToken(user: User) {
  return jwt.sign({ username: user.username }, config.jwtSecret, {
    subject: user.user_id,
    expiresIn: config.tokenLifetimeSeconds,
  })
}

/** Vraća korisnika i vreme isteka tokena, ili null ako token nije važeći. */
export function verifyToken(token: string): { user: User; expiresAt: number } | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] })
    if (typeof payload === 'string' || !payload.sub || !payload.exp) return null

    const user = findUserById(payload.sub)
    return user ? { user, expiresAt: payload.exp * 1000 } : null
  } catch {
    return null
  }
}

function userFromRequest(req: Request): User | null {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null
  return verifyToken(token)?.user ?? null
}

/** Middleware: propušta samo prijavljene korisnike, a korisnika upisuje u res.locals.user. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = userFromRequest(req)
  if (!user) throw new ApiError('NOT_AUTHENTICATED')
  res.locals.user = user
  next()
}

/** Middleware: login i registracija odbijaju već prijavljene korisnike. */
function requireGuest(req: Request, _res: Response, next: NextFunction) {
  if (userFromRequest(req)) throw new ApiError('LOGGED_IN')
  next()
}

export const authRouter = Router()

authRouter.post('/login', requireGuest, async (req, res) => {
  const { username, password } = parse(loginSchema, req.body)
  const user = await checkCredentials(username, password)
  res.json({ failed: false, token: createToken(user), ...user })
})

authRouter.post('/register', requireGuest, async (req, res) => {
  const { username, password } = parse(registerSchema, req.body)
  const userId = await createUser(username, password)
  res.status(201).json({ failed: false, user_id: userId })
})
