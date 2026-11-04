import type { ChatMessage } from '../../shared/types'
import { rateLimit } from '../auth'
import { type AuthorizedContext, json, id } from '../http'
import { readBody, text } from '../validation'
import { getSnapshot } from '../snapshot'
import { answerChat, chatMonth } from '../../shared/chat'
import { todayInManaus } from '../finance'
export async function chatRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { request, db, path, method, user, session, scope, info, month, finance } = context
  if (path === '/api/messages' && method === 'DELETE') {
    await db
      .prepare('DELETE FROM messages WHERE user_id=? AND subject=?')
      .bind(user.id, info.subject)
      .run()
    return json({ ok: true })
  }
  if (path === '/api/messages' && method === 'GET') {
    const messages = await db
      .prepare(
        'SELECT id,role,content,created_at FROM (SELECT rowid AS position,* FROM messages WHERE user_id=? AND subject=? ORDER BY created_at DESC,rowid DESC LIMIT 100) ORDER BY created_at,position',
      )
      .bind(user.id, info.subject)
      .all<ChatMessage>()
    return json(messages.results)
  }
  if (path === '/api/messages' && method === 'POST') {
    const body = await readBody(request)
    const content = text(body, 'content', 2000)
    await rateLimit(db, `chat:${user.id}`, 30, 3600)
    const requestedMonth = chatMonth(content, month, todayInManaus())
    const data = await getSnapshot(finance, session, scope, requestedMonth)
    const reply = answerChat(content, data)
    const userMessage = {
      id: id(),
      role: 'user' as const,
      content,
      created_at: new Date().toISOString(),
    }
    const assistant = {
      id: id(),
      role: 'assistant' as const,
      content: reply,
      created_at: new Date(Date.now() + 1).toISOString(),
    }
    await db.batch(
      [userMessage, assistant].map((message) =>
        db
          .prepare(
            'INSERT INTO messages(id,user_id,subject,role,content,created_at) VALUES (?,?,?,?,?,?)',
          )
          .bind(
            message.id,
            user.id,
            info.subject,
            message.role,
            message.content,
            message.created_at,
          ),
      ),
    )
    return json([userMessage, assistant], 201)
  }
}
