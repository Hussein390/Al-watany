import { NextResponse } from 'next/server'
import { db } from '@/db'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const paymentId =
      typeof body?.paymentId === 'string' ? body.paymentId.trim() : ''

    if (!paymentId) {
      return NextResponse.json(
        { ok: false, error: 'معرّف الدفعة غير صالح.' },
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

    const removedAmount = Number(existingPay.amountPaid || 0)
    const inst = existingPay.installment

    const tasks: Promise<unknown>[] = [db.dailyPays.delete({ where: { id: paymentId } })]

    let updatedInstallment: {
      id: string
      currentAmount: number
      remainingAmount: number
      status: string
    } | null = null

    if (inst) {
      const nextCurrent = Math.max(0, Number(inst.currentAmount || 0) - removedAmount)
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
      deletedId: paymentId,
      installment: updatedInstallment,
    })
  } catch (err) {
    console.error('POST /api/payments/delete error:', err)
    return NextResponse.json(
      { ok: false, error: 'حدث خطأ أثناء حذف الدفعة.' },
      { status: 500 }
    )
  }
}