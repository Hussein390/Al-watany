import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'

function parseCoordinate(value: unknown): number | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : null
}

function parseImageField(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      clientId,
      clientName,
      phone,
      address,
      clientImage,
      IDFrontImage,
      IDBackImage,
      latitude,
      longitude,
    } = body ?? {}

    if (!clientId || typeof clientId !== 'string') {
      return NextResponse.json(
        { ok: false, error: 'معرف العميل مطلوب' },
        { status: 400 }
      )
    }

    if (!clientName || typeof clientName !== 'string' || !clientName.trim()) {
      return NextResponse.json(
        { ok: false, error: 'اسم العميل مطلوب' },
        { status: 400 }
      )
    }

    const parsedLat = parseCoordinate(latitude)
    const parsedLng = parseCoordinate(longitude)

    if (
      (parsedLat !== undefined && parsedLat !== null && (parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== undefined && parsedLng !== null && (parsedLng < -180 || parsedLng > 180))
    ) {
      return NextResponse.json(
        { ok: false, error: 'إحداثيات الموقع غير صالحة' },
        { status: 400 }
      )
    }

    const nextClientImage = parseImageField(clientImage)
    const nextIDFrontImage = parseImageField(IDFrontImage)
    const nextIDBackImage = parseImageField(IDBackImage)

    const updatedClient = await db.client.update({
      where: { id: clientId },
      data: {
        clientName: clientName.trim(),
        ...(phone !== undefined
          ? { phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null }
          : {}),
        ...(address !== undefined
          ? { address: typeof address === 'string' && address.trim() ? address.trim() : null }
          : {}),
        ...(nextClientImage !== undefined ? { clientImage: nextClientImage } : {}),
        ...(nextIDFrontImage !== undefined ? { IDFrontImage: nextIDFrontImage } : {}),
        ...(nextIDBackImage !== undefined ? { IDBackImage: nextIDBackImage } : {}),
        ...(parsedLat !== undefined ? { latitude: parsedLat } : {}),
        ...(parsedLng !== undefined ? { longitude: parsedLng } : {}),
      },
    })

    return NextResponse.json({ ok: true, client: updatedClient })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'فشل تعديل بيانات العميل'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}