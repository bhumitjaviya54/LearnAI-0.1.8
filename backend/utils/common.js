import { z } from 'zod'
import mongoose from 'mongoose'
import { Activity, Document } from '../models/index.js'
export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function check(value, status = 404, message = 'Item not found.') {
  if (!value) throw new Problem(status, message)
  return value
}
export const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.')
export const owned = (req) => ({ _id: id.parse(req.params.id), userId: req.user._id })
export function scope(req, documentId) {
  return { userId: req.user._id, documentId: id.parse(documentId) }
}
export const tx = (fn) => mongoose.connection.transaction(fn)
export async function lockDoc({ userId, documentId }, session) {
  // Serializes material creation with deletion, including after long model calls.
  return check(
    await Document.findOneAndUpdate({ _id: documentId, userId }, { $inc: { revision: 1 } }, { session }),
  )
}
export function log(scope, session, kind, title, detail, quizId) {
  return new Activity({ ...scope, kind, title, detail, quizId }).save({ session })
}
