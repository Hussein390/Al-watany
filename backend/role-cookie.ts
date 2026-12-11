import { auth } from '@/auth'
import crypto from 'crypto'
import { cookies } from 'next/headers'

export type RoleType = 'OWNER' | 'ADMIN' | 'VIEWER' | 'DELIVERY' | 'NONE'

export interface RoleCookiePayload {
  userId: string
  email: string
  envId: string
  role: RoleType
  isDelivery: boolean
  exp: number
}

export const ROLE_COOKIE_NAME = 'asel_role_session'
const COOKIE_TTL_MS = 1000 * 60 * 60 * 12 // 12 ساعة

function getSecret(): string {
  const secret = process.env.ROLE_COOKIE_SECRET
  if (!secret) {
    throw new Error('Missing ROLE_COOKIE_SECRET environment variable')
  }
  return secret
}

function sign(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSecret())
    .update(encodedPayload)
    .digest('base64url')
}

export function createSignedRoleToken(
  data: Omit<RoleCookiePayload, 'exp'>,
  ttlMs: number = COOKIE_TTL_MS
): string {
  const payload: RoleCookiePayload = {
    ...data,
    exp: Date.now() + ttlMs,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const signature = sign(encoded)
  return `${encoded}.${signature}`
}

export function verifySignedRoleToken(token: string | undefined): RoleCookiePayload | null {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null

  const [encoded, providedSig] = parts
  if (!encoded || !providedSig) return null

  const expectedSig = sign(encoded)
  const a = Buffer.from(providedSig)
  const b = Buffer.from(expectedSig)

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as RoleCookiePayload

    if (!parsed.exp || Date.now() > parsed.exp || !parsed.email) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export async function setRoleCookie(
  data: Omit<RoleCookiePayload, 'exp'>,
  ttlMs: number = COOKIE_TTL_MS
): Promise<void> {
  const cookieStore = await cookies()
  const token = createSignedRoleToken(data, ttlMs)

  cookieStore.set(ROLE_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(ttlMs / 1000),
  })
}

export async function clearRoleCookie(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(ROLE_COOKIE_NAME)
}

/**
 * قراءة الكوكي والتحقق منه ومطابقته مع إيميل الجلسة الحالية.
 * إذا كان الكوكي يخص إيميل آخر، يتم مسحه فوراً وإرجاع null.
 */
export async function getMatchedRoleCookie(
  currentSessionEmail?: string | null,
  expectedEnvId?: string
): Promise<RoleCookiePayload | null> {
  const cookieStore = await cookies()
  const raw = cookieStore.get(ROLE_COOKIE_NAME)?.value
  const payload = verifySignedRoleToken(raw)

  if (!payload) {
    return null
  }

  let resolvedEmail = currentSessionEmail?.toLowerCase().trim()
  if (currentSessionEmail === undefined) {
    const session = await auth()
    resolvedEmail = session?.user?.email?.toLowerCase().trim()
  }

  // If no active session or email does not match the cookie's account, ignore it during render
  // (the cookie will be cleared in a Server Action / Route Handler or overwritten on next sign-in)
  if (!resolvedEmail || payload.email.toLowerCase().trim() !== resolvedEmail) {
    return null
  }

  if (expectedEnvId && payload.envId !== expectedEnvId.trim()) {
    return null
  }

  return payload
}
