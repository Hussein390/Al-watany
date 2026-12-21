import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/

async function handleDeleteInstallment(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    const { searchParams } = new URL(req.url)

    const rawInstId =
      body?.installmentId ??
      body?.id ??
      searchParams.get('installmentId') ??
      searchParams.get('id')
    const installmentId =
      typeof rawInstId === 'string' ? rawInstId.trim() : ''

    const rawClientId = body?.clientId ?? searchParams.get('clientId')
    const clientId =
      typeof rawClientId === 'string' ? rawClientId.trim() : ''

    if (!installmentId || !OBJECT_ID_REGEX.test(installmentId)) {
      return NextResponse.json(
        { ok: false, error: 'معرف المادة / القسط غير صالح.' },
        { status: 400 }
      )
    }

    if (clientId && !OBJECT_ID_REGEX.test(clientId)) {
      return NextResponse.json(
        { ok: false, error: 'معرف العميل غير صالح.' },
        { status: 400 }
      )
    }

    const existing = await db.installment.findUnique({
      where: { id: installmentId },
      select: { id: true, clientId: true },
    })

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: 'المادة / القسط غير موجود.' },
        { status: 404 }
      )
    }

    if (clientId && existing.clientId !== clientId) {
      return NextResponse.json(
        { ok: false, error: 'المادة لا تتبع هذا العميل.' },
        { status: 400 }
      )
    }

    // Only deletes dailyPays for this installment and the installment itself; parent Client stays intact.
    await db.$transaction([
      db.dailyPays.deleteMany({ where: { installmentId } }),
      db.installment.delete({ where: { id: installmentId } }),
    ])

    return NextResponse.json({
      ok: true,
      deletedId: installmentId,
      clientId: existing.clientId,
    })
  } catch (err) {
    console.error('DELETE /api/clients/installment error:', err)
    return NextResponse.json(
      { ok: false, error: 'حدث خطأ أثناء حذف المادة / القسط.' },
      { status: 500 }
    )
  }
}

export async function DELETE(req: NextRequest) {
  return handleDeleteInstallment(req)
}

export async function POST(req: NextRequest) {
  return handleDeleteInstallment(req)
}