import type { ChatMessage } from '../../shared/types'
import { rateLimit } from '../auth'
import { type AuthorizedContext, json, id } from '../http'
import { readBody, text } from '../validation'
import { getSnapshot } from '../snapshot'
import { chatMonth, respondChat } from '../../shared/chat'
import { learnableWords, vocabulary, type LearnedVocabulary } from '../../shared/help'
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
    const [rows, previous] = await Promise.all([
      db
        .prepare('SELECT word,topic,weight FROM chat_vocabulary WHERE user_id=?')
        .bind(user.id)
        .all<{ word: string; topic: string; weight: number }>(),
      db
        .prepare(
          "SELECT content,created_at FROM messages WHERE user_id=? AND subject=? AND role='user' ORDER BY created_at DESC LIMIT 1",
        )
        .bind(user.id, info.subject)
        .first<{ content: string; created_at: string }>(),
    ])
    const learned: LearnedVocabulary = new Map()
    for (const row of rows.results) {
      const topics = learned.get(row.word) ?? new Map<string, number>()
      topics.set(row.topic, row.weight)
      learned.set(row.word, topics)
    }
    const response = respondChat(content, data, learned)
    const reply = response.text
    const lessons = new Map<string, number>()
    if (response.topic && response.topic !== 'bloqueio') {
      for (const word of learnableWords(content).filter((word) => !vocabulary.has(word)))
        lessons.set(word, 1)
      const recent =
        previous && Date.now() - Date.parse(previous.created_at) < 10 * 60 * 1000 ? previous : null
      if (recent && !respondChat(recent.content, data, learned).topic)
        for (const word of learnableWords(recent.content)) lessons.set(word, 2)
    }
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
    await db.batch([
      ...[userMessage, assistant].map((message) =>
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
      ...[...lessons]
        .slice(0, 12)
        .map(([word, weight]) =>
          db
            .prepare(
              "INSERT INTO chat_vocabulary(user_id,word,topic,weight) VALUES (?,?,?,?) ON CONFLICT(user_id,word,topic) DO UPDATE SET weight=MIN(10,chat_vocabulary.weight+excluded.weight),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')",
            )
            .bind(user.id, word, response.topic, weight),
        ),
    ])
    return json([userMessage, assistant], 201)
  }
}
