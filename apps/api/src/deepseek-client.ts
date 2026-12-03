import { aiUnavailable, shortMessage } from './errors.js'
import type { Logger } from './log.js'

/**
 * Minimal DeepSeek chat-completions client with real tool calling.
 *
 * Deliberately dependency-free: `fetch` is injected so tests can prove no
 * network call happens in mock mode. Nothing here logs request or response
 * bodies.
 */

export type RawToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: RawToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export type ToolCallRequest = {
  id: string
  name: string
  argumentsJson: string
}

export type ChatCompletion = {
  content: string
  toolCalls: ToolCallRequest[]
  finishReason: string
}

export type ToolCallingTool = {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export type DeepSeekClientOptions = {
  apiKey: string
  model: string
  baseUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
  logger?: Logger
  /** Extra headers, e.g. for a self-hosted proxy. */
  extraHeaders?: Record<string, string>
}

type ProviderError = { message?: unknown; type?: unknown; code?: unknown }

function parseProviderError(body: unknown): string {
  if (body === null || typeof body !== 'object') return ''
  const error = (body as { error?: ProviderError }).error
  if (!error || typeof error !== 'object') return ''
  const message = typeof error.message === 'string' ? error.message : ''
  const type = typeof error.type === 'string' ? error.type : ''
  return shortMessage([type, message].filter(Boolean).join(': '), 200)
}

export class DeepSeekClient {
  private readonly apiKey: string
  private readonly model: string
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private readonly logger: Logger | undefined
  private readonly extraHeaders: Record<string, string>

  constructor(options: DeepSeekClientOptions) {
    this.apiKey = options.apiKey
    this.model = options.model
    this.baseUrl = (options.baseUrl ?? 'https://api.deepseek.com').replace(/\/+$/, '')
    this.timeoutMs = options.timeoutMs ?? 60_000
    this.fetchImpl = options.fetchImpl ?? fetch
    this.logger = options.logger
    this.extraHeaders = options.extraHeaders ?? {}
  }

  get modelName(): string {
    return this.model
  }

  async chat(input: {
    messages: ChatMessage[]
    tools: ToolCallingTool[]
    signal?: AbortSignal
  }): Promise<ChatCompletion> {
    const body = JSON.stringify({
      model: this.model,
      messages: input.messages,
      tools: input.tools,
      tool_choice: 'auto',
      stream: false,
    })

    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, this.timeoutMs)
    const forwardAbort = (): void => controller.abort()
    if (input.signal) {
      if (input.signal.aborted) controller.abort()
      else input.signal.addEventListener('abort', forwardAbort, { once: true })
    }

    const startedAt = Date.now()
    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${this.apiKey}`,
          ...this.extraHeaders,
        },
        body,
        signal: controller.signal,
      })
    } catch (error) {
      if (timedOut) {
        throw aiUnavailable(
          `DeepSeek did not answer within ${this.timeoutMs} ms (model ${this.model}). Try again.`,
          { cause: 'timeout' },
        )
      }
      if (input.signal?.aborted) {
        throw aiUnavailable('The AI request was cancelled by the client.', { cause: 'aborted' })
      }
      throw aiUnavailable(
        `Cannot reach the DeepSeek API (${this.baseUrl}): ${shortMessage(error, 160)}.`,
        { cause: 'network', detail: shortMessage(error, 160) },
      )
    } finally {
      clearTimeout(timer)
      input.signal?.removeEventListener('abort', forwardAbort)
    }

    const status = response.status
    const text = await response.text().catch(() => '')
    let parsed: unknown = null
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = null
      }
    }

    this.logger?.info('deepseek_call', {
      model: this.model,
      status,
      durationMs: Date.now() - startedAt,
    })

    if (!response.ok) {
      const detail = parseProviderError(parsed)
      throw aiUnavailable(this.describeHttpFailure(status, detail), { status, provider: detail || undefined })
    }

    if (parsed === null || typeof parsed !== 'object') {
      throw aiUnavailable('DeepSeek returned a response that is not valid JSON.', { status })
    }

    const choices = (parsed as { choices?: unknown }).choices
    const choice = Array.isArray(choices) && choices.length > 0 ? (choices[0] as unknown) : null
    if (choice === null || typeof choice !== 'object') {
      throw aiUnavailable('DeepSeek returned no completion choices.', { status })
    }

    const message = (choice as { message?: unknown }).message
    if (message === null || typeof message !== 'object') {
      throw aiUnavailable('DeepSeek returned a completion without a message.', { status })
    }

    const content = (message as { content?: unknown }).content
    const rawCalls = (message as { tool_calls?: unknown }).tool_calls
    const toolCalls: ToolCallRequest[] = Array.isArray(rawCalls)
      ? rawCalls.flatMap((raw, index) => {
          if (raw === null || typeof raw !== 'object') return []
          const fn = (raw as { function?: unknown }).function
          if (fn === null || typeof fn !== 'object') return []
          const name = (fn as { name?: unknown }).name
          if (typeof name !== 'string' || name.length === 0) return []
          const args = (fn as { arguments?: unknown }).arguments
          const id = (raw as { id?: unknown }).id
          return [{
            id: typeof id === 'string' && id.length > 0 ? id : `call_${index}`,
            name,
            argumentsJson: typeof args === 'string' ? args : JSON.stringify(args ?? {}),
          }]
        })
      : []

    return {
      content: typeof content === 'string' ? content : '',
      toolCalls,
      finishReason: typeof (choice as { finish_reason?: unknown }).finish_reason === 'string'
        ? ((choice as { finish_reason: string }).finish_reason)
        : '',
    }
  }

  private describeHttpFailure(status: number, detail: string): string {
    const suffix = detail ? ` Provider said: ${detail}` : ''
    if (status === 401 || status === 403) {
      return `DeepSeek rejected the credentials (HTTP ${status}). Check DEEPSEEK_API_KEY.${suffix}`
    }
    if (status === 429) {
      return `DeepSeek rate limit or quota exceeded (HTTP 429). Retry later or lower the request rate.${suffix}`
    }
    if (status === 402) {
      return `DeepSeek reports insufficient balance (HTTP 402).${suffix}`
    }
    if (status >= 500) {
      return `DeepSeek is failing upstream (HTTP ${status}). Retry later.${suffix}`
    }
    return `DeepSeek rejected the request (HTTP ${status}).${suffix}`
  }
}
