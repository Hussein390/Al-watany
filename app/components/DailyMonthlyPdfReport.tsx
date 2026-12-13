'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toCanvas } from 'html-to-image'
import { jsPDF } from 'jspdf'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

export interface MonthlyReportDailyPay {
  id: string
  amountPaid: number
  deliveryName?: string | null
  note?: string | null
  createdAt: string | Date
}

export interface MonthlyReportInstallment {
  id: string
  stufName: string
  principalAmount?: number
  profitAmount?: number
  currentAmount?: number
  dailyAmount?: number
  remainingAmount?: number
  status?: string
  createdAt?: string | Date
  dailyPays?: MonthlyReportDailyPay[]
}

export interface MonthlyReportClient {
  id: string
  clientName: string
  clientImage?: string | null
  phone?: string | null
  address?: string | null
  createdAt?: string | Date
  installments?: MonthlyReportInstallment[]
}

export type DailyMonthlyReportMode = 'ALL_PREVIOUS_MONTHS' | 'SINGLE_CLIENT'

interface DailyMonthlyReportProps {
  clients?: MonthlyReportClient[] | null
  initialMode?: DailyMonthlyReportMode
  initialClientId?: string
  initialMonthKey?: string
  shopLogoUrl?: string
  shopName?: string
  onClose?: () => void
}

interface MonthOption {
  monthKey: string
  year: number
  monthIndex: number
  label: string
  isCurrentMonth: boolean
}

interface InstallmentSummaryItem {
  id: string
  stufName: string
  takenDateLabel: string
  totalPrice: number
  totalPaid: number
  remainingAmount: number
  dailyAmount: number
  status: string
}

function normalizeClientsList(input: unknown): MonthlyReportClient[] {
  if (Array.isArray(input)) return input as MonthlyReportClient[]
  if (input && typeof input === 'object') {
    const obj = input as { clients?: unknown; data?: unknown }
    if (Array.isArray(obj.clients)) return obj.clients as MonthlyReportClient[]
    if (Array.isArray(obj.data)) return obj.data as MonthlyReportClient[]
  }
  return []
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

function toMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`
}

function formatMonthLabel(year: number, monthIndex: number): string {
  const date = new Date(year, monthIndex, 1)
  if (Number.isNaN(date.getTime())) return toMonthKey(year, monthIndex)
  return date.toLocaleDateString('ar-IQ', {
    year: 'numeric',
    month: 'long',
  })
}

function formatShortDayLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number)
  if (!y || !m || !d) return dayKey
  const date = new Date(y, m - 1, d)
  if (Number.isNaN(date.getTime())) return dayKey
  return date.toLocaleDateString('ar-IQ', {
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

function formatFullDateLabel(value: string | Date | null | undefined): string {
  const d = parseSafeDate(value)
  if (!d) return 'غير محدد'
  return d.toLocaleDateString('ar-IQ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

function buildMonthOptions(clientsInput: unknown): MonthOption[] {
  const safeClients = normalizeClientsList(clientsInput)
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth()

  let earliestYear = currentYear
  let earliestMonth = Math.max(0, currentMonth - 5)

  for (const client of safeClients) {
    const cDate = parseSafeDate(client?.createdAt)
    if (cDate) {
      const y = cDate.getFullYear()
      const m = cDate.getMonth()
      if (y < earliestYear || (y === earliestYear && m < earliestMonth)) {
        earliestYear = y
        earliestMonth = m
      }
    }

    const installments = Array.isArray(client?.installments)
      ? client.installments
      : []

    for (const inst of installments) {
      const iDate = parseSafeDate(inst?.createdAt)
      if (iDate) {
        const y = iDate.getFullYear()
        const m = iDate.getMonth()
        if (y < earliestYear || (y === earliestYear && m < earliestMonth)) {
          earliestYear = y
          earliestMonth = m
        }
      }

      const dailyPays = Array.isArray(inst?.dailyPays) ? inst.dailyPays : []
      for (const pay of dailyPays) {
        const pDate = parseSafeDate(pay?.createdAt)
        if (pDate) {
          const y = pDate.getFullYear()
          const m = pDate.getMonth()
          if (y < earliestYear || (y === earliestYear && m < earliestMonth)) {
            earliestYear = y
            earliestMonth = m
          }
        }
      }
    }
  }

  const minAllowedDate = new Date(currentYear, currentMonth - 23, 1)
  const startDate = new Date(earliestYear, earliestMonth, 1)
  const effectiveStart = startDate < minAllowedDate ? minAllowedDate : startDate

  const options: MonthOption[] = []
  let y = currentYear
  let m = currentMonth

  while (
    y > effectiveStart.getFullYear() ||
    (y === effectiveStart.getFullYear() && m >= effectiveStart.getMonth())
  ) {
    options.push({
      monthKey: toMonthKey(y, m),
      year: y,
      monthIndex: m,
      label: formatMonthLabel(y, m),
      isCurrentMonth: y === currentYear && m === currentMonth,
    })

    m -= 1
    if (m < 0) {
      m = 11
      y -= 1
    }
  }

  return options
}

function getDaysInMonth(year: number, monthIndex: number): string[] {
  const now = new Date()
  const isCurrentMonth =
    year === now.getFullYear() && monthIndex === now.getMonth()
  const lastDay = isCurrentMonth
    ? now.getDate()
    : new Date(year, monthIndex + 1, 0).getDate()

  const keys: string[] = []
  for (let day = 1; day <= lastDay; day++) {
    keys.push(toDayKey(new Date(year, monthIndex, day)))
  }
  return keys
}

function getClientMonthBreakdown(
  client: MonthlyReportClient,
  monthOption: MonthOption
) {
  const daysInMonth = getDaysInMonth(monthOption.year, monthOption.monthIndex)
  const monthDaySet = new Set(daysInMonth)

  const paidAmountByDay = new Map<string, number>()
  let totalPaidInMonth = 0

  let overallTotalPrice = 0
  let overallTotalPaid = 0
  let overallRemaining = 0
  let overallProfit = 0

  const installmentSummaries: InstallmentSummaryItem[] = []
  const installments = Array.isArray(client?.installments)
    ? client.installments
    : []

  for (const inst of installments) {
    const profitAmount = Number(inst.profitAmount || 0)
    const totalPrice = Number(inst.principalAmount || 0) + profitAmount
    const totalPaid = Number(inst.currentAmount || 0)
    const remainingAmount = Math.max(
      0,
      inst.remainingAmount !== undefined && inst.remainingAmount !== null
        ? Number(inst.remainingAmount)
        : totalPrice - totalPaid
    )

    overallTotalPrice += totalPrice
    overallTotalPaid += totalPaid
    overallRemaining += remainingAmount
    overallProfit += profitAmount

    installmentSummaries.push({
      id: inst.id,
      stufName: inst.stufName || 'مادة غير مسماة',
      takenDateLabel: formatFullDateLabel(inst.createdAt ?? client.createdAt),
      totalPrice,
      totalPaid,
      remainingAmount,
      dailyAmount: Number(inst.dailyAmount || 0),
      status: inst.status || '',
    })

    const dailyPays = Array.isArray(inst?.dailyPays) ? inst.dailyPays : []
    for (const pay of dailyPays) {
      const dayKey = toDayKey(pay.createdAt)
      if (!monthDaySet.has(dayKey)) continue
      const amt = Number(pay.amountPaid) || 0
      totalPaidInMonth += amt
      paidAmountByDay.set(dayKey, (paidAmountByDay.get(dayKey) ?? 0) + amt)
    }
  }

  const dayEntries = daysInMonth.map((dayKey) => {
    const amount = paidAmountByDay.get(dayKey) ?? 0
    return {
      dayKey,
      label: formatShortDayLabel(dayKey),
      isPaid: amount > 0,
      amount,
    }
  })

  const unpaidDays = dayEntries.filter((d) => !d.isPaid)
  const paidDaysCount = dayEntries.length - unpaidDays.length

  const earliestTakenDate =
    installmentSummaries[0]?.takenDateLabel ||
    formatFullDateLabel(client.createdAt)

  return {
    clientId: client.id,
    clientName: client.clientName,
    clientImage: client.clientImage,
    phone: client.phone || '',
    address: client.address || '',
    earliestTakenDate,
    installmentNames: installments
      .map((i) => i.stufName)
      .filter(Boolean)
      .join('، '),
    installmentSummaries,
    overallTotalPrice,
    overallTotalPaid,
    overallRemaining,
    overallProfit,
    totalPaidInMonth,
    paidDaysCount,
    unpaidDays,
    dayEntries,
  }
}

export default function DailyMonthlyReport({
  clients,
  initialMode = 'ALL_PREVIOUS_MONTHS',
  initialClientId = '',
  initialMonthKey = '',
  shopLogoUrl = '/azal-logo.jpg',
  shopName = 'أزل',
  onClose,
}: DailyMonthlyReportProps) {
  const reportSheetRef = useRef<HTMLDivElement | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  const safeClients = useMemo(() => normalizeClientsList(clients), [clients])

  const monthOptions = useMemo(
    () => buildMonthOptions(safeClients),
    [safeClients]
  )
  const previousMonthOptions = useMemo(
    () => monthOptions.filter((m) => !m.isCurrentMonth),
    [monthOptions]
  )

  const [mode, setMode] = useState<DailyMonthlyReportMode>(initialMode)
  const [selectedPreviousMonthKey, setSelectedPreviousMonthKey] = useState<string>(
    () =>
      initialMonthKey &&
        previousMonthOptions.some((m) => m.monthKey === initialMonthKey)
        ? initialMonthKey
        : previousMonthOptions[0]?.monthKey || ''
  )
  const [pdfClientId, setPdfClientId] = useState<string>(
    () => initialClientId || safeClients[0]?.id || ''
  )
  const [pdfMonthKey, setPdfMonthKey] = useState<string>(
    () => initialMonthKey || monthOptions[0]?.monthKey || ''
  )

  useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  const lastAppliedInitialClientIdRef = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (
      initialClientId &&
      initialClientId !== lastAppliedInitialClientIdRef.current
    ) {
      lastAppliedInitialClientIdRef.current = initialClientId
      setPdfClientId(initialClientId)
      return
    }

    const hasCurrentClient = safeClients.some((c) => c.id === pdfClientId)
    if (!hasCurrentClient && safeClients[0]?.id) {
      setPdfClientId(safeClients[0].id)
    }
  }, [initialClientId, safeClients, pdfClientId])

  useEffect(() => {
    if (initialMonthKey) {
      setPdfMonthKey(initialMonthKey)
      if (previousMonthOptions.some((m) => m.monthKey === initialMonthKey)) {
        setSelectedPreviousMonthKey(initialMonthKey)
      }
    } else {
      if (!pdfMonthKey && monthOptions[0]?.monthKey) {
        setPdfMonthKey(monthOptions[0].monthKey)
      }
      if (!selectedPreviousMonthKey && previousMonthOptions[0]?.monthKey) {
        setSelectedPreviousMonthKey(previousMonthOptions[0].monthKey)
      }
    }
  }, [
    initialMonthKey,
    monthOptions,
    previousMonthOptions,
    pdfMonthKey,
    selectedPreviousMonthKey,
  ])

  const activePreviousMonthOption = useMemo(() => {
    return (
      previousMonthOptions.find((m) => m.monthKey === selectedPreviousMonthKey) ??
      previousMonthOptions[0] ??
      null
    )
  }, [previousMonthOptions, selectedPreviousMonthKey])

  const previousMonthPaidClientsRows = useMemo(() => {
    if (!activePreviousMonthOption) return []
    return safeClients
      .map((client) => getClientMonthBreakdown(client, activePreviousMonthOption))
      .filter((row) => row.totalPaidInMonth > 0)
  }, [safeClients, activePreviousMonthOption])

  const activePdfMonthOption = useMemo(() => {
    return (
      monthOptions.find((m) => m.monthKey === pdfMonthKey) ??
      monthOptions[0] ??
      null
    )
  }, [monthOptions, pdfMonthKey])

  const activePdfClient = useMemo(() => {
    return safeClients.find((c) => c.id === pdfClientId) ?? safeClients[0] ?? null
  }, [safeClients, pdfClientId])

  const singleClientMonthReport = useMemo(() => {
    if (!activePdfClient || !activePdfMonthOption) return null
    return getClientMonthBreakdown(activePdfClient, activePdfMonthOption)
  }, [activePdfClient, activePdfMonthOption])



  const handleDownloadPdfFile = async () => {
    const el = reportSheetRef.current
    if (!el || downloadingPdf) return

    setDownloadingPdf(true)
    try {
      const canvas = await toCanvas(el, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: true,
        filter: (node) => {
          if (node instanceof HTMLElement && node.dataset.pdfIgnore === 'true') {
            return false
          }
          return true
        },
      })

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      })

      const pageWidth = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      const margin = 8
      const printableWidth = pageWidth - margin * 2
      const printableHeight = pageHeight - margin * 2

      const pageCanvasHeightPx = Math.floor(
        (canvas.width * printableHeight) / printableWidth
      )
      let renderedHeightPx = 0
      let pageIndex = 0

      while (renderedHeightPx < canvas.height) {
        const sliceHeightPx = Math.min(
          pageCanvasHeightPx,
          canvas.height - renderedHeightPx
        )

        const pageCanvas = document.createElement('canvas')
        pageCanvas.width = canvas.width
        pageCanvas.height = sliceHeightPx

        const ctx = pageCanvas.getContext('2d')
        if (ctx) {
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height)
          ctx.drawImage(
            canvas,
            0,
            renderedHeightPx,
            canvas.width,
            sliceHeightPx,
            0,
            0,
            canvas.width,
            sliceHeightPx
          )
        }

        const sliceImgData = pageCanvas.toDataURL('image/png')
        const sliceHeightMm = (sliceHeightPx * printableWidth) / canvas.width

        if (pageIndex > 0) {
          pdf.addPage()
        }
        pdf.addImage(
          sliceImgData,
          'PNG',
          margin,
          margin,
          printableWidth,
          sliceHeightMm
        )

        renderedHeightPx += sliceHeightPx
        pageIndex += 1
      }

      const safeName = (singleClientMonthReport?.clientName || 'report').replace(
        /[\\/:*?"<>|]+/g,
        '-'
      )
      const fileName =
        mode === 'SINGLE_CLIENT' && singleClientMonthReport
          ? `A4-report-${safeName}-${activePdfMonthOption?.monthKey || 'month'}.pdf`
          : `A4-monthly-report-${activePreviousMonthOption?.monthKey || 'previous-month'}.pdf`

      pdf.save(fileName)
    } finally {
      setDownloadingPdf(false)
    }
  }

  return (
    <div dir="rtl" className="space-y-5 text-right">
      {/* A4 Print Page Rules */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }

          html,
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          table {
            page-break-inside: auto;
          }

          tr,
          .break-inside-avoid {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>

      {/* Screen-only Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 print:hidden">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            تقارير الدفعات الشهرية (طباعة A4 / حفظ PDF)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تقرير A4 متكامل يعرض السعر الكلي، تاريخ الاشتراك، المدفوع، والمتبقي لكل مشترك.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => void handleDownloadPdfFile()}
            disabled={downloadingPdf}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
          >
            {downloadingPdf ? 'جاري تجهيز ملف A4...' : 'تحميل PDF (A4) ⬇️'}
          </Button>


          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="text-sm font-bold text-slate-500 hover:text-slate-900 px-2 cursor-pointer"
            >
              إغلاق ✕
            </button>
          )}
        </div>
      </div>

      {/* Screen-only Mode Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-xl border print:hidden">
        <button
          type="button"
          onClick={() => setMode('ALL_PREVIOUS_MONTHS')}
          className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${mode === 'ALL_PREVIOUS_MONTHS'
            ? 'bg-blue-600 text-white'
            : 'text-slate-700 hover:bg-white/70'
            }`}
        >
          تقارير الأشهر السابقة (جميع العملاء الدافعين)
        </button>

        <button
          type="button"
          onClick={() => setMode('SINGLE_CLIENT')}
          className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${mode === 'SINGLE_CLIENT'
            ? 'bg-blue-600 text-white'
            : 'text-slate-700 hover:bg-white/70'
            }`}
        >
          تقرير A4 لمشترك محدد (الشهر الحالي أو السابق)
        </button>
      </div>

      {/* A4 Report Sheet Target for Direct PDF Download & A4 Print */}
      <div
        ref={reportSheetRef}
        className="w-full max-w-[210mm] mx-auto rounded-2xl border border-slate-200 shadow-xl bg-white p-6 space-y-5 text-black print:w-full print:max-w-none print:shadow-none print:border-0 print:p-0"
      >
        {/* A4 Header Banner with Rounded Shop Emblem */}
        <div className="rounded-xl border border-slate-300 bg-slate-50 shadow-lg p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <img
              src={shopLogoUrl}
              alt={shopName}
              className="w-16 h-16 rounded-full object-cover border-2 border-white bg-white shrink-0"
            />
            <div>
              <p className="text-xs font-semibold">
                مركز {shopName} — كشف حساب الأقساط الشهري
              </p>
              <h3 className="text-lg font-bold mt-0.5">
                {mode === 'ALL_PREVIOUS_MONTHS'
                  ? `العملاء الدافعون والأيام غير المدفوعة — ${activePreviousMonthOption?.label || ''
                  }`
                  : `كشف حساب المشترك — ${activePdfMonthOption?.label || ''}`}
              </h3>
            </div>
          </div>
        </div>

        {/* Mode 1: All Clients Who Paid in Selected Previous Month */}
        {mode === 'ALL_PREVIOUS_MONTHS' && (
          <div className="space-y-4">
            <div className="space-y-1 print:hidden" data-pdf-ignore="true">
              <Label htmlFor="prevMonthSelect">اختر الشهر السابق</Label>
              {previousMonthOptions.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  لا توجد أشهر سابقة متاحة حالياً.
                </p>
              ) : (
                <select
                  id="prevMonthSelect"
                  value={activePreviousMonthOption?.monthKey || ''}
                  onChange={(e) => setSelectedPreviousMonthKey(e.target.value)}
                  className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
                >
                  {previousMonthOptions.map((m) => (
                    <option key={m.monthKey} value={m.monthKey}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activePreviousMonthOption && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-bold border-b-2 border-blue-700 pb-2 text-blue-950">
                  <span>
                    عدد العملاء الدافعين:{' '}
                    {previousMonthPaidClientsRows.length.toLocaleString('en-US')}
                  </span>
                  <span>الشهر: {activePreviousMonthOption.label}</span>
                </div>

                {previousMonthPaidClientsRows.length === 0 ? (
                  <div className="p-6 rounded-xl bg-white border border-blue-300 text-center text-sm font-bold text-black">
                    لا توجد دفعات مسجلة للعملاء في {activePreviousMonthOption.label}.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {previousMonthPaidClientsRows.map((row) => (
                      <div
                        key={row.clientId}
                        className="p-4 rounded-xl border border-blue-300 bg-white space-y-3 break-inside-avoid"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 pb-2.5">
                          <div className="flex items-center gap-3">
                            {row.clientImage ? (
                              <img
                                src={row.clientImage}
                                alt={row.clientName}
                                className="w-12 h-12 rounded-full object-cover border border-blue-700 shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-full bg-blue-700 text-white font-bold flex items-center justify-center text-sm shrink-0">
                                {row.clientName.slice(0, 1)}
                              </div>
                            )}

                            <div>
                              <p className="font-bold text-sm text-blue-950">
                                {row.clientName}{' '}
                                {row.phone ? (
                                  <span
                                    className="text-xs font-normal text-black"
                                    dir="ltr"
                                  >
                                    ({row.phone})
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-xs text-slate-700">
                                تاريخ الاشتراك: <strong>{row.earliestTakenDate}</strong>
                                {row.installmentNames
                                  ? ` • المواد: ${row.installmentNames}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="text-xs font-bold text-left flex flex-wrap items-center gap-1.5">
                            <span className="px-2.5 py-1 rounded-md bg-blue-700 text-white border border-blue-700">
                              مدفوع الشهر: {row.totalPaidInMonth.toLocaleString('en-US')}
                            </span>
                            <span className="px-2.5 py-1 rounded-md bg-red-50 text-red-800 border border-red-300">
                              غير مدفوعة: {row.unpaidDays.length.toLocaleString('en-US')}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center text-xs">
                          <div className="p-2 rounded-lg bg-slate-50 border border-slate-300">
                            <p className="text-slate-600">السعر الكلي (عند الاشتراك)</p>
                            <p className="font-bold text-black text-sm mt-0.5">
                              {row.overallTotalPrice.toLocaleString('en-US')}
                            </p>
                          </div>
                          <div className="p-2 rounded-lg bg-blue-50 border border-blue-300">
                            <p className="text-blue-900">إجمالي ما دفعه</p>
                            <p className="font-bold text-blue-800 text-sm mt-0.5">
                              {row.overallTotalPaid.toLocaleString('en-US')}
                            </p>
                          </div>
                          <div className="p-2 rounded-lg bg-red-50 border border-red-300">
                            <p className="text-red-900">المبلغ المتبقي</p>
                            <p className="font-bold text-red-800 text-sm mt-0.5">
                              {row.overallRemaining.toLocaleString('en-US')}
                            </p>
                          </div>

                        </div>

                        {row.unpaidDays.length === 0 ? (
                          <p className="text-xs font-bold text-blue-900">
                            تم الدفع في جميع أيام الشهر.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                            {row.unpaidDays.map((d) => (
                              <div
                                key={d.dayKey}
                                className="px-3 py-1.5 rounded-lg bg-red-50/70 border border-red-300 flex items-center justify-between text-xs"
                              >
                                <span className="font-semibold text-black">
                                  {d.label}
                                </span>
                                <span className="font-bold text-red-800">
                                  غير مدفوع
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Mode 2: Single Client A4 PDF (Current Month or Any Previous Month) */}
        {mode === 'SINGLE_CLIENT' && (
          <div className="space-y-4">
            <div
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 print:hidden"
              data-pdf-ignore="true"
            >
              <div className="space-y-1">
                <Label htmlFor="pdfSpecificClientSelect">اختر المشترك</Label>
                <select
                  id="pdfSpecificClientSelect"
                  value={pdfClientId}
                  onChange={(e) => setPdfClientId(e.target.value)}
                  className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
                >
                  {safeClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.clientName} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="pdfSpecificMonthSelect">
                  اختر الشهر (الحالي أو السابق)
                </Label>
                <select
                  id="pdfSpecificMonthSelect"
                  value={activePdfMonthOption?.monthKey || ''}
                  onChange={(e) => setPdfMonthKey(e.target.value)}
                  className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
                >
                  {monthOptions.map((m) => (
                    <option key={m.monthKey} value={m.monthKey}>
                      {m.label}{' '}
                      {m.isCurrentMonth ? '(الشهر الحالي)' : '(شهر سابق)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {singleClientMonthReport && activePdfMonthOption ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-blue-700 pb-3">
                  <div className="flex items-center gap-3">
                    {singleClientMonthReport.clientImage ? (
                      <img
                        src={singleClientMonthReport.clientImage}
                        alt={singleClientMonthReport.clientName}
                        className="w-14 h-14 rounded-full object-cover border-2 border-blue-700 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-blue-700 text-white font-bold flex items-center justify-center text-lg shrink-0">
                        {singleClientMonthReport.clientName.slice(0, 1)}
                      </div>
                    )}

                    <div className="space-y-0.5">
                      <h4 className="text-base font-bold text-blue-950">
                        {singleClientMonthReport.clientName}
                      </h4>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-black">
                        {singleClientMonthReport.phone && (
                          <span dir="ltr">{singleClientMonthReport.phone}</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-700">
                        الشهر: <strong>{activePdfMonthOption.label}</strong> • تاريخ
                        الاشتراك:{' '}
                        <strong>{singleClientMonthReport.earliestTakenDate}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="text-xs font-bold flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-md bg-blue-700 text-white border border-blue-700">
                      مدفوع الشهر:{' '}
                      {singleClientMonthReport.totalPaidInMonth.toLocaleString('en-US')}
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-950 border border-blue-400">
                      أيام مدفوعة:{' '}
                      {singleClientMonthReport.paidDaysCount.toLocaleString('en-US')}
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-red-50 text-red-800 border border-red-300">
                      أيام غير مدفوعة:{' '}
                      {singleClientMonthReport.unpaidDays.length.toLocaleString('en-US')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-300">
                    <p className="text-xs font-semibold text-slate-600">
                      المبلغ الكلي عند الاشتراك
                    </p>
                    <p className="text-base font-bold text-black mt-1">
                      {singleClientMonthReport.overallTotalPrice.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-400">
                    <p className="text-xs font-semibold text-blue-900">
                      إجمالي المدفوع (الواصل)
                    </p>
                    <p className="text-base font-bold text-blue-800 mt-1">
                      {singleClientMonthReport.overallTotalPaid.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-red-50 border border-red-300">
                    <p className="text-xs font-semibold text-red-900">
                      المبلغ المتبقي (الباقي)
                    </p>
                    <p className="text-base font-bold text-red-800 mt-1">
                      {singleClientMonthReport.overallRemaining.toLocaleString('en-US')}
                    </p>
                  </div>

                </div>

                {singleClientMonthReport.installmentSummaries.length > 0 && (
                  <div className="rounded-xl border border-slate-300 overflow-hidden">
                    <table
                      dir="rtl"
                      className="w-full text-xs text-right border-collapse"
                    >
                      <thead>
                        <tr className="bg-blue-700 text-white font-bold">
                          <th className="p-2.5 border-b border-blue-800">
                            المادة / القسط
                          </th>
                          <th className="p-2.5 border-b border-blue-800">
                            تاريخ الاشتراك
                          </th>
                          <th className="p-2.5 border-b border-blue-800">
                            السعر الكلي
                          </th>
                          <th className="p-2.5 border-b border-blue-800">
                            القسط اليومي
                          </th>
                          <th className="p-2.5 border-b border-blue-800">
                            المدفوع
                          </th>
                          <th className="p-2.5 border-b border-blue-800">
                            المتبقي
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {singleClientMonthReport.installmentSummaries.map((item, idx) => (
                          <tr
                            key={item.id}
                            className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
                          >
                            <td className="p-2.5 border-b border-slate-200 font-bold text-black">
                              {item.stufName}
                            </td>
                            <td className="p-2.5 border-b border-slate-200 text-slate-700">
                              {item.takenDateLabel}
                            </td>
                            <td className="p-2.5 border-b border-slate-200 font-bold text-black">
                              {item.totalPrice.toLocaleString('en-US')}
                            </td>
                            <td className="p-2.5 border-b border-slate-200 text-blue-900 font-semibold">
                              {item.dailyAmount.toLocaleString('en-US')}
                            </td>
                            <td className="p-2.5 border-b border-slate-200 font-bold text-blue-800">
                              {item.totalPaid.toLocaleString('en-US')}
                            </td>
                            <td className="p-2.5 border-b border-slate-200 font-bold text-red-800">
                              {item.remainingAmount.toLocaleString('en-US')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="space-y-2">
                  <h5 className="text-xs font-bold text-blue-950">
                    سجل الأيام لشهر {activePdfMonthOption.label}
                  </h5>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {singleClientMonthReport.dayEntries.map((d) => (
                      <div
                        key={d.dayKey}
                        className={`px-3 py-1.5 rounded-lg border flex items-center justify-between text-xs break-inside-avoid ${d.isPaid
                          ? 'bg-blue-50 border-blue-400 text-black'
                          : 'bg-red-50 border-red-300 text-black'
                          }`}
                      >
                        <span className="font-semibold">{d.label}</span>
                        {d.isPaid ? (
                          <span className="font-bold text-blue-800">
                            مدفوع ({d.amount.toLocaleString('en-US')})
                          </span>
                        ) : (
                          <span className="font-bold text-red-800">
                            غير مدفوع
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-white border text-center text-sm text-slate-500">
                لا توجد بيانات لعرضها.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}