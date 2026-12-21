'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Get_Environment_Overview } from '@/backend/delivery'
import { DataPhones } from '../components/DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

export interface ReceivedPaymentItem {
  id: string
  amountPaid: number
  deliveryName?: string | null
  note?: string | null
  createdAt: string | Date
  installmentId?: string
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

export interface BoardClientInstallment {
  id: string
  stufName: string
  principalAmount?: number
  profitAmount?: number
  currentAmount?: number
  dailyAmount: number
  remainingAmount: number
  status?: string
  createdAt?: string | Date
  dailyPays?: {
    id: string
    amountPaid: number
    deliveryName?: string | null
    note?: string | null
    createdAt: string | Date
  }[]
}

export interface BoardClientItem {
  id: string
  clientName: string
  phone?: string | null
  address?: string | null
  createdAt?: string | Date
  installments?: BoardClientInstallment[]
}

export interface BoardOverviewResponse {
  ok: boolean
  error?: string
  payments?: ReceivedPaymentItem[]
  clients?: BoardClientItem[]
}

export interface MarkDayPaidPayload {
  clientId: string
  installmentId: string
  dayKey: string
  amountPaid: number
  note?: string
}

export type DailyMonthlyReportMode = 'ALL_PREVIOUS_MONTHS' | 'SINGLE_CLIENT'

export interface DailyReceivedBoardProps {
  environmentId?: string
  initialPayments?: ReceivedPaymentItem[]
  initialClients?: BoardClientItem[]
  clients?: BoardClientItem[]
  initialMode?: DailyMonthlyReportMode
  initialClientId?: string
  onClose?: () => void
  fetcher?: (environmentId: string) => Promise<BoardOverviewResponse>
  onMarkDayPaid?: (
    payload: MarkDayPaidPayload
  ) => Promise<{ ok: boolean; error?: string; payment?: ReceivedPaymentItem }>
}

const IRAQ_TIME_ZONE = 'Asia/Baghdad'

function formatWithCommas(rawValue: string): string {
  const digitsOnly = rawValue.replace(/[^\d]/g, '')
  if (!digitsOnly) return ''
  return Number(digitsOnly).toLocaleString('en-US')
}

function parseRawDigits(formattedValue: string): string {
  return formattedValue.replace(/[^\d]/g, '')
}

function parseSafeDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

function getIraqParts(date: Date): {
  year: number
  monthIndex: number
  day: number
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IRAQ_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? 1970)
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? 1)
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? 1)
  return { year, monthIndex: month - 1, day }
}

function toDayKey(value: string | Date | null | undefined): string {
  const d = parseSafeDate(value)
  if (!d) return ''
  const { year, monthIndex, day } = getIraqParts(d)
  const m = String(monthIndex + 1).padStart(2, '0')
  const dayStr = String(day).padStart(2, '0')
  return `${year}-${m}-${dayStr}`
}

function formatDayLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number)
  if (!y || !m || !d) return dayKey
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  if (Number.isNaN(utcDate.getTime())) return dayKey
  return utcDate.toLocaleDateString('ar-IQ', {
    timeZone: IRAQ_TIME_ZONE,
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatTimeOnly(value: string | Date | null | undefined): string {
  const d = parseSafeDate(value)
  if (!d) return '—'
  return d.toLocaleTimeString('ar-IQ', {
    timeZone: IRAQ_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getPaymentInstallmentId(pay: ReceivedPaymentItem): string | undefined {
  const raw = pay.installment?.id ?? pay.installmentId
  return raw ? String(raw).trim() : undefined
}

function getInstallmentStartDayKey(
  createdAt: string | Date | null | undefined,
  todayKey: string
): string {
  const parsed = parseSafeDate(createdAt)
  if (!parsed) return todayKey
  const key = toDayKey(parsed)
  if (!key) return todayKey
  return key > todayKey ? todayKey : key
}

function extractPaymentsFromClients(
  sourceClients: BoardClientItem[]
): ReceivedPaymentItem[] {
  const list: ReceivedPaymentItem[] = []
  for (const client of sourceClients) {
    for (const inst of client.installments ?? []) {
      for (const pay of inst.dailyPays ?? []) {
        list.push({
          ...pay,
          installmentId: inst.id,
          installment: {
            id: inst.id,
            stufName: inst.stufName,
            dailyAmount: inst.dailyAmount,
            remainingAmount: inst.remainingAmount,
            client: {
              id: client.id,
              clientName: client.clientName,
              phone: client.phone,
            },
          },
        })
      }
    }
  }
  return list
}

function getVarianceBadge(
  amountPaid: number,
  expectedDaily: number
): { kind: 'OVER' | 'UNDER' | 'EXACT' | 'NO_RATE'; label: string } {
  if (expectedDaily <= 0) {
    return { kind: 'NO_RATE', label: 'بدون قسط يومي محدد' }
  }
  const diff = amountPaid - expectedDaily
  if (diff > 0) {
    return {
      kind: 'OVER',
      label: `أكثر من المقرر (+${diff.toLocaleString('en-US')})`,
    }
  }
  if (diff < 0) {
    return {
      kind: 'UNDER',
      label: `أقل من المقرر (-${Math.abs(diff).toLocaleString('en-US')})`,
    }
  }
  return { kind: 'EXACT', label: 'مطابق للمقرر' }
}

export default function DailyReceivedBoard({
  environmentId,
  initialPayments = [],
  initialClients = [],
  clients: propClients,
  initialClientId,
  onClose,
  fetcher = Get_Environment_Overview,
  onMarkDayPaid,
}: DailyReceivedBoardProps) {
  const { showAlert } = DataPhones()

  const seededClients = useMemo(
    () => (propClients && propClients.length > 0 ? propClients : initialClients),
    [propClients, initialClients]
  )

  const seededPayments = useMemo(() => {
    if (initialPayments.length > 0) return initialPayments
    if (seededClients.length > 0) return extractPaymentsFromClients(seededClients)
    return []
  }, [initialPayments, seededClients])

  const todayKey = useMemo(() => toDayKey(new Date()), [])

  const currentMonthDaysKeys = useMemo(() => {
    const keys: string[] = []
    const { year, monthIndex, day: todayDay } = getIraqParts(new Date())
    const m = String(monthIndex + 1).padStart(2, '0')

    for (let day = todayDay; day >= 1; day--) {
      keys.push(`${year}-${m}-${String(day).padStart(2, '0')}`)
    }
    return keys
  }, [])

  const monthStartKey =
    currentMonthDaysKeys[currentMonthDaysKeys.length - 1] ?? todayKey

  const [payments, setPayments] = useState<ReceivedPaymentItem[]>(seededPayments)
  const [clients, setClients] = useState<BoardClientItem[]>(seededClients)
  const [loading, setLoading] = useState<boolean>(
    seededPayments.length === 0 && seededClients.length === 0
  )
  const [selectedDate, setSelectedDate] = useState<string>(todayKey)
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (!initialClientId) return ''
    const found = seededClients.find((c) => c.id === initialClientId)
    return found?.clientName || ''
  })
  const [onlyUnderpaid, setOnlyUnderpaid] = useState<boolean>(false)

  const [editingPayId, setEditingPayId] = useState<string | null>(null)
  const [confirmingDeletePayId, setConfirmingDeletePayId] = useState<string | null>(null)
  const [editAmountInput, setEditAmountInput] = useState<string>('')
  const [busyPayId, setBusyPayId] = useState<string | null>(null)

  const [backfillRowKey, setBackfillRowKey] = useState<string | null>(null)
  const [backfillAmountInput, setBackfillAmountInput] = useState<string>('')

  const loadOverview = useCallback(async () => {
    const envId = environmentId?.trim() || localStorage.getItem('envId') || ''
    if (!envId) {
      showAlert('لم يتم العثور على بيئة العمل', false)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const res = await fetcher(envId)
      if (!res.ok) {
        showAlert(res.error || 'فشل جلب البيانات', false)
        return
      }
      setPayments((res.payments ?? []) as ReceivedPaymentItem[])
      setClients((res.clients ?? []) as BoardClientItem[])
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء جلب البيانات -- ' + msg, false)
    } finally {
      setLoading(false)
    }
  }, [environmentId, fetcher, showAlert])

  const didInitialFetchRef = useRef(false)

  useEffect(() => {
    if (didInitialFetchRef.current) return
    didInitialFetchRef.current = true

    if (seededPayments.length > 0 || seededClients.length > 0) {
      if (seededPayments.length > 0) setPayments(seededPayments)
      if (seededClients.length > 0) setClients(seededClients)
      setLoading(false)
      return
    }

    void loadOverview()
  }, [seededPayments, seededClients, loadOverview])

  const installmentMetaMap = useMemo(() => {
    const map = new Map<
      string,
      {
        startKey: string
        dailyAmount: number
        remainingAmount: number
        clientName: string
        phone?: string | null
        stufName: string
        isCompleted: boolean
      }
    >()
    for (const client of clients) {
      for (const inst of client.installments ?? []) {
        const instId = String(inst.id).trim()
        const totalContract =
          Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
        const rem =
          inst.remainingAmount !== undefined && inst.remainingAmount !== null
            ? Number(inst.remainingAmount)
            : Math.max(0, totalContract - Number(inst.currentAmount || 0))
        map.set(instId, {
          startKey: getInstallmentStartDayKey(
            inst.createdAt ?? client.createdAt,
            todayKey
          ),
          dailyAmount: Number(inst.dailyAmount || 0),
          remainingAmount: rem,
          clientName: client.clientName,
          phone: client.phone,
          stufName: inst.stufName,
          isCompleted: rem <= 0 || inst.status === 'COMPLETED',
        })
      }
    }
    return map
  }, [clients, todayKey])

  const activeMonthDaysKeys = useMemo(() => {
    const startKeys = Array.from(installmentMetaMap.values())
      .map((m) => m.startKey)
      .filter((k) => k <= todayKey)
    if (startKeys.length === 0) return []
    const earliestKey = startKeys.reduce((min, k) => (k < min ? k : min))
    return currentMonthDaysKeys.filter((k) => k >= earliestKey)
  }, [currentMonthDaysKeys, installmentMetaMap, todayKey])

  const currentMonthSet = useMemo(
    () => new Set(currentMonthDaysKeys),
    [currentMonthDaysKeys]
  )

  const paymentsInCurrentMonth = useMemo(() => {
    return payments.filter((p) => currentMonthSet.has(toDayKey(p.createdAt)))
  }, [payments, currentMonthSet])

  const paymentsByDay = useMemo(() => {
    const map = new Map<string, ReceivedPaymentItem[]>()
    for (const p of paymentsInCurrentMonth) {
      const key = toDayKey(p.createdAt)
      if (!key) continue
      const arr = map.get(key) ?? []
      arr.push(p)
      map.set(key, arr)
    }
    return map
  }, [paymentsInCurrentMonth])

  const dayStatusList = useMemo(() => {
    return activeMonthDaysKeys.map((key) => {
      const dayPays = paymentsByDay.get(key) ?? []
      const total = dayPays.reduce(
        (s, item) => s + (Number(item.amountPaid) || 0),
        0
      )
      return {
        dayKey: key,
        label: formatDayLabel(key),
        hasPayments: dayPays.length > 0,
        count: dayPays.length,
        total,
      }
    })
  }, [activeMonthDaysKeys, paymentsByDay])

  const paidDaysCountMonth = useMemo(
    () => dayStatusList.filter((d) => d.hasPayments).length,
    [dayStatusList]
  )

  const unpaidDaysCountMonth = useMemo(
    () => dayStatusList.filter((d) => !d.hasPayments).length,
    [dayStatusList]
  )

  const rawSelectedDayPayments = useMemo(
    () => paymentsByDay.get(selectedDate) ?? [],
    [paymentsByDay, selectedDate]
  )

  const selectedDayPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return rawSelectedDayPayments.filter((p) => {
      const instId = getPaymentInstallmentId(p)
      const expectedDaily =
        (instId ? installmentMetaMap.get(instId)?.dailyAmount : undefined) ??
        Number(p.installment?.dailyAmount || 0)
      const variance = getVarianceBadge(Number(p.amountPaid || 0), expectedDaily)

      if (onlyUnderpaid && variance.kind !== 'UNDER') {
        return false
      }

      if (!q) return true
      const clientName = p.installment?.client?.clientName?.toLowerCase() || ''
      const phone = p.installment?.client?.phone?.toLowerCase() || ''
      const item = p.installment?.stufName?.toLowerCase() || ''
      const collector = p.deliveryName?.toLowerCase() || ''
      return (
        clientName.includes(q) ||
        phone.includes(q) ||
        item.includes(q) ||
        collector.includes(q)
      )
    })
  }, [rawSelectedDayPayments, searchQuery, installmentMetaMap, onlyUnderpaid])

  const underpaidCountOnSelectedDate = useMemo(() => {
    return rawSelectedDayPayments.filter((p) => {
      const instId = getPaymentInstallmentId(p)
      const expectedDaily =
        (instId ? installmentMetaMap.get(instId)?.dailyAmount : undefined) ??
        Number(p.installment?.dailyAmount || 0)
      return getVarianceBadge(Number(p.amountPaid || 0), expectedDaily).kind === 'UNDER'
    }).length
  }, [rawSelectedDayPayments, installmentMetaMap])

  const unpaidClientsOnSelectedDate = useMemo(() => {
    const paidInstallmentIds = new Set<string>()
    for (const p of rawSelectedDayPayments) {
      const instId = getPaymentInstallmentId(p)
      if (instId) paidInstallmentIds.add(instId)
    }

    const q = searchQuery.trim().toLowerCase()

    const rows: {
      key: string
      clientId: string
      installmentId: string
      clientName: string
      phone?: string | null
      stufName: string
      dailyAmount: number
      remainingAmount: number
    }[] = []

    for (const client of clients) {
      const activeInstallments = (client.installments ?? []).filter((inst) => {
        const instId = String(inst.id).trim()
        const startKey =
          installmentMetaMap.get(instId)?.startKey ??
          getInstallmentStartDayKey(inst.createdAt ?? client.createdAt, todayKey)
        if (selectedDate < startKey) return false

        const totalContract =
          Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
        const rem =
          inst.remainingAmount !== undefined && inst.remainingAmount !== null
            ? Number(inst.remainingAmount)
            : Math.max(0, totalContract - Number(inst.currentAmount || 0))
        return rem > 0 && inst.status !== 'COMPLETED'
      })

      for (const inst of activeInstallments) {
        const instId = String(inst.id).trim()
        if (paidInstallmentIds.has(instId)) continue

        if (q) {
          const nameMatch = (client.clientName || '').toLowerCase().includes(q)
          const phoneMatch = (client.phone || '').toLowerCase().includes(q)
          const itemMatch = (inst.stufName || '').toLowerCase().includes(q)
          if (!nameMatch && !phoneMatch && !itemMatch) continue
        }

        const totalContract =
          Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
        const rem =
          inst.remainingAmount !== undefined && inst.remainingAmount !== null
            ? Number(inst.remainingAmount)
            : Math.max(0, totalContract - Number(inst.currentAmount || 0))

        rows.push({
          key: `${client.id}_${inst.id}`,
          clientId: client.id,
          installmentId: inst.id,
          clientName: client.clientName,
          phone: client.phone,
          stufName: inst.stufName,
          dailyAmount: Number(inst.dailyAmount || 0),
          remainingAmount: rem,
        })
      }
    }

    return rows
  }, [
    clients,
    rawSelectedDayPayments,
    searchQuery,
    installmentMetaMap,
    selectedDate,
    todayKey,
  ])

  const selectedDayTotal = useMemo(() => {
    return selectedDayPayments.reduce(
      (sum, item) => sum + (Number(item.amountPaid) || 0),
      0
    )
  }, [selectedDayPayments])

  const todayExpectedAmount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    let sum = 0

    for (const client of clients) {
      for (const inst of client.installments ?? []) {
        const instId = String(inst.id).trim()
        const meta = installmentMetaMap.get(instId)
        const startKey =
          meta?.startKey ??
          getInstallmentStartDayKey(inst.createdAt ?? client.createdAt, todayKey)
        if (selectedDate < startKey) continue

        const rem = meta?.remainingAmount ?? Number(inst.remainingAmount || 0)
        if (rem <= 0 || inst.status === 'COMPLETED') continue

        if (q) {
          const nameMatch = (client.clientName || '').toLowerCase().includes(q)
          const phoneMatch = (client.phone || '').toLowerCase().includes(q)
          const itemMatch = (inst.stufName || '').toLowerCase().includes(q)
          if (!nameMatch && !phoneMatch && !itemMatch) continue
        }

        sum += Number(inst.dailyAmount || 0)
      }
    }
    return sum
  }, [clients, installmentMetaMap, selectedDate, todayKey, searchQuery])

  const todayPaidAmount = selectedDayTotal

  // Sum of unpaid daily amounts (non-payers + underpaid shortfall), never netted against overpayments
  const todayUnpaidOnlyAmount = useMemo(() => {
    const unpaidFromNonPayers = unpaidClientsOnSelectedDate.reduce(
      (sum, row) => sum + (Number(row.dailyAmount) || 0),
      0
    )

    const paidByInst = new Map<string, number>()
    for (const p of selectedDayPayments) {
      const instId = getPaymentInstallmentId(p)
      if (!instId) continue
      paidByInst.set(instId, (paidByInst.get(instId) ?? 0) + (Number(p.amountPaid) || 0))
    }

    let underpaidShortfall = 0
    for (const [instId, paidAmt] of paidByInst.entries()) {
      const expected = Number(installmentMetaMap.get(instId)?.dailyAmount || 0)
      if (expected > 0 && paidAmt < expected) {
        underpaidShortfall += expected - paidAmt
      }
    }

    return unpaidFromNonPayers + underpaidShortfall
  }, [unpaidClientsOnSelectedDate, selectedDayPayments, installmentMetaMap])

  const monthlyExpectedAmount = useMemo(() => {
    const daysCount = currentMonthDaysKeys.length
    let dailySum = 0
    for (const meta of installmentMetaMap.values()) {
      if (meta.remainingAmount > 0) {
        dailySum += meta.dailyAmount
      }
    }
    return dailySum * daysCount
  }, [installmentMetaMap, currentMonthDaysKeys.length])

  const monthlyPaidAmount = useMemo(() => {
    return paymentsInCurrentMonth.reduce(
      (sum, p) => sum + (Number(p.amountPaid) || 0),
      0
    )
  }, [paymentsInCurrentMonth])

  const monthlyUnpaidAmount = useMemo(() => {
    return Math.max(0, monthlyExpectedAmount - monthlyPaidAmount)
  }, [monthlyExpectedAmount, monthlyPaidAmount])

  const handleDateChange = (val: string) => {
    if (!val) return
    if (val > todayKey) {
      setSelectedDate(todayKey)
      return
    }
    if (val < monthStartKey) {
      setSelectedDate(monthStartKey)
      return
    }
    setSelectedDate(val)
    setBackfillRowKey(null)
    setBackfillAmountInput('')
  }

  const startEditingPay = (pay: ReceivedPaymentItem) => {
    setConfirmingDeletePayId(null)
    setEditingPayId(pay.id)
    setEditAmountInput(parseRawDigits(String(Number(pay.amountPaid || 0))))
  }

  const cancelEditingPay = () => {
    setEditingPayId(null)
    setEditAmountInput('')
  }

  const startConfirmingDelete = (payId: string) => {
    setEditingPayId(null)
    setEditAmountInput('')
    setConfirmingDeletePayId(payId)
  }

  const cancelConfirmingDelete = () => {
    setConfirmingDeletePayId(null)
  }

  const handleSaveEditedAmount = async (pay: ReceivedPaymentItem) => {
    const numericVal = Number(parseRawDigits(editAmountInput))
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      showAlert('يرجى إدخال مبلغ صحيح أكبر من صفر', false)
      return
    }

    const previousPayments = payments
    const previousClients = clients
    const oldAmount = Number(pay.amountPaid || 0)
    const diff = numericVal - oldAmount
    const targetInstId = getPaymentInstallmentId(pay)

    setPayments((prev) =>
      prev.map((item) =>
        item.id === pay.id ? { ...item, amountPaid: numericVal } : item
      )
    )

    if (targetInstId && diff !== 0) {
      setClients((prev) =>
        prev.map((c) => ({
          ...c,
          installments: (c.installments ?? []).map((inst) => {
            if (String(inst.id).trim() !== targetInstId) return inst
            return {
              ...inst,
              currentAmount: Math.max(0, Number(inst.currentAmount || 0) + diff),
              remainingAmount: Math.max(
                0,
                Number(inst.remainingAmount || 0) - diff
              ),
            }
          }),
        }))
      )
    }

    setEditingPayId(null)
    setEditAmountInput('')
    setBusyPayId(pay.id)

    try {
      const res = await fetch('/api/payments/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId: pay.id,
          newAmountPaid: numericVal,
        }),
      })
      const data = await res.json()

      if (!res.ok || !data?.ok) {
        setPayments(previousPayments)
        setClients(previousClients)
        showAlert(data?.error || 'فشل تعديل المبلغ', false)
        return
      }

      showAlert('تم تعديل المبلغ', true)
    } catch (err) {
      setPayments(previousPayments)
      setClients(previousClients)
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء تعديل المبلغ -- ' + msg, false)
    } finally {
      setBusyPayId(null)
    }
  }

  const handleDeletePayment = async (pay: ReceivedPaymentItem) => {
    const previousPayments = payments
    const previousClients = clients
    const removedAmount = Number(pay.amountPaid || 0)
    const targetInstId = getPaymentInstallmentId(pay)

    setPayments((prev) => prev.filter((item) => item.id !== pay.id))
    if (editingPayId === pay.id) {
      cancelEditingPay()
    }
    if (confirmingDeletePayId === pay.id) {
      cancelConfirmingDelete()
    }

    if (targetInstId && removedAmount > 0) {
      setClients((prev) =>
        prev.map((c) => ({
          ...c,
          installments: (c.installments ?? []).map((inst) => {
            if (String(inst.id).trim() !== targetInstId) return inst
            return {
              ...inst,
              currentAmount: Math.max(
                0,
                Number(inst.currentAmount || 0) - removedAmount
              ),
              remainingAmount: Number(inst.remainingAmount || 0) + removedAmount,
              status: 'ACTIVE',
            }
          }),
        }))
      )
    }

    setBusyPayId(pay.id)

    try {
      const res = await fetch('/api/payments/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: pay.id }),
      })
      const data = await res.json()

      if (!res.ok || !data?.ok) {
        setPayments(previousPayments)
        setClients(previousClients)
        showAlert(data?.error || 'فشل حذف الدفعة', false)
        return
      }

      showAlert('تم حذف الدفعة', true)
    } catch (err) {
      setPayments(previousPayments)
      setClients(previousClients)
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء حذف الدفعة -- ' + msg, false)
    } finally {
      setBusyPayId(null)
    }
  }

  const handleMarkUnpaidDayAsPaid = async (row: {
    key: string
    clientId: string
    installmentId: string
    clientName: string
    phone?: string | null
    stufName: string
    dailyAmount: number
    remainingAmount: number
  }) => {
    const amountPaid = Number(parseRawDigits(backfillAmountInput))
    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
      showAlert('يرجى إدخال مبلغ صحيح أكبر من صفر', false)
      return
    }

    const targetDateIso = `${selectedDate}T09:00:00.000+03:00`

    const tempId = `backfill_${row.installmentId}_${selectedDate}_${Date.now()}`
    const optimisticPay: ReceivedPaymentItem = {
      id: tempId,
      amountPaid,
      note: `تسوية يوم ${selectedDate}`,
      createdAt: targetDateIso,
      installmentId: row.installmentId,
      installment: {
        id: row.installmentId,
        stufName: row.stufName,
        dailyAmount: row.dailyAmount,
        remainingAmount: Math.max(0, row.remainingAmount - amountPaid),
        client: {
          id: row.clientId,
          clientName: row.clientName,
          phone: row.phone,
        },
      },
    }

    const previousPayments = payments
    const previousClients = clients

    setPayments((prev) => [optimisticPay, ...prev])
    setClients((prev) =>
      prev.map((c) =>
        c.id !== row.clientId
          ? c
          : {
            ...c,
            installments: (c.installments ?? []).map((inst) =>
              inst.id !== row.installmentId
                ? inst
                : {
                  ...inst,
                  currentAmount: Number(inst.currentAmount || 0) + amountPaid,
                  remainingAmount: Math.max(
                    0,
                    Number(inst.remainingAmount || 0) - amountPaid
                  ),
                }
            ),
          }
      )
    )

    setBusyPayId(row.installmentId)

    try {
      if (onMarkDayPaid) {
        const result = await onMarkDayPaid({
          clientId: row.clientId,
          installmentId: row.installmentId,
          dayKey: selectedDate,
          amountPaid,
          note: optimisticPay.note ?? undefined,
        })
        if (!result.ok) {
          setPayments(previousPayments)
          setClients(previousClients)
          showAlert(result.error || 'فشل تسجيل الدفعة لليوم المحدد', false)
          return
        }
        if (result.payment) {
          setPayments((prev) =>
            prev.map((p) => (p.id === tempId ? result.payment! : p))
          )
        }
      } else {
        const res = await fetch('/api/payments/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: row.clientId,
            installmentId: row.installmentId,
            dayKey: selectedDate,
            createdAt: targetDateIso,
            newAmountPaid: amountPaid,
            amountPaid,
            note: optimisticPay.note,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          setPayments(previousPayments)
          setClients(previousClients)
          showAlert(data?.error || 'فشل تسجيل الدفعة لليوم المحدد', false)
          return
        }
        if (data?.payment?.id) {
          setPayments((prev) =>
            prev.map((p) => (p.id === tempId ? data.payment : p))
          )
        }
      }

      setBackfillRowKey(null)
      setBackfillAmountInput('')
      showAlert(`تم تسجيل الدفعة ليوم ${formatDayLabel(selectedDate)}`, true)
    } catch (err) {
      setPayments(previousPayments)
      setClients(previousClients)
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء تسجيل الدفعة -- ' + msg, false)
    } finally {
      setBusyPayId(null)
    }
  }

  return (
    <div dir="rtl" className="max-w-5xl w-full mx-auto px-4 py-6 text-right space-y-6">
      {/* Header */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            الدفعات المستلمة اليومية (الشهر الحالي — توقيت العراق)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            يعرض من دفع ومن لم يدفع في اليوم المحدد مع بيان الزيادة أو النقص مقارنة بالقسط اليومي.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="cursor-pointer bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md"
          >
            {loading ? 'جاري التحديث...' : 'تحديث'}
          </Button>
          {onClose && (
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="cursor-pointer bg-white border rounded-2xl font-bold border-slate-300"
            >
              إغلاق ✕
            </Button>
          )}
        </div>
      </div>

      {/* Date Picker & Search */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div className="space-y-1">
          <Label htmlFor="receivedDatePicker">اختر التاريخ (ضمن الشهر الحالي)</Label>
          <input
            id="receivedDatePicker"
            type="date"
            min={monthStartKey}
            max={todayKey}
            value={selectedDate}
            onChange={(e) => handleDateChange(e.target.value)}
            className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>

        <div className="sm:col-span-2 space-y-1">
          <Label htmlFor="receivedSearch">
            بحث داخل هذا اليوم (اسم العميل، الهاتف، المادة، أو المندوب)
          </Label>
          <input
            id="receivedSearch"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم أو الهاتف أو المادة..."
            className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>
      </div>

      {/* Selected Day Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3">
          <p className="text-xs text-slate-500 border-b border-slate-200 pb-2">التاريخ المحدد</p>
          <p className="text-sm font-bold text-slate-900 mt-1">
            {selectedDate === todayKey
              ? `اليوم (${formatDayLabel(selectedDate)})`
              : formatDayLabel(selectedDate)}
          </p>
        </div>

        <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3">
          <p className="text-xs text-slate-500 border-b border-slate-200 pb-2">عدد الدفعات في هذا اليوم</p>
          <p className="text-lg font-bold text-blue-700 mt-1">
            {selectedDayPayments.length.toLocaleString('en-US')}
          </p>
        </div>

        <div className="bg-blue-50/80 border rounded-2xl font-medium border-blue-200 shadow-sm p-3">
          <p className="text-xs text-blue-950 border-b border-blue-200 pb-2">
            المفروض دفعه اليوم
          </p>
          <p className="text-lg font-bold text-blue-900 mt-1">
            {todayExpectedAmount.toLocaleString('en-US')}
          </p>
        </div>

        <div className="bg-emerald-50/80 border rounded-2xl font-medium border-emerald-200 shadow-sm p-3">
          <p className="text-xs text-emerald-950 border-b border-emerald-200 pb-2">
            المدفوع اليوم
          </p>
          <p className="text-lg font-bold text-emerald-900 mt-1">
            {todayPaidAmount.toLocaleString('en-US')}
          </p>
        </div>

        <div className="bg-rose-50/80 border rounded-2xl font-medium border-rose-200 shadow-sm p-3">
          <p className="text-xs text-rose-950 border-b border-rose-200 pb-2">
            غير المدفوع اليوم
          </p>
          <p className="text-lg font-bold text-rose-900 mt-1">
            {todayUnpaidOnlyAmount.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {/* Monthly Expected / Paid / Unpaid Summary Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-indigo-50/70 border rounded-2xl font-medium border-indigo-200 shadow-sm p-3">
          <p className="text-xs text-indigo-950 border-b border-indigo-200 pb-2">
            المفروض دفعه في الشهر
          </p>
          <p className="text-lg font-bold text-indigo-900 mt-1">
            {monthlyExpectedAmount.toLocaleString('en-US')}
          </p>
        </div>

        <div className="bg-emerald-50/70 border rounded-2xl font-medium border-emerald-200 shadow-sm p-3">
          <p className="text-xs text-emerald-950 border-b border-emerald-200 pb-2">
            المدفوع في الشهر
          </p>
          <p className="text-lg font-bold text-emerald-900 mt-1">
            {monthlyPaidAmount.toLocaleString('en-US')}
          </p>
        </div>

        <div className="bg-amber-50/70 border rounded-2xl font-medium border-amber-200 shadow-sm p-3">
          <p className="text-xs text-amber-950 border-b border-amber-200 pb-2">
            غير المدفوع في الشهر
          </p>
          <p className="text-lg font-bold text-amber-900 mt-1">
            {monthlyUnpaidAmount.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {/* Clients Who PAID on Selected Date */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <h2 className="text-base font-bold text-emerald-900">
            العملاء الذين دفعوا في {formatDayLabel(selectedDate)} ({selectedDayPayments.length.toLocaleString('en-US')})
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOnlyUnderpaid((prev) => !prev)}
              className={`text-xs font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition ${onlyUnderpaid
                ? 'bg-amber-600 text-white border-amber-700'
                : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-50'
                }`}
            >
              أقل من المقرر ({underpaidCountOnSelectedDate})
            </button>
            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
              >
                العودة إلى اليوم
              </button>
            )}
          </div>
        </div>

        {loading && payments.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-6">
            جاري تحميل الدفعات...
          </p>
        ) : selectedDayPayments.length === 0 ? (
          <div className="p-5 rounded-xl bg-slate-50 border text-center text-sm font-bold text-slate-600">
            {onlyUnderpaid
              ? 'لا توجد دفعات أقل من المقرر في هذا اليوم.'
              : 'لا توجد دفعات مسجلة في هذا اليوم.'}
          </div>
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto pr-0.5">
            {selectedDayPayments.map((pay) => {
              const clientName =
                pay.installment?.client?.clientName || 'عميل غير معروف'
              const phone = pay.installment?.client?.phone || ''
              const stufName = pay.installment?.stufName || 'قسط'
              const instId = getPaymentInstallmentId(pay)
              const expectedDaily =
                (instId ? installmentMetaMap.get(instId)?.dailyAmount : undefined) ??
                Number(pay.installment?.dailyAmount || 0)
              const variance = getVarianceBadge(
                Number(pay.amountPaid || 0),
                expectedDaily
              )
              const isEditing = editingPayId === pay.id
              const isConfirmingDelete = confirmingDeletePayId === pay.id
              const isBusy = busyPayId === pay.id

              const varianceStyle =
                variance.kind === 'OVER'
                  ? 'bg-sky-100 text-sky-950 border-sky-300'
                  : variance.kind === 'UNDER'
                    ? 'bg-amber-100 text-amber-950 border-amber-300'
                    : variance.kind === 'EXACT'
                      ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                      : 'bg-slate-100 text-slate-700 border-slate-300'

              return (
                <div
                  key={pay.id}
                  className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">
                          {clientName}
                        </span>
                        {phone && (
                          <span className="text-xs text-slate-600" dir="ltr">
                            ({phone})
                          </span>
                        )}
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-slate-800">
                          {stufName}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${varianceStyle}`}
                        >
                          {variance.label}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                        <span>الوقت: {formatTimeOnly(pay.createdAt)}</span>
                        {expectedDaily > 0 && (
                          <span>
                            المقرر اليومي:{' '}
                            <strong>{expectedDaily.toLocaleString('en-US')}</strong>
                          </span>
                        )}
                        <span>
                          المندوب: <strong>{pay.deliveryName || 'غير محدد'}</strong>
                        </span>
                        {pay.note && <span>ملاحظة: {pay.note}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base text-emerald-800">
                        +{Number(pay.amountPaid || 0).toLocaleString('en-US')}
                      </span>

                      {!isEditing && !isConfirmingDelete && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => startEditingPay(pay)}
                            disabled={isBusy}
                            className="h-7 px-2.5 text-xs font-bold bg-white hover:bg-sky-50 text-blue-700 border-blue-200 cursor-pointer"
                          >
                            تعديل المبلغ
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => startConfirmingDelete(pay.id)}
                            disabled={isBusy}
                            className="h-7 px-2.5 text-xs font-bold bg-white hover:bg-rose-50 text-rose-700 border-rose-200 cursor-pointer"
                          >
                            حذف
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="pt-2 border-t border-emerald-200 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={formatWithCommas(editAmountInput)}
                        onChange={(e) =>
                          setEditAmountInput(parseRawDigits(e.target.value))
                        }
                        className="w-36 p-1.5 border border-sky-300 rounded-lg bg-sky-50 text-black font-bold text-sm"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleSaveEditedAmount(pay)}
                        className="h-8 px-3 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                      >
                        حفظ التعديل
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={cancelEditingPay}
                        className="h-8 px-3 text-xs font-bold cursor-pointer"
                      >
                        إلغاء
                      </Button>
                    </div>
                  )}

                  {isConfirmingDelete && (
                    <div className="pt-2 border-t border-rose-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-rose-800">
                        هل أنت متأكد من حذف هذه الدفعة؟
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleDeletePayment(pay)}
                          disabled={isBusy}
                          className="h-8 px-3 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                        >
                          تأكيد الحذف
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={cancelConfirmingDelete}
                          disabled={isBusy}
                          className="h-8 px-3 text-xs font-bold cursor-pointer"
                        >
                          إلغاء
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Clients Who DID NOT PAY on Selected Date */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3 space-y-3">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-base font-bold text-rose-900">
            العملاء الذين لم يدفعوا في {formatDayLabel(selectedDate)} ({unpaidClientsOnSelectedDate.length.toLocaleString('en-US')})
          </h2>
        </div>

        {loading && clients.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-6">
            جاري تحميل قائمة العملاء...
          </p>
        ) : unpaidClientsOnSelectedDate.length === 0 ? (
          <div className="p-5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-center text-sm font-bold text-emerald-800">
            جميع العملاء أصحاب الأقساط النشطة دفعوا في هذا اليوم.
          </div>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
            {unpaidClientsOnSelectedDate.map((row) => {
              const isBackfilling = backfillRowKey === row.key
              const isBusy = busyPayId === row.installmentId

              return (
                <div
                  key={row.key}
                  className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">
                          {row.clientName}
                        </span>
                        {row.phone && (
                          <span className="text-slate-600" dir="ltr">
                            ({row.phone})
                          </span>
                        )}
                        <span className="font-bold px-2 py-0.5 rounded-full bg-white border border-rose-200 text-rose-800">
                          {row.stufName}
                        </span>
                      </div>
                      <p className="text-slate-600">
                        القسط اليومي: <strong>{row.dailyAmount.toLocaleString('en-US')}</strong> · المتبقي:{' '}
                        <strong className="text-rose-800">
                          {row.remainingAmount.toLocaleString('en-US')}
                        </strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => {
                          if (isBackfilling) {
                            setBackfillRowKey(null)
                            setBackfillAmountInput('')
                          } else {
                            setBackfillRowKey(row.key)
                            setBackfillAmountInput(
                              row.dailyAmount > 0 ? String(row.dailyAmount) : ''
                            )
                          }
                        }}
                        className="h-7 px-2.5 text-xs font-bold bg-white hover:bg-emerald-50 text-emerald-800 border-emerald-200 cursor-pointer"
                      >
                        تسجيل كمدفوع
                      </Button>
                      <span className="font-bold text-rose-800 bg-white px-2.5 py-1 rounded-lg border border-rose-200">
                        لم يدفع
                      </span>
                    </div>
                  </div>

                  {isBackfilling && (
                    <div className="pt-2 border-t border-rose-200 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        placeholder="المبلغ"
                        value={formatWithCommas(backfillAmountInput)}
                        onChange={(e) =>
                          setBackfillAmountInput(parseRawDigits(e.target.value))
                        }
                        className="w-36 p-1.5 border border-emerald-300 rounded-lg bg-white text-black font-bold text-sm"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleMarkUnpaidDayAsPaid(row)}
                        className="h-8 px-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                      >
                        {isBusy ? 'جاري الحفظ...' : 'تأكيد الدفع لليوم'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => {
                          setBackfillRowKey(null)
                          setBackfillAmountInput('')
                        }}
                        className="h-8 px-3 text-xs font-bold bg-white cursor-pointer"
                      >
                        إلغاء
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Current Month Days Overview (6-7 Columns Grid) */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              أيام الشهر الحالي (دفع: {paidDaysCountMonth.toLocaleString('en-US')} · بدون دفع: {unpaidDaysCountMonth.toLocaleString('en-US')})
            </h2>
            <p className="text-xs text-slate-500">
              اضغط على أي يوم لعرض من دفع ومن لم يدفع فيه.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold">
            <span className="text-emerald-700">■ يوم فيه دفعات</span>
            <span className="text-rose-700">■ يوم بدون دفعات</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2 max-h-80 overflow-y-auto pr-0.5">
          {dayStatusList.map((d) => {
            const isSelected = d.dayKey === selectedDate

            return (
              <button
                key={d.dayKey}
                type="button"
                onClick={() => {
                  setSelectedDate(d.dayKey)
                  setBackfillRowKey(null)
                  setBackfillAmountInput('')
                }}
                className={`p-2 rounded-xl border text-right transition cursor-pointer space-y-1 ${isSelected ? 'ring-2 ring-blue-600 border-blue-600 ' : ''
                  }${d.hasPayments
                    ? 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100/80 text-emerald-950'
                    : 'bg-rose-50/70 border-rose-200 hover:bg-rose-100/70 text-rose-950'
                  }`}
              >
                <p className="text-xs font-bold truncate">
                  {d.dayKey === todayKey ? `اليوم (${d.label})` : d.label}
                </p>
                {d.hasPayments ? (
                  <div className="text-[11px] font-bold text-emerald-800">
                    <p>
                      {d.count.toLocaleString('en-US')} دفعة ·{' '}
                      {d.total.toLocaleString('en-US')}
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] font-bold text-rose-700">لا توجد دفعات</p>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}