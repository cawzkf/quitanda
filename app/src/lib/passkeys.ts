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
    throw new Error('Este aparelho já tem biometria ativa na Quitanda.')
  throw error
}

const LOCAL_KEY = 'quitanda-passkeys'
const HERE_KEY = 'quitanda-passkey-here'

/** True once the authenticator reported that it already holds one of this account's passkeys. */
export function passkeyHere() {
  try {
    return localStorage.getItem(HERE_KEY) === '1'
  } catch {
    return false
  }
}
export function forgetPasskeyHere() {
  try {
    localStorage.removeItem(HERE_KEY)
  } catch {
    /* storage unavailable: there is nothing to forget */
  }
}
function rememberPasskeyHere() {
  try {
    localStorage.setItem(HERE_KEY, '1')
  } catch {
    /* storage unavailable: the settings row just keeps offering a new key */
  }
}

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
  const response = await startRegistration({ optionsJSON: options }).catch((error: unknown) => {
    if (error instanceof Error && error.name === 'InvalidStateError') rememberPasskeyHere()
    return friendly(error)
  })
  await api('/passkeys/register/verify', 'POST', { challengeId, response })
  rememberPasskey(response.id)
}
