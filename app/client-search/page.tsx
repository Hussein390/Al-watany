'use client'

import React, { useMemo, useState } from 'react'
import { Lookup_Client_By_Phone } from '@/backend/delivery'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

interface PayEntry {
  id: string
  amountPaid: number
  deliveryName?: string | null
  note?: string | null
  createdAt: string | Date
}

interface LookupInstallment {
  id: string
  stufName: string
  principalAmount: number
  profitAmount: number
  currentAmount: number
  dailyAmount: number
  remainingAmount: number
  status: string
  createdAt: string | Date
  dailyPays: PayEntry[]
}

interface LookupClient {
  id: string
  clientName: string
  phone?: string | null
  address?: string | null
  createdAt: string | Date
  installments: LookupInstallment[]
}

function parseSafeDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

function toDayKey(value: string | Date | null | undefined): string {
  const d = parseSafeDate(value)
  if (!d) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatDayLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number)
  if (!y || !m || !d) return dayKey
  const date = new Date(y, m - 1, d)
  if (Number.isNaN(date.getTime())) return dayKey
  return date.toLocaleDateString('ar-IQ', {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function buildDayBreakdown(installment: LookupInstallment) {
  const paidByDay: Record<string, number> = {}
  for (const pay of installment.dailyPays || []) {
    const key = toDayKey(pay.createdAt)
    if (!key) continue
    paidByDay[key] = (paidByDay[key] || 0) + (Number(pay.amountPaid) || 0)
  }

  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const parsedStart = parseSafeDate(installment.createdAt)
  const rawStartDay = parsedStart
    ? new Date(parsedStart.getFullYear(), parsedStart.getMonth(), parsedStart.getDate())
    : today

  // Start counting from the day AFTER installment creation
  const nextDayAfterStart = new Date(
    rawStartDay.getFullYear(),
    rawStartDay.getMonth(),
    rawStartDay.getDate() + 1
  )

  const clampedStart = nextDayAfterStart > today ? today : nextDayAfterStart

  // Show up to the latest 60 days from the next day after start through today
  const maxLookback = new Date(today)
  maxLookback.setDate(today.getDate() - 59)
  const effectiveStart = clampedStart > maxLookback ? clampedStart : maxLookback

  const days: {
    dayKey: string
    label: string
    paidAmount: number
    isPaid: boolean
  }[] = []

  const cursor = new Date(today)
  let safetyCounter = 0

  while (nextDayAfterStart <= today && cursor >= effectiveStart && safetyCounter < 90) {
    const key = toDayKey(cursor)
    const paidAmount = paidByDay[key] || 0
    days.push({
      dayKey: key,
      label: formatDayLabel(key),
      paidAmount,
      isPaid: paidAmount > 0,
    })
    cursor.setDate(cursor.getDate() - 1)
    safetyCounter += 1
  }

  const paidDaysCount = days.filter((d) => d.isPaid).length
  const unpaidDaysCount = days.filter((d) => !d.isPaid).length

  return { days, paidDaysCount, unpaidDaysCount }
}

export default function ClientPaymentLookup() {
  const [phoneInput, setPhoneInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [clients, setClients] = useState<LookupClient[]>([])
  const [selectedClientId, setSelectedClientId] = useState<string>('')
  const [dayFilter, setDayFilter] = useState<'ALL' | 'PAID' | 'UNPAID'>('ALL')

  const handleSearch = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrorMsg(null)
    setClients([])
    setSelectedClientId('')

    const trimmed = phoneInput.trim()
    if (!trimmed) {
      setErrorMsg('يرجى إدخال رقم الهاتف للبحث.')
      return
    }

    if (typeof Lookup_Client_By_Phone !== 'function') {
      setErrorMsg('دالة البحث غير متوفرة حالياً، تأكد من تصدير Lookup_Client_By_Phone كـ async function.')
      return
    }

    setLoading(true)
    try {
      const res = await Lookup_Client_By_Phone(trimmed)
      if (!res || !res.ok) {
        setErrorMsg(res?.error || 'لم يتم العثور على بيانات.')
        return
      }

      const loadedClients = (res.clients ?? []) as LookupClient[]
      setClients(loadedClients)
      if (loadedClients.length > 0) {
        setSelectedClientId(loadedClients[0].id)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setErrorMsg('حدث خطأ أثناء البحث: ' + msg)
    } finally {
      setLoading(false)
    }
  }

  const activeClient = useMemo(() => {
    if (clients.length === 0) return null
    return clients.find((c) => c.id === selectedClientId) ?? clients[0]
  }, [clients, selectedClientId])

  return (
    <div
      dir="rtl"
      className="max-w-xl w-full mx-auto mt-8 px-4 pb-12 text-right space-y-5"
    >
      <div className="p-6 bg-white shadow-md rounded-2xl border space-y-4">
        <div>
          <h1 className="text-xl font-bold text-blue-800">
            الاستعلام عن الأقساط والدفعات اليومية
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            أدخل رقم هاتفك لمعرفة تفاصيل أقساطك والأيام التي دفعت فيها والأيام التي لم تدفع فيها.
          </p>
        </div>

        <form onSubmit={handleSearch} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="clientPhoneLookup">رقم الهاتف</Label>
            <input
              id="clientPhoneLookup"
              type="tel"
              dir="ltr"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="07700000000"
              className="w-full pbg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3 focus:outline-none focus:ring-2 focus:ring-sky-400"
              required
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            {loading ? 'جاري البحث...' : 'عرض معلوماتي'}
          </Button>
        </form>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {errorMsg}
          </div>
        )}
      </div>

      {clients.length > 1 && (
        <div className="p-4 bg-white shadow-sm rounded-2xl border space-y-1.5">
          <Label htmlFor="selectMatchedClient">اختر الحساب المطابق</Label>
          <select
            id="selectMatchedClient"
            value={selectedClientId}
            onChange={(e) => setSelectedClientId(e.target.value)}
            className="w-full p-2 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id} className="bg-sky-50 text-black font-bold">
                {c.clientName} {c.phone ? `(${c.phone})` : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {activeClient && (
        <div className="space-y-4">
          {/* معلومات العميل */}
          <div className="p-5 bg-white shadow-md rounded-2xl border space-y-2">
            <h2 className="text-lg font-bold text-blue-700">معلومات العميل</h2>
            <div className="text-sm text-slate-700 space-y-1">
              <p>
                الاسم: <strong>{activeClient.clientName}</strong>
              </p>
              {activeClient.phone && (
                <p>
                  رقم الهاتف: <strong dir="ltr">{activeClient.phone}</strong>
                </p>
              )}
              {activeClient.address && (
                <p>
                  العنوان: <strong>{activeClient.address}</strong>
                </p>
              )}
            </div>
          </div>

          {/* فلتر عرض الأيام */}
          <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-xl border">
            <button
              type="button"
              onClick={() => setDayFilter('ALL')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${dayFilter === 'ALL' ? 'bg-blue-600 text-white' : 'text-slate-700'
                }`}
            >
              كل الأيام
            </button>
            <button
              type="button"
              onClick={() => setDayFilter('PAID')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${dayFilter === 'PAID' ? 'bg-emerald-600 text-white' : 'text-slate-700'
                }`}
            >
              أيام تم الدفع فيها
            </button>
            <button
              type="button"
              onClick={() => setDayFilter('UNPAID')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${dayFilter === 'UNPAID' ? 'bg-rose-600 text-white' : 'text-slate-700'
                }`}
            >
              أيام لم يتم الدفع فيها
            </button>
          </div>

          {/* الأقساط وسجل الأيام لكل قسط */}
          {activeClient.installments.length === 0 ? (
            <div className="p-5 bg-white rounded-2xl border text-center text-sm text-slate-500">
              لا توجد أقساط مسجلة لهذا العميل حالياً.
            </div>
          ) : (
            activeClient.installments.map((inst) => {
              const total =
                Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
              const { days, paidDaysCount, unpaidDaysCount } = buildDayBreakdown(inst)
              const visibleDays = days.filter((d) => {
                if (dayFilter === 'PAID') return d.isPaid
                if (dayFilter === 'UNPAID') return !d.isPaid
                return true
              })

              return (
                <div
                  key={inst.id}
                  className="p-5 bg-white shadow-md rounded-2xl border space-y-4"
                >
                  <div className="flex items-center justify-between border-b pb-3">
                    <div>
                      <h3 className="font-bold text-base text-slate-900">
                        {inst.stufName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        القسط اليومي:{' '}
                        {Number(inst.dailyAmount || 0).toLocaleString('en-US')}
                      </p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                      {inst.status === 'COMPLETED' ? 'مكتمل' : 'مستمر'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center text-xs bg-slate-50 p-3 rounded-xl border">
                    <div>
                      <p className="text-slate-500">الإجمالي</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        {total.toLocaleString('en-US')}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">المدفوع</p>
                      <p className="font-bold text-emerald-700 mt-0.5">
                        {Number(inst.currentAmount || 0).toLocaleString('en-US')}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">المتبقي</p>
                      <p className="font-bold text-rose-700 mt-0.5">
                        {Number(inst.remainingAmount || 0).toLocaleString('en-US')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs px-1">
                    <span className="text-emerald-700 font-bold">
                      أيام مدفوعة: {paidDaysCount.toLocaleString('en-US')}
                    </span>
                    <span className="text-rose-700 font-bold">
                      أيام غير مدفوعة: {unpaidDaysCount.toLocaleString('en-US')}
                    </span>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {visibleDays.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-3">
                        لا توجد أيام ضمن هذا الفلتر.
                      </p>
                    ) : (
                      visibleDays.map((day) => (
                        <div
                          key={day.dayKey}
                          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs ${day.isPaid
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                            : 'bg-rose-50/60 border-rose-200 text-rose-950'
                            }`}
                        >
                          <div>
                            <p className="font-bold">{day.label}</p>
                            <p className="text-[11px] opacity-80">
                              {day.isPaid ? 'تم الدفع' : 'لم يتم الدفع'}
                            </p>
                          </div>
                          <div className="font-bold">
                            {day.isPaid
                              ? `+${day.paidAmount.toLocaleString('en-US')}`
                              : '—'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}