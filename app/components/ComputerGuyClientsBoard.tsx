'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Get_Environment_Overview } from '@/backend/delivery'
import { DataPhones } from './DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import DailyMonthlyReport, {
  type DailyMonthlyReportMode,
} from './DailyMonthlyPdfReport'

interface DailyPayEntry {
  id: string
  amountPaid: number
  deliveryName?: string | null
  note?: string | null
  createdAt: string | Date
}

interface ClientInstallmentDetail {
  id: string
  stufName: string
  proposalImage?: string | null
  isReceived?: boolean
  principalAmount: number
  profitAmount: number
  currentAmount: number
  dailyAmount: number
  remainingAmount: number
  status: string
  createdAt: string | Date
  dailyPays?: DailyPayEntry[]
  user: {
    id: string,
    name: string
  }
}

interface ComputerGuyClient {
  id: string
  clientName: string
  clientImage?: string | null
  IDFrontImage?: string | null
  IDBackImage?: string | null
  phone?: string | null
  address?: string | null
  latitude?: number | null
  longitude?: number | null
  createdAt: string | Date
  installments: ClientInstallmentDetail[]
}

interface ComputerGuyClientsBoardProps {
  environmentId?: string
}

interface DayTimelineRow {
  dayKey: string
  label: string
  isPaid: boolean
  totalPaidForDay: number
  payments: DailyPayEntry[]
}

interface LightboxPhoto {
  url: string
  title: string
  subtitle?: string | null
}

function normalizeDigits(raw: string): string {
  const arabicMap: Record<string, string> = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
  }
  return raw
    .replace(/[٠-٩]/g, (d) => arabicMap[d] ?? d)
    .replace(/\D/g, '')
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

function formatDateTime(value: string | Date | null | undefined): string {
  const d = parseSafeDate(value)
  if (!d) return '—'
  return d.toLocaleString('ar-IQ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getInstallmentDaysInfo(inst: ClientInstallmentDetail) {
  const pays = inst.dailyPays ?? []

  const paymentsByDay = new Map<string, DailyPayEntry[]>()
  for (const pay of pays) {
    const key = toDayKey(pay.createdAt)
    if (!key) continue
    const list = paymentsByDay.get(key) ?? []
    list.push(pay)
    paymentsByDay.set(key, list)
  }

  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const parsedStart = parseSafeDate(inst.createdAt)
  const rawStartDay = parsedStart
    ? new Date(parsedStart.getFullYear(), parsedStart.getMonth(), parsedStart.getDate())
    : today

  // Start counting from the day AFTER the installment was created
  const nextDayAfterStart = new Date(
    rawStartDay.getFullYear(),
    rawStartDay.getMonth(),
    rawStartDay.getDate() + 1
  )

  // If created today or in the future, there is no completed "next day" yet
  const clampedStart = nextDayAfterStart > today ? today : nextDayAfterStart

  const lookbackStart = new Date(today)
  lookbackStart.setDate(today.getDate() - 59)
  const effectiveStart = clampedStart > lookbackStart ? clampedStart : lookbackStart

  const timeline: DayTimelineRow[] = []
  const cursor = new Date(today)
  let guard = 0

  while (nextDayAfterStart <= today && cursor >= effectiveStart && guard < 90) {
    const key = toDayKey(cursor)
    const dayPayments = paymentsByDay.get(key) ?? []
    const isPaid = dayPayments.length > 0
    const totalPaidForDay = dayPayments.reduce(
      (sum, p) => sum + (Number(p.amountPaid) || 0),
      0
    )

    timeline.push({
      dayKey: key,
      label: formatDayLabel(key),
      isPaid,
      totalPaidForDay,
      payments: dayPayments,
    })

    cursor.setDate(cursor.getDate() - 1)
    guard += 1
  }

  const paidDaysCount = timeline.filter((d) => d.isPaid).length
  const unpaidDaysCount = timeline.filter((d) => !d.isPaid).length

  return {
    timeline,
    paidDaysCount,
    unpaidDaysCount,
    pays,
  }
}

function getClientSummary(client: ComputerGuyClient) {
  let totalTaken = 0
  let totalPaid = 0
  let totalUnpaid = 0
  let totalProfit = 0
  let totalPaidDays = 0
  let totalUnpaidDays = 0
  let totalPrincipal = 0

  const itemsTaken: string[] = []

  for (const inst of client.installments ?? []) {
    const profit = Number(inst.profitAmount || 0)
    const principalAmount = Number(inst.principalAmount || 0)
    const contractTotal = Number(inst.principalAmount || 0) + profit
    const paid = Number(inst.currentAmount || 0)
    const remaining = Math.max(
      0,
      inst.remainingAmount !== undefined && inst.remainingAmount !== null
        ? Number(inst.remainingAmount)
        : contractTotal - paid
    )

    totalTaken += contractTotal
    totalPaid += paid
    totalUnpaid += remaining
    totalProfit += profit
    totalPrincipal += principalAmount
    if (inst.stufName) itemsTaken.push(inst.stufName)

    const dayInfo = getInstallmentDaysInfo(inst)
    totalPaidDays += dayInfo.paidDaysCount
    totalUnpaidDays += dayInfo.unpaidDaysCount
  }

  return {
    totalTaken,
    totalPaid,
    totalUnpaid,
    totalProfit,
    totalPaidDays,
    totalUnpaidDays,
    totalPrincipal,
    itemsTaken,
  }
}

export default function ComputerGuyClientsBoard({
  environmentId,
}: ComputerGuyClientsBoardProps) {
  const { showAlert } = DataPhones()
  const didInitialFetchRef = useRef(false)

  const [clients, setClients] = useState<ComputerGuyClient[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'WITH_DEBT' | 'SETTLED'>('ALL')
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null)
  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string>('')
  const [modalDayFilter, setModalDayFilter] = useState<'ALL' | 'PAID' | 'UNPAID'>('ALL')
  const [lightboxPhoto, setLightboxPhoto] = useState<LightboxPhoto | null>(null)

  const [reportModalOpen, setReportModalOpen] = useState<boolean>(false)
  const [reportInitialMode, setReportInitialMode] =
    useState<DailyMonthlyReportMode>('ALL_PREVIOUS_MONTHS')
  const [reportInitialClientId, setReportInitialClientId] = useState<string>('')

  const loadOverview = useCallback(async () => {
    const envId = environmentId?.trim() || localStorage.getItem('envId') || ''
    if (!envId) {
      showAlert('لم يتم العثور على بيئة العمل', false)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const res = await Get_Environment_Overview(envId)
      if (!res.ok) {
        showAlert(res.error || 'فشل جلب بيانات العملاء', false)
        return
      }
      setClients((res.clients ?? []) as ComputerGuyClient[])
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء جلب البيانات -- ' + msg, false)
    } finally {
      setLoading(false)
    }
  }, [environmentId, showAlert])

  useEffect(() => {
    if (didInitialFetchRef.current) return
    didInitialFetchRef.current = true
    void loadOverview()
  }, [loadOverview])

  useEffect(() => {
    if (!lightboxPhoto) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxPhoto(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxPhoto])

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const qDigits = normalizeDigits(q)

    return clients.filter((c) => {
      const summary = getClientSummary(c)

      if (statusFilter === 'WITH_DEBT' && summary.totalUnpaid <= 0) {
        return false
      }
      if (statusFilter === 'SETTLED' && summary.totalUnpaid > 0) {
        return false
      }

      if (!q) return true

      const nameMatch = (c.clientName || '').toLowerCase().includes(q)
      const phoneTextMatch = (c.phone || '').toLowerCase().includes(q)
      const phoneDigitMatch =
        qDigits.length > 0 && normalizeDigits(c.phone || '').includes(qDigits)
      const itemMatch = summary.itemsTaken.some((item) =>
        item.toLowerCase().includes(q)
      )

      return nameMatch || phoneTextMatch || phoneDigitMatch || itemMatch
    })
  }, [clients, searchQuery, statusFilter])

  const boardTotals = useMemo(() => {
    return filteredClients.reduce(
      (acc, client) => {
        const s = getClientSummary(client)
        acc.taken += s.totalTaken
        acc.paid += s.totalPaid
        acc.unpaid += s.totalUnpaid
        acc.profit += s.totalProfit
        acc.principal += s.totalPrincipal
        return acc
      },
      { taken: 0, paid: 0, unpaid: 0, profit: 0, principal: 0 }
    )
  }, [filteredClients])

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId]
  )

  useEffect(() => {
    if (!selectedClient) {
      setSelectedInstallmentId('')
      return
    }
    const list = selectedClient.installments ?? []
    if (list.length === 0) {
      setSelectedInstallmentId('')
      return
    }
    setSelectedInstallmentId((prev) =>
      prev && list.some((i) => i.id === prev) ? prev : list[0].id
    )
  }, [selectedClient])

  const activeModalInstallment = useMemo(() => {
    if (!selectedClient || !selectedClient.installments?.length) return null
    return (
      selectedClient.installments.find((i) => i.id === selectedInstallmentId) ??
      selectedClient.installments[0]
    )
  }, [selectedClient, selectedInstallmentId])

  const proposalPhotosForClient = useMemo(() => {
    if (!selectedClient) return []
    return (selectedClient.installments ?? [])
      .filter((inst) => Boolean(inst.proposalImage))
      .map((inst) => ({
        id: inst.id,
        url: inst.proposalImage!,
        stufName: inst.stufName,
      }))
  }, [selectedClient])

  const handleOpenClientModal = (client: ComputerGuyClient) => {
    setModalDayFilter('ALL')
    setSelectedClientId(client.id)
    setSelectedInstallmentId(client.installments?.[0]?.id ?? '')
  }

  const openReport = (
    mode: DailyMonthlyReportMode,
    e?: React.MouseEvent,
    clientId?: string
  ) => {
    e?.stopPropagation()
    setReportInitialMode(mode)
    setReportInitialClientId(clientId || clients[0]?.id || '')
    setReportModalOpen(true)
  }

  const openLightbox = (
    e: React.MouseEvent,
    url: string | null | undefined,
    title: string,
    subtitle?: string | null
  ) => {
    e.stopPropagation()
    if (!url) return
    setLightboxPhoto({ url, title, subtitle })
  }

  // lock profit
  const [profitUnlocked, setProfitUnlocked] = useState<boolean>(false)
  const [showProfitPrompt, setShowProfitPrompt] = useState<boolean>(false)
  const [profitCodeInput, setProfitCodeInput] = useState<string>('')
  const [profitCodeError, setProfitCodeError] = useState<string>('')

  useEffect(() => {
    if (!profitUnlocked) return
    const timer = window.setTimeout(() => {
      setProfitUnlocked(false)
      setShowProfitPrompt(false)
      setProfitCodeInput('')
      setProfitCodeError('')
    }, 30_000)
    return () => window.clearTimeout(timer)
  }, [profitUnlocked])

  return (
    <div dir="rtl" className="max-w-6xl w-full mx-auto px-4 py-6 text-right space-y-6">
      {/* Header & Actions */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            لوحة تحكم العملاء والأقساط (إدارة كاملة)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            اضغط على صورة العميل لعرضها كاملة، أو اضغط على البطاقة لفتح تفاصيل الأقساط والهويات والمقترحات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={(e) => openReport('ALL_PREVIOUS_MONTHS', e)}
            className="cursor-pointer font-bold bg-slate-600 hover:bg-slate-700 text-white"
          >
            تقارير (PDF)
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="cursor-pointer bg-slate-50 border hover:text-blue-300 hover:ease-in-out rounded-2xl font-medium border-blue-200 shadow-md"
          >
            {loading ? 'جاري التحديث...' : 'تحديث البيانات'}
          </Button>
        </div>
      </div>



      {/* Overall Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 print:hidden">
        <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3">
          <p className="text-xs text-slate-500 border-b-1 border-slate-200 pb-2">عدد العملاء</p>
          <p className="text-lg font-bold text-slate-900 mt-1">
            {filteredClients.length.toLocaleString('en-US')}
          </p>
        </div>

        <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3">
          <p className="text-xs text-slate-500 border-b-1 border-slate-200 pb-2">الكلي</p>
          <p className="text-lg font-bold text-blue-700 mt-1">
            {boardTotals.taken.toLocaleString('en-US')}
          </p>
        </div>
        <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3">
          <p className="text-xs text-slate-500 border-b-1 border-slate-200 pb-2">إجمالي المدفوع</p>
          <p className="text-lg font-bold text-emerald-700 mt-1">
            {boardTotals.paid.toLocaleString('en-US')}
          </p>
        </div>
        <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3">
          <p className="text-xs text-slate-500 border-b-1 border-slate-200 pb-2">إجمالي المتبقي</p>
          <p className="text-lg font-bold text-rose-700 mt-1">
            {boardTotals.unpaid.toLocaleString('en-US')}
          </p>
        </div>

        <div
          className={
            profitUnlocked
              ? 'bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3 transition-colors'
              : 'profit-wave-locked border border-fuchsia-300/80 rounded-2xl font-medium shadow-md p-3 text-white relative overflow-hidden'
          }
        >
          <div
            className={`flex items-center justify-between gap-2 border-b pb-2 ${profitUnlocked ? 'border-slate-200' : 'border-white/30'
              }`}
          >
            <p className={`text-xs font-bold ${profitUnlocked ? 'text-slate-500' : 'text-white'}`}>
              إجمالي المأمول
            </p>

            {profitUnlocked ? (
              <button
                type="button"
                onClick={() => {
                  setProfitUnlocked(false)
                  setShowProfitPrompt(false)
                  setProfitCodeInput('')
                  setProfitCodeError('')
                }}
                className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 cursor-pointer"
              >
                إخفاء
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowProfitPrompt((prev) => !prev)
                  setProfitCodeError('')
                }}
                className="text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-black/30 hover:bg-black/45 text-white border border-white/40 cursor-pointer"
              >
                {showProfitPrompt ? 'إلغاء' : 'الرمز'}
              </button>
            )}
          </div>

          {profitUnlocked ? (
            <p className="text-lg font-bold text-green-700 mt-1">
              {boardTotals.profit.toLocaleString('en-US')}
            </p>
          ) : (
            <div className="mt-1.5 space-y-1.5 relative z-10">
              <p className="text-lg font-black tracking-[0.3em] text-white/95">••••••</p>

              {showProfitPrompt && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="password"
                    name="profit_pin_guard"
                    autoComplete="new-password"
                    data-lpignore="true"
                    inputMode="numeric"
                    value={profitCodeInput}
                    onChange={(e) => {
                      setProfitCodeInput(e.target.value)
                      if (profitCodeError) setProfitCodeError('')
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        if (profitCodeInput.trim() === '2026') {
                          setProfitUnlocked(true)
                          setShowProfitPrompt(false)
                          setProfitCodeInput('')
                          setProfitCodeError('')
                        } else {
                          setProfitCodeError('رمز غير صحيح')
                        }
                      }
                    }}
                    placeholder="الرمز"
                    className="w-full px-2 py-1 rounded-lg bg-black/35 text-white placeholder:text-white/75 border border-white/50 text-xs font-bold focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (profitCodeInput.trim() === '2026') {
                        setProfitUnlocked(true)
                        setShowProfitPrompt(false)
                        setProfitCodeInput('')
                        setProfitCodeError('')
                      } else {
                        setProfitCodeError('رمز غير صحيح')
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white text-slate-900 text-xs font-extrabold shrink-0 cursor-pointer"
                  >
                    فتح
                  </button>
                </div>
              )}

              {profitCodeError && (
                <p className="text-[11px] font-bold text-yellow-100">{profitCodeError}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="bg-slate-50  border rounded-2xl font-medium border-blue-200 shadow-md p-4 grid grid-cols-1 md:grid-cols-3 gap-3 items-end print:hidden">
        <div className="md:col-span-2 space-y-1">
          <Label htmlFor="boardSearch">بحث فوري (الاسم، الهاتف، أو المادة)</Label>
          <input
            id="boardSearch"
            type="text"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="اكتب للبحث الفوري..."
            className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="boardStatusFilter">حالة الحساب</Label>
          <select
            id="boardStatusFilter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'WITH_DEBT' | 'SETTLED')
            }
            className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
          >
            <option value="ALL" className="bg-sky-50 text-black font-bold">
              جميع العملاء
            </option>
            <option value="WITH_DEBT" className="bg-sky-50 text-black font-bold">
              عليهم مبالغ متبقية
            </option>
            <option value="SETTLED" className="bg-sky-50 text-black font-bold">
              خالصون / بدون متبقي
            </option>
          </select>
        </div>
      </div>
      {/* Client Cards Grid */}
      {loading && clients.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border text-center text-sm text-slate-500 print:hidden">
          جاري تحميل بطاقات العملاء...
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border text-center text-sm text-slate-500 print:hidden">
          لا توجد بطاقات عملاء مطابقة للبحث.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 print:hidden">
          {filteredClients.map((client) => {
            const summary = getClientSummary(client)

            return (
              <div
                key={client.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenClientModal(client)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    handleOpenClientModal(client)
                  }
                }}
                className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-4 hover:border-blue-500  hover:shadow-md transition  cursor-pointer flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start gap-3">
                  {client.clientImage ? (
                    <button
                      type="button"
                      onClick={(e) =>
                        openLightbox(
                          e,
                          client.clientImage,
                          client.clientName,
                          client.phone
                        )
                      }
                      title="اضغط لعرض الصورة كاملة"
                      className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 hover:ring-2 hover:ring-blue-500 shrink-0 cursor-zoom-in"
                    >
                      <img
                        src={client.clientImage}
                        alt={client.clientName}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-sky-100 text-sky-900 font-bold flex items-center justify-center text-lg shrink-0 border border-sky-200">
                      {client.clientName.slice(0, 1)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <h2 className="font-bold text-base text-slate-900 truncate">
                      {client.clientName}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5" dir="ltr">
                      {client.phone || 'بدون رقم هاتف'}
                    </p>
                    {client.address && (
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {client.address}
                      </p>
                    )}
                  </div>
                </div>

                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-300  text-xs space-y-1">
                  <p className="text-slate-500 font-semibold">ما أخذوه (المواد / الأقساط):</p>
                  {summary.itemsTaken.length > 0 ? (
                    <p className="font-bold text-slate-800 line-clamp-2 border border-slate-200  w-fit rounded-2xl p-2">
                      {summary.itemsTaken.join('، ')}
                    </p>
                  ) : (
                    <p className="text-slate-400">لا توجد مواد مسجلة</p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 rounded-xl bg-blue-50/70 border border-blue-100">
                    <p className="text-slate-500">الكلي</p>
                    <p className="font-bold text-blue-900 mt-0.5">
                      {summary.totalTaken.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50/80 border border-emerald-200">
                    <p className="text-slate-500">الواصل</p>
                    <p className="font-bold text-emerald-800 mt-0.5">
                      {summary.totalPaid.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-50/80 border border-rose-200">
                    <p className="text-slate-500">الباقي </p>
                    <p className="font-bold text-rose-800 mt-0.5">
                      {summary.totalUnpaid.toLocaleString('en-US')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-slate-100">
                  <span className="font-bold text-emerald-700">
                    مدفوعة: {summary.totalPaidDays.toLocaleString('en-US')}
                  </span>
                  <span className="font-bold text-rose-700">
                    غير مدفوعة: {summary.totalUnpaidDays.toLocaleString('en-US')}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => openReport('SINGLE_CLIENT', e, client.id)}
                    className="font-bold text-blue-700 hover:underline cursor-pointer"
                  >
                    PDF شهري
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Selected Client Full Information Modal */}
      {selectedClient && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:hidden"
          onClick={() => setSelectedClientId(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-y-auto p-6 space-y-5 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b pb-4">
              <div className="flex items-center gap-3">
                {selectedClient.clientImage ? (
                  <button
                    type="button"
                    onClick={(e) =>
                      openLightbox(
                        e,
                        selectedClient.clientImage,
                        selectedClient.clientName,
                        selectedClient.phone
                      )
                    }
                    title="اضغط لعرض الصورة كاملة"
                    className="w-16 h-16 rounded-xl overflow-hidden border hover:ring-2 hover:ring-blue-500 shrink-0 cursor-zoom-in"
                  >
                    <img
                      src={selectedClient.clientImage}
                      alt={selectedClient.clientName}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-sky-100 text-sky-900 font-bold flex items-center justify-center text-xl shrink-0">
                    {selectedClient.clientName.slice(0, 1)}
                  </div>
                )}
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {selectedClient.clientName}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5" dir="ltr">
                    {selectedClient.phone || 'بدون رقم هاتف'}
                  </p>
                  {selectedClient.address && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      العنوان: {selectedClient.address}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={(e) => openReport('SINGLE_CLIENT', e, selectedClient.id)}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                >
                  تحميل PDF (حالي / سابق)
                </Button>
                <button
                  type="button"
                  onClick={() => setSelectedClientId(null)}
                  className="text-sm font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  إغلاق ✕
                </button>
              </div>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                صور الهوية (الوجه والخلف) وصور المقترحات
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white p-2.5 rounded-xl border space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">صورة الهوية (الوجه الأمامي)</p>
                  {selectedClient.IDFrontImage ? (
                    <button
                      type="button"
                      onClick={(e) =>
                        openLightbox(
                          e,
                          selectedClient.IDFrontImage,
                          `${selectedClient.clientName} — الهوية (الوجه)`,
                          selectedClient.phone
                        )
                      }
                      className="w-full h-36 rounded-lg overflow-hidden border hover:ring-2 hover:ring-blue-500 cursor-zoom-in block"
                    >
                      <img
                        src={selectedClient.IDFrontImage}
                        alt="الهوية الوجه الأمامي"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="h-36 rounded-lg bg-slate-100 border border-dashed flex items-center justify-center text-xs text-slate-400">
                      لا توجد صورة للوجه الأمامي
                    </div>
                  )}
                </div>

                <div className="bg-white p-2.5 rounded-xl border space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">صورة الهوية (الوجه الخلفي)</p>
                  {selectedClient.IDBackImage ? (
                    <button
                      type="button"
                      onClick={(e) =>
                        openLightbox(
                          e,
                          selectedClient.IDBackImage,
                          `${selectedClient.clientName} — الهوية (الظهر)`,
                          selectedClient.phone
                        )
                      }
                      className="w-full h-36 rounded-lg overflow-hidden border hover:ring-2 hover:ring-blue-500 cursor-zoom-in block"
                    >
                      <img
                        src={selectedClient.IDBackImage}
                        alt="الهوية الوجه الخلفي"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="h-36 rounded-lg bg-slate-100 border border-dashed flex items-center justify-center text-xs text-slate-400">
                      لا توجد صورة للوجه الخلفي
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <p className="text-xs font-bold text-slate-700">
                  صور المقترحات ({proposalPhotosForClient.length.toLocaleString('en-US')})
                </p>
                {proposalPhotosForClient.length === 0 ? (
                  <div className="p-3 rounded-xl bg-white border border-dashed text-xs text-slate-400 text-center">
                    لا توجد صور مقترحات مرفقة لهذا العميل.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {proposalPhotosForClient.map((prop) => (
                      <div
                        key={prop.id}
                        className="bg-white p-2.5 rounded-xl border space-y-1.5"
                      >
                        <p className="text-xs font-bold text-slate-800 truncate">
                          مقترح: {prop.stufName}
                        </p>
                        <button
                          type="button"
                          onClick={(e) =>
                            openLightbox(
                              e,
                              prop.url,
                              `${selectedClient.clientName} — مقترح: ${prop.stufName}`,
                              selectedClient.phone
                            )
                          }
                          className="w-full h-36 rounded-lg overflow-hidden border hover:ring-2 hover:ring-blue-500 cursor-zoom-in block"
                        >
                          <img
                            src={prop.url}
                            alt={`مقترح ${prop.stufName}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {selectedClient.installments.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">
                لا توجد أقساط مسجلة لهذا العميل.
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="modalInstallmentSelect">
                    اختر القسط / المادة لعرض تفاصيل الدفع (
                    {selectedClient.installments.length.toLocaleString('en-US')})
                  </Label>
                  <select
                    id="modalInstallmentSelect"
                    value={activeModalInstallment?.id || ''}
                    onChange={(e) => setSelectedInstallmentId(e.target.value)}
                    className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
                  >
                    {selectedClient.installments.map((inst, index) => {
                      const total =
                        Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
                      const rem = Math.max(
                        0,
                        inst.remainingAmount !== undefined && inst.remainingAmount !== null
                          ? Number(inst.remainingAmount)
                          : total - Number(inst.currentAmount || 0)
                      )

                      return (
                        <option
                          key={inst.id}
                          value={inst.id}
                          className="bg-sky-50 text-black font-bold"
                        >
                          {index + 1}. {inst.stufName} — المتبقي:{' '}
                          {rem.toLocaleString('en-US')}
                        </option>
                      )
                    })}
                  </select>
                </div>

                <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-xl border">
                  <button
                    type="button"
                    onClick={() => setModalDayFilter('ALL')}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${modalDayFilter === 'ALL'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700'
                      }`}
                  >
                    كل الأيام
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalDayFilter('PAID')}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${modalDayFilter === 'PAID'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700'
                      }`}
                  >
                    أيام مدفوعة
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalDayFilter('UNPAID')}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${modalDayFilter === 'UNPAID'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-700'
                      }`}
                  >
                    أيام غير مدفوعة
                  </button>
                </div>

                {activeModalInstallment &&
                  (() => {
                    const inst = activeModalInstallment
                    const contractTotal =
                      Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
                    const remaining = Math.max(
                      0,
                      inst.remainingAmount !== undefined &&
                        inst.remainingAmount !== null
                        ? Number(inst.remainingAmount)
                        : contractTotal - Number(inst.currentAmount || 0)
                    )
                    const dayInfo = getInstallmentDaysInfo(inst)
                    const filteredRows = dayInfo.timeline.filter((row) => {
                      if (modalDayFilter === 'PAID') return row.isPaid
                      if (modalDayFilter === 'UNPAID') return !row.isPaid
                      return true
                    })

                    return (
                      <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-base text-slate-900">
                              {inst.stufName}
                            </h3>
                            <p className="text-xs text-slate-500">
                              تاريخ الإضافة: {formatDateTime(inst.createdAt)}
                            </p>
                          </div>
                          <div className="flex gap-x-2 items-center">
                            <span className="text-xs font-bold px-2.5 py-1 rounded-full shadow-xl bg-white border border-slate-200 text-slate-700">
                              <strong className='text-xs text-blue-700 font-bold'>المالك: </strong> {inst.user.name}
                            </span>
                            <span className="text-xs font-bold px-2.5 py-1 rounded-full shadow-xl bg-white border border-slate-200 text-slate-700">
                              <strong className='text-xs text-blue-700 font-bold'>الحاله: </strong> {inst.status === 'COMPLETED' ? 'مكتمل' : 'نشط'}
                            </span>

                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                          <div className="p-2.5 rounded-xl bg-white border">
                            <p className="text-slate-500">إجمالي القسط</p>
                            <p className="font-bold text-slate-900 mt-0.5">
                              {contractTotal.toLocaleString('en-US')}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-xl bg-white border">
                            <p className="text-slate-500">القسط اليومي</p>
                            <p className="font-bold text-blue-700 mt-0.5">
                              {Number(inst.dailyAmount || 0).toLocaleString('en-US')}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                            <p className="text-slate-500">المدفوع</p>
                            <p className="font-bold text-emerald-800 mt-0.5">
                              {Number(inst.currentAmount || 0).toLocaleString('en-US')}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                            <p className="text-slate-500">المتبقي</p>
                            <p className="font-bold text-rose-800 mt-0.5">
                              {remaining.toLocaleString('en-US')}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                          {filteredRows.length === 0 ? (
                            <p className="text-xs text-slate-500 text-center py-4">
                              لا توجد أيام مطابقة للفلتر المحدد.
                            </p>
                          ) : (
                            filteredRows.map((row) => (
                              <div
                                key={row.dayKey}
                                className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${row.isPaid
                                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                                  : 'bg-rose-50/70 border-rose-200 text-rose-900'
                                  }`}
                              >
                                <span className="font-bold">{row.label}</span>
                                {row.isPaid ? (
                                  <span className="font-bold text-emerald-800">
                                    مدفوع: {row.totalPaidForDay.toLocaleString('en-US')}
                                  </span>
                                ) : (
                                  <span className="font-bold text-rose-700">
                                    غير مدفوع
                                  </span>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )
                  })()}
              </>
            )}
          </div>
        </div>
      )}

      {/* Monthly PDF Report Modal powered by DailyMonthlyReport */}
      {reportModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:hidden"
          onClick={() => setReportModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <DailyMonthlyReport
              clients={clients}
              initialMode={reportInitialMode}
              initialClientId={reportInitialClientId}
              onClose={() => setReportModalOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 print:hidden"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="bg-slate-950 text-white rounded-2xl border border-slate-800 max-w-3xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-sm font-bold">{lightboxPhoto.title}</h3>
                {lightboxPhoto.subtitle && (
                  <p className="text-xs text-slate-400" dir="ltr">
                    {lightboxPhoto.subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                إغلاق ✕
              </button>
            </div>

            <div className="max-h-[75vh] flex items-center justify-center overflow-hidden rounded-xl bg-black">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}