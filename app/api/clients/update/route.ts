import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'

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

    const updatedClient = await db.client.update({
      where: { id: clientId },
      data: {
        clientName: clientName.trim(),
        ...(typeof phone === 'string' && phone.trim() ? { phone: phone.trim() } : {}),
        address: typeof address === 'string' && address.trim() ? address.trim() : undefined,
        ...(clientImage !== undefined ? { clientImage } : {}),
        ...(IDFrontImage !== undefined ? { IDFrontImage } : {}),
        ...(IDBackImage !== undefined ? { IDBackImage } : {}),
        ...(latitude !== undefined ? { latitude } : {}),
        ...(longitude !== undefined ? { longitude } : {}),
      },
    })

    return NextResponse.json({ ok: true, client: updatedClient })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'فشل تعديل بيانات العميل'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}