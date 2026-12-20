'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Record_Daily_Pay } from '@/backend/delivery'
import { DataPhones } from '../DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

export interface CollectorDailyPay {
  id: string
  amountPaid: number
  deliveryName?: string | null
  note?: string | null
  createdAt: string | Date
}

export interface CollectorInstallmentOption {
  id: string
  stufName: string
  dailyAmount: number
  currentAmount: number
  remainingAmount: number
  status?: string
  dailyPays?: CollectorDailyPay[]
}

export interface ClientWithInstallmentsOption {
  id: string
  clientName: string
  phone?: string | null
  address?: string | null
  latitude?: number | null
  longitude?: number | null
  installments?: CollectorInstallmentOption[]
}

interface DailyCutFormProps {
  clients?: ClientWithInstallmentsOption[]
  client?: ClientWithInstallmentsOption | null
  defaultClientId?: string
  deliveryName?: string
  onSuccess?: () => void
}

const DAY_PRESETS = [1, 3, 5, 7, 30]

function toLocalDayKey(value: string | Date | null | undefined): string {
  if (!value) return ''
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDaysToDayKey(dayKey: string, offsetDays: number): string {
  const [y, m, d] = dayKey.split('-').map(Number)
  if (!y || !m || !d) return dayKey
  const dt = new Date(y, m - 1, d + offsetDays)
  return toLocalDayKey(dt)
}

function extractDateFromNote(note?: string | null): string {
  if (!note) return ''
  const match = note.match(/(\d{4}-\d{2}-\d{2})/)
  return match ? match[1] : ''
}

function getInstallmentCoverageEndKey(
  inst: CollectorInstallmentOption | null | undefined,
  todayKey: string,
  coveredUntilMap: Record<string, string>
): string {
  if (!inst) return ''
  let maxKey = coveredUntilMap[inst.id] || ''
  for (const pay of inst.dailyPays ?? []) {
    const key = toLocalDayKey(pay.createdAt)
    if (key >= todayKey && key > maxKey) {
      maxKey = key
    }
    const noteDate = extractDateFromNote(pay.note)
    if (noteDate >= todayKey && noteDate > maxKey) {
      maxKey = noteDate
    }
  }
  return maxKey
}

function resolveCollectorName(
  propName?: string | null,
  contextObj?: Record<string, unknown> | null
): string {
  if (typeof propName === 'string' && propName.trim()) {
    return propName.trim()
  }

  if (contextObj && typeof contextObj === 'object') {
    const ctxUser = contextObj.user as
      | { id?: string; name?: string; userName?: string; fullName?: string }
      | undefined
    const fromCtx =
      (typeof contextObj.deliveryName === 'string' && contextObj.deliveryName.trim()) ||
      (typeof contextObj.userName === 'string' && contextObj.userName.trim()) ||
      ctxUser?.name?.trim() ||
      ctxUser?.userName?.trim() ||
      ctxUser?.fullName?.trim() ||
      ctxUser?.id?.trim() ||
      ''
    if (fromCtx) return fromCtx
  }

  if (typeof window !== 'undefined') {
    const directKeys = ['deliveryName', 'userName', 'collectorName', 'name', 'userId']
    for (const key of directKeys) {
      const val = window.localStorage.getItem(key)?.trim()
      if (val) return val
    }

    const rawUser = window.localStorage.getItem('user')
    if (rawUser) {
      try {
        const parsed = JSON.parse(rawUser) as {
          id?: string
          name?: string
          userName?: string
          fullName?: string
        }
        const fromUser =
          parsed?.name?.trim() ||
          parsed?.userName?.trim() ||
          parsed?.fullName?.trim() ||
          parsed?.id?.trim() ||
          ''
        if (fromUser) return fromUser
      } catch {
        // ignore invalid JSON in localStorage
      }
    }
  }

  return ''
}

function buildMapUrls(client: ClientWithInstallmentsOption) {
  const lat =
    typeof client.latitude === 'number' && Number.isFinite(client.latitude)
      ? client.latitude
      : null
  const lng =
    typeof client.longitude === 'number' && Number.isFinite(client.longitude)
      ? client.longitude
      : null

  if (lat !== null && lng !== null) {
    const query = `${lat},${lng}`
    return {
      embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`,
      externalUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
      coordsLabel: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
    }
  }

  const fallbackQuery = (client.address || client.clientName || '').trim()
  if (!fallbackQuery) {
    return { embedUrl: null, externalUrl: null, coordsLabel: null }
  }

  return {
    embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(fallbackQuery)}&z=15&output=embed`,
    externalUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`,
    coordsLabel: null,
  }
}

function formatWithCommas(rawValue: string): string {
  const digitsOnly = rawValue.replace(/[^\d]/g, '')
  if (!digitsOnly) return ''
  return Number(digitsOnly).toLocaleString('en-US')
}

function parseRawDigits(formattedValue: string): string {
  return formattedValue.replace(/[^\d]/g, '')
}

export default function DailyCutForm({
  clients = [],
  client,
  defaultClientId = '',
  deliveryName,
  onSuccess,
}: DailyCutFormProps) {
  const phonesContext = DataPhones() as unknown as Record<string, unknown>
  const showAlert = phonesContext.showAlert as (msg: string, ok: boolean) => void

  const clientList = useMemo(() => {
    if (clients.length > 0) return clients
    return client ? [client] : []
  }, [clients, client])

  const [searchQuery, setSearchQuery] = useState<string>('')

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return clientList
    return clientList.filter((c) => {
      const nameMatch = c.clientName.toLowerCase().includes(q)
      const phoneMatch = (c.phone ?? '').toLowerCase().includes(q)
      const addressMatch = (c.address ?? '').toLowerCase().includes(q)
      const stuffMatch = (c.installments ?? []).some((inst) =>
        inst.stufName.toLowerCase().includes(q)
      )
      return nameMatch || phoneMatch || addressMatch || stuffMatch
    })
  }, [clientList, searchQuery])

  const [selectedClientId, setSelectedClientId] = useState<string>(
    defaultClientId || client?.id || clientList[0]?.id || ''
  )

  useEffect(() => {
    if (clientList.length === 0) {
      setSelectedClientId('')
      return
    }
    setSelectedClientId((prev) => {
      if (prev && clientList.some((c) => c.id === prev)) return prev
      if (defaultClientId && clientList.some((c) => c.id === defaultClientId)) {
        return defaultClientId
      }
      if (client?.id && clientList.some((c) => c.id === client.id)) {
        return client.id
      }
      return clientList[0].id
    })
  }, [clientList, defaultClientId, client?.id])

  // Keep selected client in sync when search narrows the list
  useEffect(() => {
    if (!searchQuery.trim() || filteredClients.length === 0) return
    if (!filteredClients.some((c) => c.id === selectedClientId)) {
      setSelectedClientId(filteredClients[0].id)
    }
  }, [searchQuery, filteredClients, selectedClientId])

  const activeClient = useMemo(() => {
    if (clientList.length === 0) return null
    return (
      filteredClients.find((c) => c.id === selectedClientId) ??
      clientList.find((c) => c.id === selectedClientId) ??
      filteredClients[0] ??
      clientList[0]
    )
  }, [clientList, filteredClients, selectedClientId])

  const installments = useMemo(
    () => activeClient?.installments ?? [],
    [activeClient]
  )

  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string>('')
  const [daysCount, setDaysCount] = useState<number>(1)
  const [amountInput, setAmountInput] = useState<string>('')
  const [noteInput, setNoteInput] = useState<string>('')
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [showMapModal, setShowMapModal] = useState<boolean>(false)
  const [coveredUntilMap, setCoveredUntilMap] = useState<Record<string, string>>({})

  const todayKey = useMemo(() => toLocalDayKey(new Date()), [])

  useEffect(() => {
    const firstDue =
      installments.find(
        (inst) =>
          Number(inst.remainingAmount || 0) > 0 &&
          inst.status !== 'COMPLETED' &&
          !getInstallmentCoverageEndKey(inst, todayKey, coveredUntilMap)
      ) ??
      installments.find(
        (inst) => Number(inst.remainingAmount || 0) > 0 && inst.status !== 'COMPLETED'
      ) ??
      installments[0] ??
      null

    const nextInstId = firstDue?.id ?? ''
    const daily = Number(firstDue?.dailyAmount || 0)
    setSelectedInstallmentId(nextInstId)
    setDaysCount(1)
    setAmountInput(firstDue ? String(daily) : '')
  }, [activeClient?.id, installments, todayKey, coveredUntilMap])

  const selectedInstallment = useMemo(() => {
    if (installments.length === 0) return null
    return (
      installments.find((i) => i.id === selectedInstallmentId) ?? installments[0]
    )
  }, [installments, selectedInstallmentId])

  const nextDueInstallment = useMemo(() => {
    return (
      installments.find(
        (inst) =>
          inst.id !== selectedInstallment?.id &&
          Number(inst.remainingAmount || 0) > 0 &&
          inst.status !== 'COMPLETED' &&
          !getInstallmentCoverageEndKey(inst, todayKey, coveredUntilMap)
      ) ?? null
    )
  }, [installments, selectedInstallment?.id, todayKey, coveredUntilMap])

  const todayPayment = useMemo(() => {
    if (!selectedInstallment?.dailyPays?.length) return null
    return (
      selectedInstallment.dailyPays.find(
        (pay) => toLocalDayKey(pay.createdAt) === todayKey
      ) ?? null
    )
  }, [selectedInstallment, todayKey])

  const coveredUntilForSelected = useMemo(
    () => getInstallmentCoverageEndKey(selectedInstallment, todayKey, coveredUntilMap),
    [selectedInstallment, todayKey, coveredUntilMap]
  )

  const isCoveredToday = useMemo(() => {
    if (todayPayment) return true
    return Boolean(coveredUntilForSelected && coveredUntilForSelected >= todayKey)
  }, [todayPayment, coveredUntilForSelected, todayKey])

  const remainingBefore = useMemo(
    () => Math.max(0, Number(selectedInstallment?.remainingAmount || 0)),
    [selectedInstallment]
  )

  const dailyAmount = useMemo(
    () => Math.max(0, Number(selectedInstallment?.dailyAmount || 0)),
    [selectedInstallment]
  )

  const estimatedDaysLeft = useMemo(() => {
    if (dailyAmount <= 0 || remainingBefore <= 0) return null
    return Math.ceil(remainingBefore / dailyAmount)
  }, [dailyAmount, remainingBefore])

  const parsedAmount = useMemo(() => {
    const raw = Number(amountInput.replace(/,/g, '').trim())
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0
  }, [amountInput])

  const safeDaysCount = Math.max(1, Math.floor(daysCount || 1))
  const todayDueReduction = useMemo(() => {
    if (parsedAmount <= 0) return 0
    return safeDaysCount > 1
      ? Math.round(parsedAmount / safeDaysCount)
      : parsedAmount
  }, [parsedAmount, safeDaysCount])

  const remainingAfter = useMemo(
    () => Math.max(0, remainingBefore - todayDueReduction),
    [remainingBefore, todayDueReduction]
  )

  const coveredThroughKey = useMemo(
    () => addDaysToDayKey(todayKey, safeDaysCount - 1),
    [todayKey, safeDaysCount]
  )

  const mapInfo = useMemo(
    () =>
      activeClient
        ? buildMapUrls(activeClient)
        : { embedUrl: null, externalUrl: null, coordsLabel: null },
    [activeClient]
  )

  const handleClientChange = (nextClientId: string) => {
    setSelectedClientId(nextClientId)
    const foundClient = clientList.find((c) => c.id === nextClientId)
    const insts = foundClient?.installments ?? []
    const firstInst =
      insts.find(
        (inst) =>
          Number(inst.remainingAmount || 0) > 0 &&
          inst.status !== 'COMPLETED' &&
          !getInstallmentCoverageEndKey(inst, todayKey, coveredUntilMap)
      ) ??
      insts.find(
        (inst) => Number(inst.remainingAmount || 0) > 0 && inst.status !== 'COMPLETED'
      ) ??
      insts[0] ??
      null
    setSelectedInstallmentId(firstInst?.id ?? '')
    setDaysCount(1)
    setAmountInput(firstInst ? String(Number(firstInst.dailyAmount || 0)) : '')
  }

  const handleInstallmentChange = (nextInstId: string) => {
    setSelectedInstallmentId(nextInstId)
    const foundInst = installments.find((i) => i.id === nextInstId)
    if (foundInst) {
      setDaysCount(1)
      setAmountInput(String(Number(foundInst.dailyAmount || 0)))
    }
  }

  const applyDaysCount = (nextDays: number) => {
    const clamped = Math.min(365, Math.max(1, Math.floor(nextDays || 1)))
    setDaysCount(clamped)
    if (dailyAmount > 0) {
      setAmountInput(String(dailyAmount * clamped))
    }
  }

  const handleDaysCountChange = (raw: string) => {
    const digits = Number(parseRawDigits(raw))
    applyDaysCount(Number.isFinite(digits) && digits > 0 ? digits : 1)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!activeClient || !selectedInstallment) {
      showAlert('يرجى اختيار المشترك والقسط أولاً', false)
      return
    }

    if (isCoveredToday) {
      showAlert(
        coveredUntilForSelected && coveredUntilForSelected >= todayKey
          ? `هذا القسط مغطى بدفع مقدم حتى ${coveredUntilForSelected}.`
          : 'تم تسجيل دفعة لهذا القسط اليوم بالفعل. يُسمح بدفعة واحدة فقط في اليوم.',
        false
      )
      return
    }

    if (parsedAmount <= 0) {
      showAlert('يرجى إدخال مبلغ صحيح أكبر من صفر', false)
      return
    }

    const effectiveDeliveryName = resolveCollectorName(deliveryName, phonesContext)
    const autoNote =
      safeDaysCount > 1
        ? `دفع مقدم لـ ${safeDaysCount} أيام (حتى ${coveredThroughKey})`
        : undefined
    const combinedNote =
      [noteInput.trim(), autoNote].filter(Boolean).join(' — ') || undefined

    setSubmitting(true)
    try {
      const res = await Record_Daily_Pay({
        installmentId: selectedInstallment.id,
        amountPaid: parsedAmount,
        advanceDays: safeDaysCount,
        deliveryName: effectiveDeliveryName || undefined,
        note: combinedNote,
      })

      if (!res.ok) {
        showAlert(res.error || 'فشل تسجيل الدفعة', false)
        return
      }

      const nextCoveredUntil =
        (res as { coveredThroughDate?: string }).coveredThroughDate ||
        coveredThroughKey
      setCoveredUntilMap((prev) => ({
        ...prev,
        [selectedInstallment.id]: nextCoveredUntil,
      }))

      setNoteInput('')
      setDaysCount(1)
      showAlert(
        safeDaysCount > 1
          ? `تم تسجيل الدفعة وتغطية ${safeDaysCount} أيام (حتى ${nextCoveredUntil})`
          : 'تم تسجيل الدفعة اليومية بنجاح',
        true
      )
      onSuccess?.()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء تسجيل الدفعة -- ' + msg, false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <form
        dir="rtl"
        onSubmit={handleSubmit}
        className="bg-gradient-to-b from-slate-50 to-white p-5 rounded-3xl border border-slate-200 shadow-lg space-y-4 text-right"
      >
        <div className="border-b border-slate-200/80 pb-3 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              تسجيل دفعة يومية (الخصم اليومي)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يمكن تسجيل دفعة ليوم واحد أو لعدة أيام مقدماً لتجاوز زيارة المندوب خلال الأيام المغطاة.
            </p>
          </div>
          {estimatedDaysLeft !== null && (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-100 text-sky-900 shrink-0">
              ~{estimatedDaysLeft} يوم متبقي
            </span>
          )}
        </div>

        {clientList.length === 0 ? (
          <div className="p-4 rounded-2xl bg-slate-50 border text-xs text-slate-500 text-center">
            لا يوجد مشتركين متاحين حالياً.
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="collectorClientSearch">بحث عن مشترك</Label>
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    مسح البحث ({filteredClients.length})
                  </button>
                )}
              </div>
              <input
                id="collectorClientSearch"
                type="search"
                name="collector_client_search"
                autoComplete="off"
                data-lpignore="true"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث بالاسم، رقم الهاتف، العنوان، أو المادة..."
                className="w-full p-2.5 border border-sky-200 rounded-xl bg-white text-slate-900 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="collectorClientSelect">اختر المشترك</Label>
              <select
                id="collectorClientSelect"
                value={activeClient?.id || ''}
                onChange={(e) => handleClientChange(e.target.value)}
                className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                {filteredClients.length === 0 ? (
                  <option value="" disabled>
                    لا توجد نتائج مطابقة للبحث
                  </option>
                ) : (
                  filteredClients.map((c) => {
                    const activeInsts = (c.installments ?? []).filter(
                      (i) => Number(i.remainingAmount || 0) > 0 && i.status !== 'COMPLETED'
                    )
                    const allCovered =
                      activeInsts.length > 0 &&
                      activeInsts.every((i) =>
                        Boolean(getInstallmentCoverageEndKey(i, todayKey, coveredUntilMap))
                      )
                    const latestCoverage = activeInsts.reduce((max, i) => {
                      const k = getInstallmentCoverageEndKey(i, todayKey, coveredUntilMap)
                      return k > max ? k : max
                    }, '')

                    return (
                      <option
                        key={c.id}
                        value={c.id}
                        className="bg-sky-50 text-black font-bold"
                      >
                        {c.clientName} {c.phone ? `(${c.phone})` : ''}
                        {allCovered && latestCoverage
                          ? ` — [مغطى حتى ${latestCoverage}]`
                          : ''}
                      </option>
                    )
                  })
                )}
              </select>

              {activeClient && (
                <div className="pt-1">
                  {activeClient.address || mapInfo.embedUrl ? (
                    <button
                      type="button"
                      onClick={() => setShowMapModal(true)}
                      className="w-full text-right p-2.5 rounded-xl bg-sky-50/80 hover:bg-sky-100/80 border border-sky-200 transition cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-sky-900 block">
                          العنوان (اضغط لعرض الموقع على الخريطة)
                        </span>
                        <span className="text-xs font-bold text-slate-800 block truncate">
                          {activeClient.address || 'عرض موقع المشترك على الخريطة'}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-blue-700 shrink-0">
                        عرض الخريطة 🗺️
                      </span>
                    </button>
                  ) : (
                    <p className="text-xs text-slate-500 px-1">
                      العنوان: غير مسجل
                    </p>
                  )}
                </div>
              )}
            </div>

            {isCoveredToday && (
              <div
                role="status"
                className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs font-bold space-y-2"
              >
                <div className="space-y-0.5">
                  <p>
                    {coveredUntilForSelected && coveredUntilForSelected > todayKey
                      ? `هذا القسط مغطى بدفع مقدم حتى ${coveredUntilForSelected}.`
                      : `تم تسجيل دفعة لهذا القسط اليوم بالفعل بمبلغ ${Number(todayPayment?.amountPaid || 0).toLocaleString('en-US')}.`}
                  </p>
                  <p className="text-[11px] text-amber-800 font-semibold">
                    لا يمكن تسجيل دفعة ثانية خلال الفترة المغطاة.
                  </p>
                </div>

                {nextDueInstallment && (
                  <button
                    type="button"
                    onClick={() => handleInstallmentChange(nextDueInstallment.id)}
                    className="px-3 py-1.5 rounded-lg bg-amber-200/80 hover:bg-amber-300/80 text-amber-950 text-[11px] font-bold transition cursor-pointer"
                  >
                    الانتقال إلى القسط المستحق: {nextDueInstallment.stufName}
                  </button>
                )}
              </div>
            )}

            {installments.length === 0 ? (
              <div className="p-4 rounded-2xl bg-slate-50 border text-xs text-slate-500 text-center">
                لا توجد أقساط مسجلة لهذا المشترك.
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="collectorInstallmentSelect">اختر القسط / المادة</Label>
                  <select
                    id="collectorInstallmentSelect"
                    value={selectedInstallment?.id || ''}
                    onChange={(e) => handleInstallmentChange(e.target.value)}
                    className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
                  >
                    {installments.map((inst) => {
                      const coveredUntil = getInstallmentCoverageEndKey(
                        inst,
                        todayKey,
                        coveredUntilMap
                      )
                      return (
                        <option
                          key={inst.id}
                          value={inst.id}
                          className="bg-sky-50 text-black font-bold"
                        >
                          {inst.stufName} — المتبقي:{' '}
                          {Number(inst.remainingAmount || 0).toLocaleString('en-US')}
                          {coveredUntil ? ` — [مغطى حتى ${coveredUntil}]` : ''}
                        </option>
                      )
                    })}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-slate-600 block">
                    اختيار سريع لعدد الأيام
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {DAY_PRESETS.map((preset) => {
                      const active = safeDaysCount === preset
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={isCoveredToday || submitting}
                          onClick={() => applyDaysCount(preset)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${active
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50'
                            }`}
                        >
                          {preset === 1 ? 'يوم واحد' : `${preset} يوم`}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="collectorDaysInput">عدد الأيام المدفوعة</Label>
                    <input
                      id="collectorDaysInput"
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      disabled={isCoveredToday || submitting}
                      value={String(daysCount)}
                      onChange={(e) => handleDaysCountChange(e.target.value)}
                      className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:opacity-60"
                    />
                    <p className="text-[11px] text-slate-500">
                      يغطي حتى: <strong className="text-slate-800">{coveredThroughKey}</strong>
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="collectorAmountInput">المبلغ المدفوع</Label>
                    <input
                      id="collectorAmountInput"
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      disabled={isCoveredToday || submitting}
                      value={formatWithCommas(amountInput)}
                      onChange={(e) => setAmountInput(parseRawDigits(e.target.value))}
                      placeholder="0"
                      className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:opacity-60"
                    />
                    <p className="text-[11px] text-slate-500">
                      الخصم المطبّق اليوم:{' '}
                      <strong className="text-slate-800">
                        {todayDueReduction.toLocaleString('en-US')}
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-2xl bg-slate-50 border text-center">
                    <p className="text-[11px] font-semibold text-slate-500">
                      المتبقي قبل الدفع
                    </p>
                    <p className="text-base font-bold text-slate-900 mt-0.5">
                      {remainingBefore.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-center">
                    <p className="text-[11px] font-semibold text-emerald-800">
                      المتبقي بعد خصم اليوم
                    </p>
                    <p className="text-base font-bold text-emerald-800 mt-0.5">
                      {remainingAfter.toLocaleString('en-US')}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="collectorNoteInput">ملاحظة (اختياري)</Label>
                  <input
                    id="collectorNoteInput"
                    type="text"
                    disabled={isCoveredToday || submitting}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="أضف ملاحظة إن وجدت..."
                    className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:opacity-60"
                  />
                </div>

                {isCoveredToday ? (
                  <div
                    aria-disabled="true"
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-sm text-center bg-slate-200 text-slate-700 border border-slate-300 select-none cursor-not-allowed"
                  >
                    {coveredUntilForSelected && coveredUntilForSelected > todayKey
                      ? `مغطى حتى ${coveredUntilForSelected}`
                      : 'تم الدفع اليوم بالفعل'}
                  </div>
                ) : (
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full font-bold cursor-pointer text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:bg-slate-300 disabled:text-slate-700 disabled:cursor-not-allowed"
                  >
                    {submitting
                      ? 'جاري الحفظ...'
                      : safeDaysCount > 1
                        ? `تأكيد استلام دفعة (${safeDaysCount} أيام)`
                        : 'تأكيد استلام الدفعة'}
                  </Button>
                )}
              </>
            )}
          </>
        )}
      </form>

      {showMapModal && activeClient && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setShowMapModal(false)}
        >
          <div
            dir="rtl"
            className="bg-white rounded-2xl shadow-2xl w-full max-w-xl p-5 space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  موقع المشترك: {activeClient.clientName}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {activeClient.address || 'بدون عنوان نصي'}
                </p>
                {mapInfo.coordsLabel && (
                  <p className="text-[11px] text-slate-500 mt-0.5" dir="ltr">
                    الإحداثيات: {mapInfo.coordsLabel}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowMapModal(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                إغلاق ✕
              </button>
            </div>

            {mapInfo.embedUrl ? (
              <div className="w-full h-72 rounded-xl overflow-hidden border bg-slate-100">
                <iframe
                  title={`خريطة ${activeClient.clientName}`}
                  src={mapInfo.embedUrl}
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-slate-50 border text-center text-xs text-slate-500">
                لا تتوفر إحداثيات أو عنوان لعرض الخريطة لهذا المشترك.
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {mapInfo.externalUrl ? (
                <a
                  href={mapInfo.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition"
                >
                  فتح في خرائط Google ↗
                </a>
              ) : (
                <span />
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => setShowMapModal(false)}
                className="text-xs font-bold cursor-pointer"
              >
                إغلاق
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}