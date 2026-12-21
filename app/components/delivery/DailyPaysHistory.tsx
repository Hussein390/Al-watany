'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Get_Delivery_Tasks_And_Daily_History } from '@/backend/delivery'
import { DataPhones } from '../DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import type { ClientWithInstallmentsOption } from './dailyCuts'

export interface DailyPayRecord {
  id: string
  amountPaid: number
  deliveryName: string
  note?: string | null
  createdAt: string | Date
  clientId?: string
  clientName?: string
  installmentId?: string
  stufName?: string
  installment?: {
    id: string
    stufName: string
    dailyAmount?: number
    remainingAmount?: number
    client?: {
      id: string
      clientName: string
      phone?: string | null
    } | null
  } | null
}

interface DailyPaysHistoryProps {
  clients?: ClientWithInstallmentsOption[]
  initialPayments?: DailyPayRecord[]
  currentDeliveryName?: string | null
  statusFilter?: 'ALL' | 'RECEIVED' | 'PENDING'
  onRefresh?: () => Promise<void> | void
  onSelectClientForCut?: (clientId: string) => void
}

interface TodayInstallmentTask {
  taskKey: string
  clientId: string
  clientName: string
  clientPhone: string
  installmentId: string
  stufName: string
  dailyAmount: number
  remainingAmount: number
  estimatedDaysLeft: number | null
  paidToday: number
  isReceived: boolean
  coveredUntil: string
  isAdvanceCovered: boolean
  lastNote?: string | null
  lastPaidAt?: string | Date
}

function getPaymentClientId(pay: DailyPayRecord): string | undefined {
  return pay.installment?.client?.id ?? pay.clientId
}

function getPaymentClientName(pay: DailyPayRecord): string {
  return pay.installment?.client?.clientName ?? pay.clientName ?? 'عميل'
}

function getPaymentClientPhone(pay: DailyPayRecord): string {
  return pay.installment?.client?.phone ?? ''
}

function getPaymentInstallmentId(pay: DailyPayRecord): string | undefined {
  return pay.installment?.id ?? pay.installmentId
}

function getPaymentStufName(pay: DailyPayRecord): string {
  return pay.installment?.stufName ?? pay.stufName ?? ''
}

function formatArabicTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('ar-IQ', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function toDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function extractDateFromNote(note?: string | null): string {
  if (!note) return ''
  const match = note.match(/(\d{4}-\d{2}-\d{2})/)
  return match ? match[1] : ''
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

function getPaymentVarianceNotice(
  paidToday: number,
  dailyAmount: number
): { label: string; className: string } | null {
  if (paidToday <= 0 || dailyAmount <= 0) return null
  const diff = paidToday - dailyAmount
  if (diff > 0) {
    return {
      label: `دفع أكثر من المقرر (+${diff.toLocaleString('en-US')})`,
      className: 'bg-sky-100 text-sky-900 border border-sky-200',
    }
  }
  if (diff < 0) {
    return {
      label: `دفع أقل من المقرر (${diff.toLocaleString('en-US')})`,
      className: 'bg-orange-100 text-orange-900 border border-orange-200',
    }
  }
  return null
}

export default function DailyPaysHistory({
  clients = [],
  initialPayments = [],
  currentDeliveryName = null,
  statusFilter: initialStatusFilter = 'ALL',
  onRefresh,
  onSelectClientForCut,
}: DailyPaysHistoryProps) {
  const { showAlert } = DataPhones()

  const [clientList, setClientList] = useState<ClientWithInstallmentsOption[]>(clients)
  const [allPayments, setAllPayments] = useState<DailyPayRecord[]>(initialPayments)
  const [loading, setLoading] = useState<boolean>(
    clients.length === 0 && initialPayments.length === 0
  )

  const [searchQuery, setSearchQuery] = useState<string>('')
  const [selectedClientId, setSelectedClientId] = useState<string>('ALL')
  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RECEIVED' | 'PENDING'>(
    initialStatusFilter
  )
  const [sortBy] = useState<'PRIORITY' | 'NAME'>('PRIORITY')
  const [compactView] = useState<boolean>(false)

  const todayKey = useMemo(() => toDateKey(new Date()), [])

  useEffect(() => {
    if (clients.length > 0) {
      setClientList(clients)
    }
  }, [clients])

  useEffect(() => {
    if (initialPayments.length > 0) {
      setAllPayments(initialPayments)
      setLoading(false)
    }
  }, [initialPayments])

  const loadAllData = useCallback(async () => {
    if (onRefresh) {
      setLoading(true)
      try {
        await onRefresh()
      } finally {
        setLoading(false)
      }
      return
    }

    const envId = localStorage.getItem('envId')
    if (!envId) {
      showAlert('لم يتم العثور على بيئة العمل', false)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const res = await Get_Delivery_Tasks_And_Daily_History(envId)
      if (!res.ok) {
        showAlert(res.error || 'فشل جلب مهام اليوم', false)
        return
      }

      setClientList((res.clients ?? []) as ClientWithInstallmentsOption[])
      setAllPayments((res.payments ?? []) as DailyPayRecord[])
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء جلب البيانات -- ' + message, false)
    } finally {
      setLoading(false)
    }
  }, [onRefresh, showAlert])

  useEffect(() => {
    if (clients.length === 0 && initialPayments.length === 0) {
      void loadAllData()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const deliveryScopedPayments = useMemo(() => {
    const targetDelivery = normalizeText(currentDeliveryName)
    if (!targetDelivery) return allPayments
    return allPayments.filter(
      (pay) => normalizeText(pay.deliveryName) === targetDelivery
    )
  }, [allPayments, currentDeliveryName])

  const todayDeliveryPayments = useMemo(
    () => deliveryScopedPayments.filter((pay) => toDateKey(pay.createdAt) === todayKey),
    [deliveryScopedPayments, todayKey]
  )

  const todayTasks = useMemo<TodayInstallmentTask[]>(() => {
    const paidByInstallment = new Map<
      string,
      { total: number; lastNote?: string | null; lastPaidAt?: string | Date }
    >()

    for (const pay of todayDeliveryPayments) {
      const instId = getPaymentInstallmentId(pay) || pay.id
      const prev = paidByInstallment.get(instId) ?? { total: 0 }
      const amt = Number(pay.amountPaid) || 0
      paidByInstallment.set(instId, {
        total: prev.total + amt,
        lastNote: pay.note ?? prev.lastNote,
        lastPaidAt: pay.createdAt ?? prev.lastPaidAt,
      })
    }

    const futureCoverageByInstallment = new Map<string, string>()
    for (const pay of deliveryScopedPayments) {
      const instId = getPaymentInstallmentId(pay)
      if (!instId) continue
      const key = toDateKey(pay.createdAt)
      const noteDate = extractDateFromNote(pay.note)
      const candidate = noteDate > key ? noteDate : key
      if (candidate > todayKey) {
        const currentMax = futureCoverageByInstallment.get(instId) ?? ''
        if (candidate > currentMax) {
          futureCoverageByInstallment.set(instId, candidate)
        }
      }
    }

    const tasks: TodayInstallmentTask[] = []
    const seenInstallmentIds = new Set<string>()

    for (const client of clientList) {
      for (const inst of client.installments ?? []) {
        const remaining = Number(inst.remainingAmount ?? 0)
        const dailyAmount = Number(inst.dailyAmount ?? 0)
        const paidInfo = paidByInstallment.get(inst.id)
        const paidToday = paidInfo?.total ?? 0
        const isReceived = paidToday > 0

        let coveredUntil = futureCoverageByInstallment.get(inst.id) ?? ''
        for (const pay of inst.dailyPays ?? []) {
          const key = toDateKey(pay.createdAt)
          const noteDate = extractDateFromNote(pay.note)
          const candidate = noteDate > key ? noteDate : key
          if (candidate > todayKey && candidate > coveredUntil) {
            coveredUntil = candidate
          }
        }

        if (remaining <= 0 && !isReceived && !coveredUntil) continue

        seenInstallmentIds.add(inst.id)
        tasks.push({
          taskKey: `${client.id}-${inst.id}`,
          clientId: client.id,
          clientName: client.clientName,
          clientPhone: client.phone ?? '',
          installmentId: inst.id,
          stufName: inst.stufName,
          dailyAmount,
          remainingAmount: remaining,
          estimatedDaysLeft:
            dailyAmount > 0 && remaining > 0
              ? Math.ceil(remaining / dailyAmount)
              : null,
          paidToday,
          isReceived,
          coveredUntil,
          isAdvanceCovered: Boolean(coveredUntil),
          lastNote: paidInfo?.lastNote,
          lastPaidAt: paidInfo?.lastPaidAt,
        })
      }
    }

    for (const pay of todayDeliveryPayments) {
      const instId = getPaymentInstallmentId(pay) || pay.id
      if (seenInstallmentIds.has(instId)) continue
      const paidInfo = paidByInstallment.get(instId)
      const paidToday = paidInfo?.total ?? Number(pay.amountPaid) ?? 0
      const coveredUntil = futureCoverageByInstallment.get(instId) ?? ''
      const dailyAmount = Number(pay.installment?.dailyAmount ?? 0)
      const remaining = Number(pay.installment?.remainingAmount ?? 0)

      tasks.push({
        taskKey: instId,
        clientId: getPaymentClientId(pay) ?? instId,
        clientName: getPaymentClientName(pay),
        clientPhone: getPaymentClientPhone(pay),
        installmentId: instId,
        stufName: getPaymentStufName(pay) || 'قسط',
        dailyAmount,
        remainingAmount: remaining,
        estimatedDaysLeft:
          dailyAmount > 0 && remaining > 0
            ? Math.ceil(remaining / dailyAmount)
            : null,
        paidToday,
        isReceived: paidToday > 0,
        coveredUntil,
        isAdvanceCovered: Boolean(coveredUntil),
        lastNote: paidInfo?.lastNote ?? pay.note,
        lastPaidAt: paidInfo?.lastPaidAt ?? pay.createdAt,
      })
    }

    return tasks
  }, [clientList, deliveryScopedPayments, todayDeliveryPayments, todayKey])

  const currentClient = useMemo(
    () => clientList.find((c) => c.id === selectedClientId) ?? null,
    [clientList, selectedClientId]
  )

  const availableInstallments = useMemo(() => {
    if (currentClient) {
      return (currentClient.installments ?? []).map((inst) => ({
        id: inst.id,
        label: `${inst.stufName} — ${currentClient.clientName}`,
      }))
    }

    return clientList.flatMap((c) =>
      (c.installments ?? []).map((inst) => ({
        id: inst.id,
        label: `${inst.stufName} (${c.clientName})`,
      }))
    )
  }, [clientList, currentClient])

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    const list = todayTasks.filter((task) => {
      if (selectedClientId !== 'ALL' && task.clientId !== selectedClientId) {
        return false
      }

      if (
        selectedInstallmentId !== 'ALL' &&
        task.installmentId !== selectedInstallmentId
      ) {
        return false
      }

      if (statusFilter === 'RECEIVED' && !task.isReceived) {
        return false
      }

      if (statusFilter === 'PENDING' && task.isReceived) {
        return false
      }

      if (q) {
        const matches =
          task.clientName.toLowerCase().includes(q) ||
          task.clientPhone.toLowerCase().includes(q) ||
          task.stufName.toLowerCase().includes(q) ||
          task.coveredUntil.toLowerCase().includes(q) ||
          String(task.paidToday).includes(q) ||
          String(task.dailyAmount).includes(q)

        if (!matches) return false
      }

      return true
    })

    if (sortBy === 'NAME') {
      return [...list].sort((a, b) => a.clientName.localeCompare(b.clientName, 'ar'))
    }

    const rank = (t: TodayInstallmentTask) =>
      !t.isReceived && !t.isAdvanceCovered ? 0 : t.isReceived ? 1 : 2
    return [...list].sort((a, b) => rank(a) - rank(b))
  }, [todayTasks, searchQuery, selectedClientId, selectedInstallmentId, statusFilter, sortBy])

  const receivedCount = useMemo(
    () => todayTasks.filter((t) => t.isReceived).length,
    [todayTasks]
  )

  const pendingCount = useMemo(
    () => todayTasks.filter((t) => !t.isReceived).length,
    [todayTasks]
  )

  const advanceCoveredCount = useMemo(
    () => todayTasks.filter((t) => t.isAdvanceCovered).length,
    [todayTasks]
  )

  const totalCollectedToday = useMemo(
    () => filteredTasks.reduce((sum, item) => sum + item.paidToday, 0),
    [filteredTasks]
  )

  // Count every task's dailyAmount so advance-covered tasks aren't zeroed out in the total
  const totalExpectedToday = useMemo(
    () => filteredTasks.reduce((sum, item) => sum + item.dailyAmount, 0),
    [filteredTasks]
  )

  const remainingRouteCash = useMemo(
    () => Math.max(0, totalExpectedToday - totalCollectedToday),
    [totalExpectedToday, totalCollectedToday]
  )

  const collectionPercent = useMemo(() => {
    if (totalExpectedToday <= 0) return totalCollectedToday > 0 ? 100 : 0
    return Math.min(100, Math.round((totalCollectedToday / totalExpectedToday) * 100))
  }, [totalCollectedToday, totalExpectedToday])

  const resetFilters = () => {
    setSearchQuery('')
    setSelectedClientId('ALL')
    setSelectedInstallmentId('ALL')
    setStatusFilter('ALL')
  }

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedClientId !== 'ALL' ||
    selectedInstallmentId !== 'ALL' ||
    statusFilter !== 'ALL'

  return (
    <div
      dir="rtl"
      className="lg:w-[540px] w-full mx-auto mt-6 p-6 bg-gradient-to-b from-slate-50 to-white border border-slate-200 shadow-lg rounded-3xl text-right space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/80 pb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900">
              مهام اليوم والدفعات المستلمة
            </h2>
            {advanceCoveredCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                {advanceCoveredCount.toLocaleString('en-US')} مغطى مسبقاً
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            يعرض مهام اليوم ({todayKey}) مع حالة التغطية المسبقة للأيام القادمة.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={resetFilters}
              className="text-xs cursor-pointer hover:bg-yellow-200 bg-yellow-50 border-slate-200 rounded-xl"
            >
              مسح الفلاتر
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadAllData()}
            disabled={loading}
            className="text-xs cursor-pointer hover:bg-yellow-200 bg-yellow-50 border-slate-200 rounded-xl"
          >
            {loading ? 'جاري التحديث...' : 'تحديث'}
          </Button>
        </div>
      </div>

      {/* حالة المهام */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-100/90 border border-slate-200 p-1 rounded-2xl text-xs font-bold">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`py-2 px-2 rounded-xl transition cursor-pointer ${statusFilter === 'ALL'
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white'
            }`}
        >
          الكل ({todayTasks.length.toLocaleString('en-US')})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('RECEIVED')}
          className={`py-2 px-2 rounded-xl transition cursor-pointer ${statusFilter === 'RECEIVED'
            ? 'bg-emerald-600 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white'
            }`}
        >
          مستلم ({receivedCount.toLocaleString('en-US')})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('PENDING')}
          className={`py-2 px-2 rounded-xl transition cursor-pointer ${statusFilter === 'PENDING'
            ? 'bg-amber-600 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white'
            }`}
        >
          غير مستلم ({pendingCount.toLocaleString('en-US')})
        </button>
      </div>

      {/* بحث سريع */}
      <div className="space-y-1">
        <Label htmlFor="historySearch">بحث سريع (عميل، هاتف، مادة، تاريخ تغطية)</Label>
        <input
          id="historySearch"
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="اكتب للبحث في مهام اليوم..."
          className="w-full p-2.5 bg-white border border-sky-200 focus:border-blue-500 focus:outline-none rounded-xl text-sm font-medium"
        />
      </div>

      {/* فلاتر المشترك والقسط */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="historyClientSelect">المشترك</Label>
          <select
            id="historyClientSelect"
            value={selectedClientId}
            onChange={(e) => {
              setSelectedClientId(e.target.value)
              setSelectedInstallmentId('ALL')
            }}
            className="w-full p-2.5 bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium"
          >
            <option value="ALL">جميع العملاء</option>
            {clientList.map((c) => (
              <option key={c.id} value={c.id}>
                {c.clientName} {c.phone ? `(${c.phone})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="historyInstallmentSelect">القسط / المادة</Label>
          <select
            id="historyInstallmentSelect"
            value={selectedInstallmentId}
            onChange={(e) => setSelectedInstallmentId(e.target.value)}
            className="w-full p-2.5 bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium"
          >
            <option value="ALL">جميع الأقساط</option>
            {availableInstallments.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ملخص الجولة + نسبة التحصيل */}
      <div className="p-3.5 bg-blue-50/60 border border-blue-200/80 rounded-2xl text-xs space-y-2.5">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-white/90 rounded-xl p-2 border border-blue-100">
            <span className="text-slate-500 block">المطلوب اليوم</span>
            <strong className="text-slate-900 text-sm">
              {totalExpectedToday.toLocaleString('en-US')}
            </strong>
          </div>
          <div className="bg-white/90 rounded-xl p-2 border border-emerald-100">
            <span className="text-slate-500 block">المحصّل</span>
            <strong className="text-emerald-700 text-sm">
              {totalCollectedToday.toLocaleString('en-US')}
            </strong>
          </div>
          <div className="bg-white/90 rounded-xl p-2 border border-amber-100">
            <span className="text-slate-500 block">متبقي الجولة</span>
            <strong className="text-amber-700 text-sm">
              {remainingRouteCash.toLocaleString('en-US')}
            </strong>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <span>
              نسبة التحصيل ({filteredTasks.length.toLocaleString('en-US')} مهمة)
            </span>
            <strong className="text-slate-800">{collectionPercent}%</strong>
          </div>
          <div className="w-full h-2 rounded-full bg-white/90 border border-blue-200/70 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${collectionPercent}%` }}
            />
          </div>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500 py-6 text-center">
          جاري تحميل مهام اليوم...
        </p>
      ) : filteredTasks.length === 0 ? (
        <p className="text-sm text-slate-500 py-6 text-center">
          لا توجد مهام مطابقة لليوم حالياً.
        </p>
      ) : (
        <div className="space-y-2.5 max-h-[430px] overflow-y-auto pr-0.5">
          {filteredTasks.map((task) => {
            const cardStyle = task.isAdvanceCovered
              ? 'border-indigo-200 bg-indigo-50/50'
              : task.isReceived
                ? 'border-emerald-200 bg-emerald-50/50'
                : 'border-slate-200 bg-white'

            const canQuickPay =
              !task.isReceived && !task.isAdvanceCovered && Boolean(onSelectClientForCut)

            const varianceNotice = getPaymentVarianceNotice(
              task.paidToday,
              task.dailyAmount
            )

            return (
              <div
                key={task.taskKey}
                className={`${compactView ? 'p-2.5 space-y-1' : 'p-3.5 space-y-2'} rounded-2xl border transition ${cardStyle}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm text-slate-900">
                      {task.clientName}
                    </span>
                    <span className="text-xs text-slate-600 mr-1.5">
                      — {task.stufName}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {task.isAdvanceCovered && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800">
                        مغطى حتى {task.coveredUntil}
                      </span>
                    )}
                    {task.isReceived ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                        مستلم ({task.paidToday.toLocaleString('en-US')})
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                        غير مستلم
                      </span>
                    )}
                  </div>
                </div>

                {varianceNotice && (
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${varianceNotice.className}`}
                    >
                      {varianceNotice.label}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    اليومي: <strong>{task.dailyAmount.toLocaleString('en-US')}</strong>
                    {' • '}
                    المتبقي:{' '}
                    <strong>{task.remainingAmount.toLocaleString('en-US')}</strong>
                    {task.estimatedDaysLeft !== null && (
                      <span className="text-slate-400">
                        {' '}
                        (~{task.estimatedDaysLeft} يوم)
                      </span>
                    )}
                  </span>

                  {canQuickPay ? (
                    <button
                      type="button"
                      onClick={() => onSelectClientForCut?.(task.clientId)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white transition cursor-pointer"
                    >
                      تسجيل دفعة
                    </button>
                  ) : task.isReceived && task.lastPaidAt ? (
                    <span>
                      وقت الاستلام:{' '}
                      <strong>{formatArabicTime(task.lastPaidAt)}</strong>
                    </span>
                  ) : task.isAdvanceCovered ? (
                    <span className="text-indigo-700 font-semibold">
                      تجاوز اليوم
                    </span>
                  ) : (
                    <span className="text-amber-700 font-semibold">
                      بانتظار الاستلام
                    </span>
                  )}
                </div>

                {!compactView && task.lastNote && (
                  <p className="text-xs text-slate-500 pt-1 border-t border-slate-200/80">
                    ملاحظة: {task.lastNote}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}