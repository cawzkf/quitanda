import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { api } from './api'

export type Passkey = { id: string; name: string; created_at: string; last_used_at: string | null }

export const passkeysSupported = () => browserSupportsWebAuthn()

/** Browsers refuse passkeys on IP addresses; the same app on "localhost" works. */
export const passkeyAddress = () =>
  /^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname)
    ? `${location.protocol}//localhost${location.port ? `:${location.port}` : ''}${location.pathname}${location.hash}`
    : null

function friendly(error: unknown): never {
  if (error instanceof Error && error.name === 'NotAllowedError')
    throw new Error('A confirmação foi cancelada ou expirou. Tente de novo.')
  if (error instanceof Error && error.name === 'InvalidStateError')
    throw new Error('Este aparelho já tem uma passkey da Quitanda.')
  throw error
}

const LOCAL_KEY = 'quitanda-passkeys'

/** Credential ids used on this browser; the server cannot tell which passkey belongs to which device. */
export function localPasskeys(): string[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}
function rememberPasskey(id: string) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...new Set([...localPasskeys(), id])]))
  } catch {
    /* storage unavailable: the settings row just keeps offering activation */
  }
}

export async function signInWithPasskey() {
  const { options, challengeId } = await api<{
    options: PublicKeyCredentialRequestOptionsJSON
    challengeId: string
  }>('/passkeys/login/options', 'POST', {})
  const response = await startAuthentication({ optionsJSON: options }).catch(friendly)
  await api('/passkeys/login/verify', 'POST', { challengeId, response })
  rememberPasskey(response.id)
}

export async function registerPasskey() {
  const { options, challengeId } = await api<{
    options: PublicKeyCredentialCreationOptionsJSON
    challengeId: string
  }>('/passkeys/register/options', 'POST', {})
  const response = await startRegistration({ optionsJSON: options }).catch(friendly)
  await api('/passkeys/register/verify', 'POST', { challengeId, response })
  rememberPasskey(response.id)
}
