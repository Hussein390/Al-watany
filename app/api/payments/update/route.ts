import { NextResponse } from 'next/server'
import { db } from '@/db';

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const paymentId =
      typeof body?.paymentId === 'string' ? body.paymentId.trim() : ''
    const newAmountPaid = Number(body?.newAmountPaid)
    const note = typeof body?.note === 'string' ? body.note.trim() : undefined

    if (!paymentId) {
      return NextResponse.json(
        { ok: false, error: 'معرّف الدفعة غير صالح.' },
        { status: 400 }
      )
    }

    if (!Number.isFinite(newAmountPaid) || newAmountPaid <= 0) {
      return NextResponse.json(
        { ok: false, error: 'يجب أن يكون المبلغ أكبر من صفر.' },
        { status: 400 }
      )
    }

    const existingPay = await db.dailyPays.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        amountPaid: true,
        installment: {
          select: {
            id: true,
            principalAmount: true,
            profitAmount: true,
            currentAmount: true,
          },
        },
      },
    })

    if (!existingPay) {
      return NextResponse.json(
        { ok: false, error: 'الدفعة غير موجودة.' },
        { status: 404 }
      )
    }

    const diff = newAmountPaid - Number(existingPay.amountPaid || 0)
    const inst = existingPay.installment

    const tasks: Promise<unknown>[] = [
      db.dailyPays.update({
        where: { id: paymentId },
        data: {
          amountPaid: newAmountPaid,
          ...(note !== undefined ? { note: note || null } : {}),
        },
      }),
    ]

    let updatedInstallment: {
      id: string
      currentAmount: number
      remainingAmount: number
      status: string
    } | null = null

    if (inst && diff !== 0) {
      const nextCurrent = Math.max(0, Number(inst.currentAmount || 0) + diff)
      const totalContract =
        Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
      const nextRemaining = Math.max(0, totalContract - nextCurrent)
      const nextStatus = nextRemaining === 0 ? 'COMPLETED' : 'ACTIVE'

      updatedInstallment = {
        id: inst.id,
        currentAmount: nextCurrent,
        remainingAmount: nextRemaining,
        status: nextStatus,
      }

      tasks.push(
        db.installment.update({
          where: { id: inst.id },
          data: {
            currentAmount: nextCurrent,
            remainingAmount: nextRemaining,
            status: nextStatus,
          },
        })
      )
    }

    await Promise.all(tasks)

    return NextResponse.json({
      ok: true,
      paymentId,
      amountPaid: newAmountPaid,
      installment: updatedInstallment,
    })
  } catch (err) {
    console.error('POST /api/payments/update error:', err)
    return NextResponse.json(
      { ok: false, error: 'حدث خطأ أثناء تعديل المبلغ.' },
      { status: 500 }
    )
  }
}