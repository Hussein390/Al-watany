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
  paidToday: number
  isReceived: boolean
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

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

export default function DailyPaysHistory({
  clients = [],
  initialPayments = [],
  currentDeliveryName = null,
  statusFilter: initialStatusFilter = 'ALL',
}: DailyPaysHistoryProps) {
  const { showAlert } = DataPhones()

  const [clientList, setClientList] = useState<ClientWithInstallmentsOption[]>(clients)
  const [allPayments, setAllPayments] = useState<DailyPayRecord[]>(initialPayments)
  const [loading, setLoading] = useState<boolean>(
    clients.length === 0 || initialPayments.length === 0
  )

  // فلترة على مهام اليوم فقط (بدون اختيار مندوب آخر أو تاريخ آخر)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [selectedClientId, setSelectedClientId] = useState<string>('ALL')
  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RECEIVED' | 'PENDING'>(
    initialStatusFilter
  )

  const todayKey = useMemo(() => toDateKey(new Date()), [])

  const loadAllData = useCallback(async () => {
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
  }, [showAlert])

  useEffect(() => {
    if (clients.length > 0) {
      setClientList(clients)
    }
    if (initialPayments.length > 0) {
      setAllPayments(initialPayments)
      setLoading(false)
    }
    if (clients.length === 0 || initialPayments.length === 0) {
      void loadAllData()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // دفعات اليوم الخاصة بالمندوب الحالي فقط (بدون إظهار دفعات مناديب آخرين)
  const todayDeliveryPayments = useMemo(() => {
    const targetDelivery = normalizeText(currentDeliveryName)

    return allPayments.filter((pay) => {
      if (toDateKey(pay.createdAt) !== todayKey) return false
      if (targetDelivery && normalizeText(pay.deliveryName) !== targetDelivery) {
        return false
      }
      return true
    })
  }, [allPayments, todayKey, currentDeliveryName])

  // بناء مهام اليوم لكل عميل وقسط: ما تم استلامه وما لم يتم استلامه بعد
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

    const tasks: TodayInstallmentTask[] = []
    const seenInstallmentIds = new Set<string>()

    for (const client of clientList) {
      for (const inst of client.installments ?? []) {
        const remaining = Number(inst.remainingAmount ?? 0)
        const paidInfo = paidByInstallment.get(inst.id)
        const paidToday = paidInfo?.total ?? 0
        const isReceived = paidToday > 0

        // إظهار الأقسام النشطة أو التي تم استلام دفعة لها اليوم
        if (remaining <= 0 && !isReceived) continue

        seenInstallmentIds.add(inst.id)
        tasks.push({
          taskKey: `${client.id}-${inst.id}`,
          clientId: client.id,
          clientName: client.clientName,
          clientPhone: client.phone ?? '',
          installmentId: inst.id,
          stufName: inst.stufName,
          dailyAmount: Number(inst.dailyAmount ?? 0),
          remainingAmount: remaining,
          paidToday,
          isReceived,
          lastNote: paidInfo?.lastNote,
          lastPaidAt: paidInfo?.lastPaidAt,
        })
      }
    }

    // تضمين أي دفعة مسجلة اليوم لم يظهر قسطها في قائمة العملاء
    for (const pay of todayDeliveryPayments) {
      const instId = getPaymentInstallmentId(pay) || pay.id
      if (seenInstallmentIds.has(instId)) continue
      const paidInfo = paidByInstallment.get(instId)
      const paidToday = paidInfo?.total ?? Number(pay.amountPaid) ?? 0

      tasks.push({
        taskKey: instId,
        clientId: getPaymentClientId(pay) ?? instId,
        clientName: getPaymentClientName(pay),
        clientPhone: getPaymentClientPhone(pay),
        installmentId: instId,
        stufName: getPaymentStufName(pay) || 'قسط',
        dailyAmount: Number(pay.installment?.dailyAmount ?? 0),
        remainingAmount: Number(pay.installment?.remainingAmount ?? 0),
        paidToday,
        isReceived: paidToday > 0,
        lastNote: paidInfo?.lastNote ?? pay.note,
        lastPaidAt: paidInfo?.lastPaidAt ?? pay.createdAt,
      })
    }

    return tasks
  }, [clientList, todayDeliveryPayments])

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

    return todayTasks.filter((task) => {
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
          String(task.paidToday).includes(q) ||
          String(task.dailyAmount).includes(q)

        if (!matches) return false
      }

      return true
    })
  }, [todayTasks, searchQuery, selectedClientId, selectedInstallmentId, statusFilter])

  const receivedCount = useMemo(
    () => todayTasks.filter((t) => t.isReceived).length,
    [todayTasks]
  )

  const pendingCount = useMemo(
    () => todayTasks.filter((t) => !t.isReceived).length,
    [todayTasks]
  )

  const totalCollectedToday = useMemo(
    () => filteredTasks.reduce((sum, item) => sum + item.paidToday, 0),
    [filteredTasks]
  )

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
      className="lg:w-[540px] w-full mx-auto mt-8 p-6 bg-white shadow-md rounded-2xl text-right space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">مهام اليوم والدفعات المستلمة</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            يعرض مهام اليوم فقط: المشترك، القسط المستلم، والقسط غير المستلم.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={resetFilters}
              className="text-xs cursor-pointer  hover:bg-yellow-200 hover:ease-in-out bg-yellow-50 border font-medium border-slate-200 shadow-md"
            >
              مسح الفلاتر
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadAllData()}
            disabled={loading}
            className="text-xs cursor-pointer hover:bg-yellow-200 hover:ease-in-out bg-yellow-50 border font-medium border-slate-200 shadow-md"
          >
            {loading ? 'جاري التحديث...' : 'تحديث'}
          </Button>
        </div>
      </div>

      {/* حالة المهام: الكل / المستلم / غير المستلم */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-50 border font-medium border-blue-200 shadow-md p-1 rounded-xl text-xs ">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`py-1.5 px-2 rounded-lg transition cursor-pointer ${statusFilter === 'ALL'
            ? 'bg-blue-600 text-white'
            : 'text-slate-700 hover:bg-white'
            }`}
        >
          الكل ({todayTasks.length.toLocaleString('en-US')})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('RECEIVED')}
          className={`py-1.5 px-2 rounded-lg transition cursor-pointer ${statusFilter === 'RECEIVED'
            ? 'bg-emerald-600 text-white'
            : 'text-slate-700 hover:bg-white'
            }`}
        >
          مستلم ({receivedCount.toLocaleString('en-US')})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('PENDING')}
          className={`py-1.5 px-2 rounded-lg transition cursor-pointer ${statusFilter === 'PENDING'
            ? 'bg-amber-600 text-white'
            : 'text-slate-700 hover:bg-white'
            }`}
        >
          غير مستلم ({pendingCount.toLocaleString('en-US')})
        </button>
      </div>

      {/* بحث سريع */}
      <div className="space-y-1">
        <Label htmlFor="historySearch">بحث سريع (عميل، هاتف، مادة، مبلغ)</Label>
        <input
          id="historySearch"
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="اكتب للبحث في مهام اليوم..."
          className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded text-sm"
        />
      </div>

      {/* فلاتر المشترك والقسط فقط */}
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
            className="w-full p-2  bg-slate-50 border font-medium border-blue-200 shadow-md rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          >
            <option value="ALL" className="bg-slate-50 border font-medium border-blue-200 shadow-md">
              جميع العملاء
            </option>
            {clientList.map((c) => (
              <option key={c.id} value={c.id} className="bg-slate-50 border font-medium border-blue-200 shadow-md">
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
            className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          >
            <option value="ALL" className="bg-slate-50 border font-medium border-blue-200 shadow-md">
              جميع الأقساط
            </option>
            {availableInstallments.map((inst) => (
              <option key={inst.id} value={inst.id} className="bg-slate-50 border font-medium border-blue-200 shadow-md">
                {inst.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ملخص مهام اليوم */}
      <div className="p-3 bg-slate-50 border font-medium border-blue-200 shadow-md rounded-2xl text-sm flex items-center justify-between">
        <span>
          المهام الظاهرة: <strong className='text-blue-500'>{filteredTasks.length.toLocaleString('en-US')}</strong>
        </span>
        <span>
          المستلم اليوم:{' '}
          <strong className="text-emerald-700">
            {totalCollectedToday.toLocaleString('en-US')}
          </strong>
        </span>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500 py-4 text-center">جاري تحميل مهام اليوم...</p>
      ) : filteredTasks.length === 0 ? (
        <p className="text-sm text-slate-500 py-4 text-center">
          لا توجد مهام مطابقة لليوم حالياً.
        </p>
      ) : (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
          {filteredTasks.map((task) => (
            <div
              key={task.taskKey}
              className={`p-3.5 rounded-xl border space-y-1.5 ${task.isReceived
                ? 'border-emerald-200 bg-emerald-50/40'
                : 'border-slate-200 bg-slate-50/70'
                }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-sm text-slate-900">
                    {task.clientName}
                  </span>
                  <span className="text-xs text-slate-600 mr-1.5">
                    — {task.stufName}
                  </span>
                </div>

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

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  القسط اليومي: <strong>{task.dailyAmount.toLocaleString('en-US')}</strong>
                  {' • '}
                  المتبقي: <strong>{task.remainingAmount.toLocaleString('en-US')}</strong>
                </span>

                {task.isReceived && task.lastPaidAt ? (
                  <span>
                    وقت الاستلام: <strong>{formatArabicTime(task.lastPaidAt)}</strong>
                  </span>
                ) : (
                  <span className="text-amber-700 font-medium">بانتظار الاستلام</span>
                )}
              </div>

              {task.lastNote && (
                <p className="text-xs text-slate-500 pt-1 border-t border-slate-200">
                  ملاحظة: {task.lastNote}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}