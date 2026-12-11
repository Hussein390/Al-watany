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

function toLocalDayKey(value: string | Date | null | undefined): string {
  if (!value) return ''
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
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

  const activeClient = useMemo(() => {
    if (clientList.length === 0) return null
    return clientList.find((c) => c.id === selectedClientId) ?? clientList[0]
  }, [clientList, selectedClientId])

  const installments = useMemo(
    () => activeClient?.installments ?? [],
    [activeClient]
  )

  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string>('')
  const [amountInput, setAmountInput] = useState<string>('')
  const [noteInput, setNoteInput] = useState<string>('')
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [showMapModal, setShowMapModal] = useState<boolean>(false)

  useEffect(() => {
    const firstActive =
      installments.find(
        (inst) => Number(inst.remainingAmount || 0) > 0 && inst.status !== 'COMPLETED'
      ) ??
      installments[0] ??
      null

    setSelectedInstallmentId(firstActive?.id ?? '')
    setAmountInput(firstActive ? String(Number(firstActive.dailyAmount || 0)) : '')
  }, [activeClient?.id, installments])

  const selectedInstallment = useMemo(() => {
    if (installments.length === 0) return null
    return (
      installments.find((i) => i.id === selectedInstallmentId) ?? installments[0]
    )
  }, [installments, selectedInstallmentId])

  const todayKey = useMemo(() => toLocalDayKey(new Date()), [])

  const todayPayment = useMemo(() => {
    if (!selectedInstallment?.dailyPays?.length) return null
    return (
      selectedInstallment.dailyPays.find(
        (pay) => toLocalDayKey(pay.createdAt) === todayKey
      ) ?? null
    )
  }, [selectedInstallment, todayKey])

  const hasPaidToday = Boolean(todayPayment)

  const remainingBefore = useMemo(
    () => Math.max(0, Number(selectedInstallment?.remainingAmount || 0)),
    [selectedInstallment]
  )

  const parsedAmount = useMemo(() => {
    const raw = Number(amountInput.replace(/,/g, '').trim())
    return Number.isFinite(raw) && raw > 0 ? raw : 0
  }, [amountInput])

  const remainingAfter = useMemo(
    () => Math.max(0, remainingBefore - parsedAmount),
    [remainingBefore, parsedAmount]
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
        (inst) => Number(inst.remainingAmount || 0) > 0 && inst.status !== 'COMPLETED'
      ) ??
      insts[0] ??
      null
    setSelectedInstallmentId(firstInst?.id ?? '')
    setAmountInput(firstInst ? String(Number(firstInst.dailyAmount || 0)) : '')
  }

  const handleInstallmentChange = (nextInstId: string) => {
    setSelectedInstallmentId(nextInstId)
    const foundInst = installments.find((i) => i.id === nextInstId)
    if (foundInst) {
      setAmountInput(String(Number(foundInst.dailyAmount || 0)))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!activeClient || !selectedInstallment) {
      showAlert('يرجى اختيار المشترك والقسط أولاً', false)
      return
    }

    if (hasPaidToday) {
      showAlert(
        'تم تسجيل دفعة لهذا القسط اليوم بالفعل. يُسمح بدفعة واحدة فقط في اليوم.',
        false
      )
      return
    }

    if (parsedAmount <= 0) {
      showAlert('يرجى إدخال مبلغ صحيح أكبر من صفر', false)
      return
    }

    const effectiveDeliveryName = resolveCollectorName(deliveryName, phonesContext)

    setSubmitting(true)
    try {
      const res = await Record_Daily_Pay({
        installmentId: selectedInstallment.id,
        amountPaid: parsedAmount,
        deliveryName: effectiveDeliveryName || undefined,
        note: noteInput.trim() || undefined,
      })

      if (!res.ok) {
        showAlert(res.error || 'فشل تسجيل الدفعة', false)
        return
      }

      setNoteInput('')
      showAlert('تم تسجيل الدفعة اليومية بنجاح', true)
      onSuccess?.()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء تسجيل الدفعة -- ' + msg, false)
    } finally {
      setSubmitting(false)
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

  return (
    <>
      <form
        dir="rtl"
        onSubmit={handleSubmit}
        className="bg-white p-5 rounded-2xl border shadow-sm space-y-4 text-right"
      >
        <div className="border-b pb-3">
          <h2 className="text-lg font-bold text-slate-900">
            تسجيل دفعة يومية (الخصم اليومي)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            يُسمح بتسجيل دفعة واحدة فقط لكل قسط خلال اليوم الواحد.
          </p>
        </div>

        {clientList.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 border text-xs text-slate-500 text-center">
            لا يوجد مشتركين متاحين حالياً.
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="collectorClientSelect">اختر المشترك</Label>
              <select
                id="collectorClientSelect"
                value={activeClient?.id || ''}
                onChange={(e) => handleClientChange(e.target.value)}
                className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                {clientList.map((c) => (
                  <option
                    key={c.id}
                    value={c.id}
                    className="bg-sky-50 text-black font-bold"
                  >
                    {c.clientName} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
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

            {hasPaidToday && todayPayment && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold space-y-1">
                <p>
                  تم تسجيل دفعة لهذا القسط اليوم بالفعل بمبلغ{' '}
                  <span className="text-emerald-800">
                    {Number(todayPayment.amountPaid || 0).toLocaleString('en-US')}
                  </span>
                  .
                </p>
                <p className="text-[11px] text-amber-800 font-semibold">
                  لا يمكن تسجيل دفعة ثانية لنفس القسط في نفس اليوم.
                </p>
              </div>
            )}

            {installments.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border text-xs text-slate-500 text-center">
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
                    {installments.map((inst) => (
                      <option
                        key={inst.id}
                        value={inst.id}
                        className="bg-sky-50 text-black font-bold"
                      >
                        {inst.stufName} — المتبقي:{' '}
                        {Number(inst.remainingAmount || 0).toLocaleString('en-US')}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border text-center">
                    <p className="text-[11px] font-semibold text-slate-500">
                      المتبقي قبل الدفع
                    </p>
                    <p className="text-base font-bold text-slate-900 mt-0.5">
                      {remainingBefore.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-center">
                    <p className="text-[11px] font-semibold text-emerald-800">
                      المتبقي بعد الدفع
                    </p>
                    <p className="text-base font-bold text-emerald-800 mt-0.5">
                      {remainingAfter.toLocaleString('en-US')}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="collectorAmountInput">المبلغ المدفوع</Label>
                  <input
                    id="collectorAmountInput"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    disabled={hasPaidToday || submitting}
                    value={formatWithCommas(amountInput)}
                    onChange={(e) => setAmountInput(parseRawDigits(e.target.value))}
                    placeholder="0"
                    className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:opacity-60"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="collectorNoteInput">ملاحظة (اختياري)</Label>
                  <input
                    id="collectorNoteInput"
                    type="text"
                    disabled={hasPaidToday || submitting}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="أضف ملاحظة إن وجدت..."
                    className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:opacity-60"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={hasPaidToday || submitting}
                  className="w-full font-bold cursor-pointer text-white bg-blue-400 hover:bg-blue-500 hover:ease-in-out disabled:cursor-not-allowed"
                >
                  {hasPaidToday
                    ? 'تم الدفع اليوم بالفعل'
                    : submitting
                      ? 'جاري الحفظ...'
                      : 'تأكيد استلام الدفعة'}
                </Button>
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