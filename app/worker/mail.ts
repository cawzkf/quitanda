import { digest, token } from './auth'
import type { Env } from './http'

const TTL = { verify: 48 * 3600_000, reset: 30 * 60_000 } as const
export type EmailPurpose = keyof typeof TTL

/** New single-use token; older unused tokens of the same purpose stop working. */
export async function issueEmailToken(db: D1Database, userId: string, purpose: EmailPurpose) {
  const value = token()
  await db.batch([
    db.prepare('DELETE FROM email_tokens WHERE user_id=? AND purpose=?').bind(userId, purpose),
    db
      .prepare('INSERT INTO email_tokens(token_hash,user_id,purpose,expires_at) VALUES (?,?,?,?)')
      .bind(digest(value), userId, purpose, Date.now() + TTL[purpose]),
  ])
  return value
}

/** Marks the token used and returns its user, or null when unknown, expired or already used. */
export async function consumeEmailToken(db: D1Database, value: unknown, purpose: EmailPurpose) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) return null
  const row = await db
    .prepare(
      'UPDATE email_tokens SET used_at=? WHERE token_hash=? AND purpose=? AND used_at IS NULL AND expires_at>? RETURNING user_id',
    )
    .bind(new Date().toISOString(), digest(value), purpose, Date.now())
    .first<{ user_id: string }>()
  return row?.user_id ?? null
}

const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
  )

function layout(title: string, intro: string, action: string, link: string, outro: string) {
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f6f6f2;font-family:Arial,Helvetica,sans-serif;color:#1c1f1a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e2e4dc;border-radius:16px">
<tr><td style="padding:28px 28px 8px"><strong style="font-size:18px;color:#2e7d4f">Minha Quitanda</strong></td></tr>
<tr><td style="padding:8px 28px"><h1 style="font-size:20px;margin:0 0 12px">${escape(title)}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 20px">${escape(intro)}</p>
<a href="${escape(link)}" style="display:inline-block;background:#2e7d4f;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${escape(action)}</a>
<p style="font-size:13px;line-height:1.5;color:#666b61;margin:20px 0 0">${escape(outro)}</p></td></tr>
<tr><td style="padding:20px 28px 28px;font-size:12px;color:#666b61">Se o botão não funcionar, copie este endereço no navegador:<br>${escape(link)}</td></tr>
</table></td></tr></table></body></html>`
  const text = `${title}\n\n${intro}\n\n${action}: ${link}\n\n${outro}`
  return { html, text }
}

export function verificationEmail(name: string, link: string) {
  return {
    subject: 'Confirme seu e-mail na Minha Quitanda',
    ...layout(
      `Olá, ${name}`,
      'Confirme que este e-mail é seu para proteger sua conta e liberar a recuperação de acesso.',
      'Confirmar e-mail',
      link,
      'O link vale por 48 horas. Se você não criou uma conta, ignore esta mensagem.',
    ),
  }
}

export function resetEmail(name: string, link: string) {
  return {
    subject: 'Redefina sua senha da Minha Quitanda',
    ...layout(
      `Olá, ${name}`,
      'Recebemos um pedido para redefinir a senha da sua conta.',
      'Criar nova senha',
      link,
      'O link vale por 30 minutos e funciona uma única vez. Se você não pediu, ignore esta mensagem: sua senha continua a mesma.',
    ),
  }
}

export const mailConfigured = (env: Env) => !!env.RESEND_API_KEY?.trim() && !!env.MAIL_FROM?.trim()

/**
 * Sends through Resend. Without configuration (local development) the message is not sent and the
 * link is printed to the server console instead, never in a configured instance.
 */
export async function sendMail(
  env: Env,
  message: { to: string; subject: string; html: string; text: string },
  devLink: string,
) {
  if (!mailConfigured(env)) {
    console.log(`[e-mail não configurado] ${message.subject} para ${message.to}: ${devLink}`)
    return false
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    }),
  })
  if (!response.ok) console.error('E-mail delivery failed', { status: response.status })
  return response.ok
}
