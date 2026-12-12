import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const rawId = body?.clientId ?? body?.id
    const clientId = typeof rawId === 'string' ? rawId.trim() : ''

    if (!clientId) {
      return NextResponse.json(
        { ok: false, error: 'معرف العميل مطلوب' },
        { status: 400 }
      )
    }

    const clientInstallments = await db.installment.findMany({
      where: { clientId },
      select: { id: true },
    })

    const installmentIds = clientInstallments
      .map((inst) => inst.id)
      .filter((id): id is string => Boolean(id))

    if (installmentIds.length > 0) {
      await db.dailyPays.deleteMany({
        where: { installmentId: { in: installmentIds } },
      })

      await db.installment.deleteMany({
        where: { id: { in: installmentIds } },
      })
    }

    await db.client.delete({
      where: { id: clientId },
    })

    return NextResponse.json({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'فشل حذف العميل'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}