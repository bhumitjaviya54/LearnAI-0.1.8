import jwt from 'jsonwebtoken'
import { User } from '../models/index.js'
import { env } from '../config/index.js'
import { Problem } from '../utils/common.js'
const cookie = { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'lax', path: '/' }
export function session(res, user) {
  const token = jwt.sign({ v: user.version }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(user._id),
    expiresIn: '7d',
    issuer: 'learnai',
  })
  res.cookie('learnai', token, { ...cookie, maxAge: 604800000 })
}
export function clear(res) {
  res.clearCookie('learnai', cookie)
}
export async function protect(req, res, next) {
  let info
  try {
    info = jwt.verify(req.cookies.learnai, env.JWT_SECRET, { algorithms: ['HS256'], issuer: 'learnai' })
  } catch {}
  if (info)
    req.user = await User.findOne({ _id: info.sub, version: info.v }).select(
      req.path === '/auth/profile' ? '+version' : '-profileImage +version',
    )
  if (!req.user) throw new Problem(401, 'Please sign in to continue.')
  next()
}
