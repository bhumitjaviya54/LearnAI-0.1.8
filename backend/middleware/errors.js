import { ZodError } from 'zod'
import { MulterError } from 'multer'
import { Problem } from '../utils/common.js'
export function errors(err, req, res, next) {
  if (res.headersSent) return next(err)
  const fail = (code, message) => res.status(code).json({ message })
  if (err instanceof Problem) return fail(err.status, err.message)
  if (err instanceof ZodError) return fail(400, err.issues[0].message)
  if (err instanceof MulterError)
    return fail(
      400,
      err.code === 'LIMIT_FILE_SIZE'
        ? 'File exceeds the upload limit.'
        : 'Check your file and try again.',
    )
  if (err.code === 11000 && err.keyPattern?.email) return fail(409, 'You are already registered')
  if (err.name === 'ValidationError' || err.name === 'CastError' || err.status === 400)
    return fail(400, 'Invalid request. Check the fields and try again.')
  if (err.status === 413) return fail(413, 'Request too large.')
  console.error(req.method, req.path, err.name, err.code || '', err.stack?.split('\n')[1])
  fail(500, 'Something went wrong. Please try again.')
}
