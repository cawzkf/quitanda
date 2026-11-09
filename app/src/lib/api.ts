export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new ApiError(0, 'Sem conexão com o servidor. Confira sua internet e tente novamente.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (
      response.status === 401 &&
      !path.startsWith('/auth/') &&
      !path.startsWith('/passkeys/login/')
    )
      window.dispatchEvent(new Event('session-expired'))
    throw new ApiError(response.status, data?.error ?? 'Não foi possível concluir a operação.')
  }
  return data as T
}
