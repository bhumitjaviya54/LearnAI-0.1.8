import { z } from 'zod'
import { Flashcard } from '../models/index.js'
import { check, owned, scope, tx, lockDoc, log } from '../utils/common.js'
export async function list(req, res) {
  const keys = req.params.documentId ? scope(req, req.params.documentId) : { userId: req.user._id }
  res.json(await Flashcard.find(keys).select('-provider').sort({ createdAt: -1, _id: 1 }))
}
export async function favorite(req, res) {
  const isFavorite = z.boolean().parse(req.body?.isFavorite)
  res.json(
    check(
      await Flashcard.findOneAndUpdate(owned(req), { isFavorite }, { returnDocument: 'after' }).select(
        '-provider',
      ),
    ),
  )
}
export async function review(req, res) {
  const isLearned = z.boolean().parse(req.body?.isLearned)
  const result = await tx(async (session) => {
    const card = check(
      await Flashcard.findOneAndUpdate(
        owned(req),
        { $set: { isLearned }, $inc: { reviewCount: 1 } },
        { session, returnDocument: 'after' },
      ).select('-provider'),
    )
    const keys = scope(req, String(card.documentId))
    await lockDoc(keys, session)
    await log(
      keys,
      session,
      'review',
      isLearned ? 'Learned a flashcard' : 'Marked for review',
      card.topic,
    )
    return card
  })
  res.json(result)
}
export async function remove(req, res) {
  check(await Flashcard.findOneAndDelete(owned(req)))
  res.sendStatus(204)
}
