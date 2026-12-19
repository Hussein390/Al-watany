import { NextResponse } from 'next/server'
import { db } from '@/db'

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i
const DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/

function parseBackfillDate(
  dayKeyRaw: unknown,
  createdAtRaw: unknown
): Date {
  if (typeof dayKeyRaw === 'string' && DAY_KEY_REGEX.test(dayKeyRaw.trim())) {
    const [y, m, d] = dayKeyRaw.trim().split('-').map(Number)
    const candidate = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0)
    if (!Number.isNaN(candidate.getTime())) return candidate
  }

  if (typeof createdAtRaw === 'string' && createdAtRaw.trim()) {
    const candidate = new Date(createdAtRaw.trim())
    if (!Number.isNaN(candidate.getTime())) return candidate
  }

  return new Date()
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const paymentId =
      typeof body?.paymentId === 'string' ? body.paymentId.trim() : ''
    const installmentId =
      typeof body?.installmentId === 'string' ? body.installmentId.trim() : ''
    const note = typeof body?.note === 'string' ? body.note.trim() : undefined

    // 1) Backfill / mark an unpaid day as paid when no paymentId is supplied
    if (!paymentId) {
      const backfillAmount = Math.round(
        Number(
          body?.amountPaid !== undefined ? body?.amountPaid : body?.newAmountPaid
        )
      )

      if (!installmentId || !OBJECT_ID_REGEX.test(installmentId)) {
        return NextResponse.json(
          { ok: false, error: 'معرّف الدفعة أو القسط غير صالح.' },
          { status: 400 }
        )
      }

      if (!Number.isFinite(backfillAmount) || backfillAmount <= 0) {
        return NextResponse.json(
          { ok: false, error: 'يجب أن يكون المبلغ أكبر من صفر.' },
          { status: 400 }
        )
      }

      const inst = await db.installment.findUnique({
        where: { id: installmentId },
        select: {
          id: true,
          stufName: true,
          principalAmount: true,
          profitAmount: true,
          currentAmount: true,
          client: {
            select: {
              id: true,
              clientName: true,
              phone: true,
            },
          },
        },
      })

      if (!inst) {
        return NextResponse.json(
          { ok: false, error: 'القسط غير موجود.' },
          { status: 404 }
        )
      }

      const backfillDate = parseBackfillDate(body?.dayKey, body?.createdAt)
      const nextCurrent = Number(inst.currentAmount || 0) + backfillAmount
      const totalContract =
        Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
      const nextRemaining = Math.max(0, totalContract - nextCurrent)
      const nextStatus = nextRemaining === 0 ? 'COMPLETED' : 'ACTIVE'

      const createdPayment = await db.dailyPays.create({
        data: {
          amountPaid: backfillAmount,
          note: note || `تسوية يوم ${body?.dayKey || ''}`.trim() || null,
          createdAt: backfillDate,
          installmentId: inst.id,
        },
      })

      const updatedInstallment = await db.installment.update({
        where: { id: inst.id },
        data: {
          currentAmount: nextCurrent,
          remainingAmount: nextRemaining,
          status: nextStatus,
        },
        select: {
          id: true,
          currentAmount: true,
          remainingAmount: true,
          status: true,
        },
      })

      return NextResponse.json({
        ok: true,
        paymentId: createdPayment.id,
        amountPaid: createdPayment.amountPaid,
        payment: {
          id: createdPayment.id,
          amountPaid: createdPayment.amountPaid,
          deliveryName: createdPayment.deliveryName ?? null,
          note: createdPayment.note ?? null,
          createdAt: createdPayment.createdAt,
          installmentId: inst.id,
          installment: {
            id: inst.id,
            stufName: inst.stufName,
            remainingAmount: updatedInstallment.remainingAmount,
            client: inst.client,
          },
        },
        installment: updatedInstallment,
      })
    }

    // 2) Existing flow: update an existing DailyPays record
    if (!OBJECT_ID_REGEX.test(paymentId)) {
      return NextResponse.json(
        { ok: false, error: 'معرّف الدفعة غير صالح.' },
        { status: 400 }
      )
    }

    const newAmountPaid = Math.round(Number(body?.newAmountPaid))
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