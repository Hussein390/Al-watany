import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const installmentId =
      typeof body?.installmentId === 'string'
        ? body.installmentId.trim()
        : typeof body?.id === 'string'
          ? body.id.trim()
          : ''
    const userId = typeof body?.userId === 'string' ? body.userId.trim() : ''

    if (!installmentId || !OBJECT_ID_REGEX.test(installmentId)) {
      return NextResponse.json(
        { ok: false, error: 'معرف المادة / القسط غير صالح' },
        { status: 400 }
      )
    }

    if (!userId || !OBJECT_ID_REGEX.test(userId)) {
      return NextResponse.json(
        { ok: false, error: 'معرف المستخدم الجديد غير صالح' },
        { status: 400 }
      )
    }

    const existingInstallment = await db.installment.findUnique({
      where: { id: installmentId },
      select: { id: true },
    })

    if (!existingInstallment) {
      return NextResponse.json(
        { ok: false, error: 'المادة / القسط غير موجود' },
        { status: 404 }
      )
    }

    const targetUser = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    })

    if (!targetUser) {
      return NextResponse.json(
        { ok: false, error: 'المستخدم المحدد غير موجود' },
        { status: 404 }
      )
    }

    const updatedInstallment = await db.installment.update({
      where: { id: installmentId },
      data: { userId: targetUser.id },
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
      },
    })

    return NextResponse.json({
      ok: true,
      installment: updatedInstallment,
      user: targetUser,
    })
  } catch (err) {
    console.error('Error updating installment user:', err)
    const message =
      err instanceof Error ? err.message : 'فشل تعديل مستخدم القسط'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}