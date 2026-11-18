import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Sparkles } from 'lucide-react'
import type { ChatMessage, Scope } from '../../shared/types'
import { PageHeader } from '../app/AppShell'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { api } from '../lib/api'
import { helpTopics } from '../../shared/help'
import { Button } from '../components/ui/Button'
import { FormError } from '../components/ui/Forms'
import { Logo } from '../components/Logo'

export default function Chat() {
  const { month } = useApp()
  const { banca } = useBanca()
  return <ChatSession key={`${banca}:${month}`} month={month} banca={banca} />
}
function ChatSession({ month, banca }: { month: string; banca: Scope }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    const request = new AbortController()
    controller.current = request
    api<ChatMessage[]>(`/messages?scope=${banca}&month=${month}`, 'GET', undefined, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setMessages(result)
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setError(error.message)
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false)
      })
    return () => request.abort()
  }, [banca, month])
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, busy])
  const send = async (content: string) => {
    if (busy || !content.trim()) return
    const request = controller.current
    setBusy(true)
    setError('')
    try {
      const next = await api<ChatMessage[]>(
        `/messages?scope=${banca}&month=${month}`,
        'POST',
        { content: content.trim() },
        request?.signal,
      )
      if (!request?.signal.aborted) {
        setMessages((previous) => [...previous, ...next])
        setInput('')
      }
    } catch (error) {
      if (!request?.signal.aborted && (error as Error).name !== 'AbortError')
        setError((error as Error).message)
    } finally {
      if (!request?.signal.aborted) setBusy(false)
    }
  }
  return (
    <>
      <PageHeader
        title="Conversar"
        subtitle="Consulte seus registros, gastos e plano de quitação."
        actions={
          <Button
            isDisabled={busy || loading}
            onPress={async () => {
              setError('')
              setBusy(true)
              try {
                await api(`/messages?scope=${banca}`, 'DELETE')
                setMessages([])
              } catch (error) {
                setError((error as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            Nova conversa
          </Button>
        }
      />
      <section className="chat-panel">
        <div className="chat-disclosure sr-only">
          <Sparkles size={16} />
          <p>
            Assistente de consultas da Quitanda · respostas calculadas a partir dos seus registros.
            Esta versão não usa IA generativa e não movimenta dinheiro.
          </p>
        </div>
        <div className="chat-messages" aria-live="polite" aria-busy={busy || loading}>
          {loading ? (
            <p className="muted text-center">Carregando sua conversa…</p>
          ) : !messages.length ? (
            <div className="chat-welcome">
              <span>
                <Sparkles size={28} />
              </span>
              <h2>Vamos olhar sua banca juntos?</h2>
              <p>
                Posso consultar seu orçamento, os gastos e a simulação de quitação, e tirar dúvidas
                sobre como usar o app. Pergunte do seu jeito: eu aprendo com o tempo.
              </p>
              <div className="chat-suggestions">
                {[
                  'Quanto posso gastar por dia?',
                  'Quais são meus maiores gastos?',
                  'Como está meu plano de quitação?',
                  'Como importo meu extrato?',
                ].map((question) => (
                  <button key={question} disabled={busy} onClick={() => void send(question)}>
                    {question}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message, index) => {
              const question = messages
                .slice(0, index)
                .findLast((previous) => previous.role === 'user')
              return (
                <article key={message.id} className={`chat-message ${message.role}`}>
                  {message.role === 'assistant' && <Logo />}
                  <ChatContent
                    content={message.content}
                    disabled={busy || loading}
                    onAsk={message.role === 'assistant' ? (asked) => void send(asked) : undefined}
                  />
                  {message.role === 'assistant' ? (
                    <footer className="chat-answer-meta">
                      <time dateTime={message.created_at}>{answeredAt(message.created_at)}</time>
                      {question && (
                        <button
                          type="button"
                          disabled={busy || loading}
                          onClick={() => void send(question.content)}
                        >
                          Atualizar
                        </button>
                      )}
                    </footer>
                  ) : (
                    <time className="sr-only">{answeredAt(message.created_at)}</time>
                  )}
                </article>
              )
            })
          )}
          {busy && (
            <div className="chat-message assistant" role="status">
              Consultando seus registros…
            </div>
          )}
          <div ref={end} />
        </div>
        <FormError message={error} />
        <div className="chat-prompt-options">
          {[
            'Qual cartão pagar primeiro?',
            'Quanto ainda posso gastar este mês?',
            'Onde estamos gastando mais?',
          ].map((question) => (
            <button key={question} disabled={busy || loading} onClick={() => void send(question)}>
              {question}
            </button>
          ))}
        </div>
        <form
          className="chat-composer"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void send(input)
          }}
        >
          <span className="chat-scope">{banca === 'nossa' ? 'Nossa banca' : 'Minha banca'}</span>
          <textarea
            aria-label="Sua mensagem"
            placeholder="Pergunte sobre saldo, gastos, contas ou seu plano"
            value={input}
            maxLength={2000}
            rows={1}
            disabled={loading}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send(input)
              }
            }}
          />
          <Button
            type="submit"
            variant="primary"
            aria-label="Enviar mensagem"
            isDisabled={!input.trim() || busy || loading}
          >
            <ArrowUp size={20} />
          </Button>
        </form>
        <p className="chat-privacy">
          Respostas calculadas com seus registros. A conversa apenas consulta; não altera dados.
        </p>
      </section>
    </>
  )
}

const topicTitles = new Set(helpTopics.map((topic) => topic.title))

/** Lines like "• Label: value" become indicator tiles; suggested questions become buttons. */
function ChatContent({
  content,
  onAsk,
  disabled,
}: {
  content: string
  onAsk?: (question: string) => void
  disabled: boolean
}) {
  const lines = content.split('\n')
  const metrics = lines.flatMap((line) => {
    const match = line.match(/^• (.+?): (.+)$/)
    return match ? [{ label: match[1], value: match[2] }] : []
  })
  const suggestions = onAsk ? lines.filter((line) => topicTitles.has(line)) : []
  const text = lines.filter((line) => !line.startsWith('• ') && !suggestions.includes(line))
  return (
    <>
      <p>{text[0]}</p>
      {metrics.length > 0 && (
        <dl className="chat-metrics">
          {metrics.map((metric) => (
            <div key={metric.label}>
              <dt>{metric.label}</dt>
              <dd>{metric.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {suggestions.length > 0 && (
        <div className="chat-suggestions chat-answer-suggestions">
          {suggestions.map((question) => (
            <button key={question} disabled={disabled} onClick={() => onAsk?.(question)}>
              {question}
            </button>
          ))}
        </div>
      )}
      {text.slice(1).map((line) => (
        <p key={line} className="chat-note">
          {line}
        </p>
      ))}
    </>
  )
}

/** When the answer was calculated; older answers say their numbers may have changed. */
function answeredAt(createdAt: string) {
  const zone = { timeZone: 'America/Manaus' }
  const at = new Date(createdAt)
  const time = at.toLocaleTimeString('pt-BR', { ...zone, hour: '2-digit', minute: '2-digit' })
  const day = at.toLocaleDateString('en-CA', zone)
  if (day === new Date().toLocaleDateString('en-CA', zone)) return `Calculado hoje às ${time}`
  const date = at.toLocaleDateString('pt-BR', { ...zone, day: 'numeric', month: 'short' })
  return `Calculado em ${date} às ${time}; os valores podem ter mudado`
}
