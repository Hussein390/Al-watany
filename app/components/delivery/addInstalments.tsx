'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Add_Installment_Only, Get_Clients } from '@/backend/delivery'
import { DataPhones } from '../DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import imageCompression from 'browser-image-compression'

export interface ClientOption {
  id: string
  clientName: string
  phone?: string | null
}

interface AddInstallmentFormProps {
  clients?: ClientOption[]
  defaultClientId?: string
  onSuccess?: () => void
}

function normalizeDigits(raw: string): string {
  const arabicDigitsMap: Record<string, string> = {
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
    .replace(/[٠-٩]/g, (d) => arabicDigitsMap[d] ?? d)
    .replace(/\D/g, '')
}

function formatWithCommas(raw: string): string {
  const digitsOnly = normalizeDigits(raw)
  if (!digitsOnly) return ''
  const normalized = digitsOnly.replace(/^0+(?=\d)/, '')
  return Number(normalized).toLocaleString('en-US')
}

function stripCommas(formatted: string): string {
  return normalizeDigits(formatted)
}

async function uploadImageToSupabase(file: File): Promise<string> {
  const formData = new FormData()
  formData.append('file', file)

  const res = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  })

  const data = await res.json()
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || 'فشل رفع الصورة إلى Supabase')
  }

  return data.url as string
}

export default function AddInstallmentForm({
  clients = [],
  defaultClientId = '',
  onSuccess,
}: AddInstallmentFormProps) {
  const { showAlert, getTasks } = DataPhones()

  const [clientOptions, setClientOptions] = useState<ClientOption[]>(clients)
  const [loadingClients, setLoadingClients] = useState(clients.length === 0)
  const [searchQuery, setSearchQuery] = useState('')
  const [clientId, setClientId] = useState(defaultClientId || clients[0]?.id || '')
  const [stufName, setStufName] = useState('')
  const [isReceived, setIsReceived] = useState(false)

  const [principalAmount, setPrincipalAmount] = useState('340000')
  const [profitAmount, setProfitAmount] = useState('80000')
  const [currentAmount, setCurrentAmount] = useState('0')
  const [dailyAmount, setDailyAmount] = useState('5000')

  const [proposalFile, setProposalFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (clients.length > 0) {
      setClientOptions(clients)
      setLoadingClients(false)
      setClientId((prev) => {
        if (prev && clients.some((c) => c.id === prev)) return prev
        if (defaultClientId && clients.some((c) => c.id === defaultClientId)) {
          return defaultClientId
        }
        return clients[0].id
      })
      return
    }

    const envId = localStorage.getItem('envId')
    if (!envId) {
      setLoadingClients(false)
      return
    }

    let cancelled = false
      ; (async () => {
        setLoadingClients(true)
        const res = await Get_Clients(envId)
        if (!cancelled && res.ok) {
          const loaded = (res.clients ?? []) as ClientOption[]
          setClientOptions(loaded)
          if (loaded.length > 0) {
            setClientId((prev) => {
              if (prev && loaded.some((c) => c.id === prev)) return prev
              if (defaultClientId && loaded.some((c) => c.id === defaultClientId)) {
                return defaultClientId
              }
              return loaded[0].id
            })
          }
        }
        if (!cancelled) {
          setLoadingClients(false)
        }
      })()

    return () => {
      cancelled = true
    }
  }, [clients, defaultClientId])

  useEffect(() => {
    if (defaultClientId && clientOptions.some((c) => c.id === defaultClientId)) {
      setClientId(defaultClientId)
    }
  }, [defaultClientId, clientOptions])

  // Pure front-end quick search by name, phone number, or ID
  const filteredClients = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase()
    if (!trimmed) return clientOptions

    const digitQuery = normalizeDigits(trimmed)

    return clientOptions.filter((c) => {
      const nameMatch = c.clientName.toLowerCase().includes(trimmed)
      const idMatch = c.id.toLowerCase().includes(trimmed)
      const phoneRaw = c.phone?.toLowerCase() || ''
      const phoneTextMatch = phoneRaw.includes(trimmed)
      const phoneDigits = normalizeDigits(c.phone || '')
      const phoneDigitMatch =
        digitQuery.length > 0 && phoneDigits.includes(digitQuery)

      return nameMatch || idMatch || phoneTextMatch || phoneDigitMatch
    })
  }, [clientOptions, searchQuery])

  // Keep selected client aligned with search results when typing
  useEffect(() => {
    if (filteredClients.length === 0) return
    if (!filteredClients.some((c) => c.id === clientId)) {
      setClientId(filteredClients[0].id)
    }
  }, [filteredClients, clientId])

  const principalNum = Math.max(0, Number(principalAmount) || 0)
  const profitNum = Math.max(0, Number(profitAmount) || 0)
  const currentNum = Math.max(0, Number(currentAmount) || 0)
  const dailyNum = Math.max(0, Number(dailyAmount) || 0)
  const totalAmount = principalNum + profitNum
  const remainingPreview = Math.max(0, totalAmount - currentNum)
  const estimatedDays = dailyNum > 0 ? Math.ceil(remainingPreview / dailyNum) : 0

  const resetForm = () => {
    setSearchQuery('')
    setStufName('')
    setIsReceived(false)
    setPrincipalAmount('300')
    setProfitAmount('50')
    setCurrentAmount('0')
    setDailyAmount('5')
    setProposalFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleProposalChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (!selectedFile) return

    let finalFile = selectedFile

    if (selectedFile.type === 'image/heic' || selectedFile.name.toLowerCase().endsWith('.heic')) {
      try {
        const heic2any = (await import('heic2any')).default
        const convertedBlob = await heic2any({
          blob: selectedFile,
          toType: 'image/jpeg',
          quality: 0.9,
        })

        const blobPart = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob
        finalFile = new File(
          [blobPart],
          selectedFile.name.replace(/\.heic$/i, '.jpeg'),
          { type: 'image/jpeg' }
        )
      } catch (error) {
        console.error('HEIC conversion failed:', error)
        showAlert('فشل تحويل صيغة الصورة', false)
        return
      }
    }

    try {
      const compressed = await imageCompression(finalFile, {
        maxSizeMB: 0.5,
        maxWidthOrHeight: 800,
        useWebWorker: true,
      })
      setProposalFile(compressed)
    } catch (err) {
      console.error('Image compression failed:', err)
      showAlert('فشل ضغط الصورة', false)
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const envId = localStorage.getItem('envId')
    if (!envId) {
      showAlert('لم يتم العثور على بيئة العمل', false)
      return
    }

    if (!clientId) {
      showAlert('يرجى اختيار المشترك', false)
      return
    }

    if (!stufName.trim()) {
      showAlert('يرجى إدخال اسم المادة أو القسط', false)
      return
    }

    if (principalNum <= 0 || dailyNum <= 0) {
      showAlert('يجب أن يكون رأس المال والقسط اليومي أكبر من 0', false)
      return
    }

    setLoading(true)
    try {
      const proposalUrl = proposalFile
        ? await uploadImageToSupabase(proposalFile)
        : null

      const res = await Add_Installment_Only({
        environmentId: envId,
        clientId,
        stufName: stufName.trim(),
        proposalImage: proposalUrl,
        isReceived,
        principalAmount: principalNum,
        profitAmount: profitNum,
        currentAmount: currentNum,
        dailyAmount: dailyNum,
      })

      if (!res.ok) {
        showAlert(res.error || 'فشل إضافة القسط', false)
        return
      }

      showAlert(res.message || 'تمت إضافة القسط بنجاح', true)
      resetForm()
      if (typeof getTasks === 'function') {
        await getTasks()
      }
      onSuccess?.()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      showAlert('فشل إضافة القسط -- ' + message, false)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      dir="rtl"
      className="lg:w-[540px] w-full mx-auto mt-8 p-6 border-slate-300 border bg-white shadow-md rounded-2xl text-right"
    >
      <h2 className="text-xl font-semibold mb-4">إضافة قسط جديد</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* بحث سريع فوري على الواجهة الأمامية */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="quickClientSearch">بحث سريع (الاسم أو رقم الهاتف)</Label>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-blue-600 hover:underline font-bold cursor-pointer"
              >
                مسح البحث
              </button>
            )}
          </div>
          <input
            id="quickClientSearch"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="اكتب اسم المشترك أو رقم هاتفه للبحث الفوري..."
            className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded text-sm"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="clientSelect">
            اختر المشترك ({filteredClients.length.toLocaleString('en-US')})
          </Label>
          <select
            id="clientSelect"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            disabled={loadingClients}
            className="w-full p-2 border border-sky-300 rounded bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
            required
          >
            <option value="" disabled className="bg-sky-50 text-black font-bold">
              {loadingClients
                ? '-- جاري تحميل العملاء --'
                : filteredClients.length === 0
                  ? '-- لا توجد نتائج مطابقة --'
                  : '-- اختر المشترك --'}
            </option>
            {filteredClients.map((c) => (
              <option
                key={c.id}
                value={c.id}
                className="bg-sky-50 text-black font-bold p-1"
              >
                {c.clientName} {c.phone ? `(${c.phone})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="installmentStufName">اسم المادة / القسط</Label>
          <input
            id="installmentStufName"
            type="text"
            placeholder="مثال: ثلاجة أو هاتف سامسونج"
            value={stufName}
            onChange={(e) => setStufName(e.target.value)}
            className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="instPrincipal">رأس المال</Label>
            <input
              id="instPrincipal"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={formatWithCommas(principalAmount)}
              onChange={(e) => setPrincipalAmount(stripCommas(e.target.value))}
              className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded text-right"
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="instProfit">الربح</Label>
            <input
              id="instProfit"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={formatWithCommas(profitAmount)}
              onChange={(e) => setProfitAmount(stripCommas(e.target.value))}
              className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded text-right"
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="instCurrent">المبلغ الحالي</Label>
            <input
              id="instCurrent"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={formatWithCommas(currentAmount)}
              onChange={(e) => setCurrentAmount(stripCommas(e.target.value))}
              className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded text-right"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="instDaily">القسط اليومي</Label>
            <input
              id="instDaily"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={formatWithCommas(dailyAmount)}
              onChange={(e) => setDailyAmount(stripCommas(e.target.value))}
              className="w-full p-2 bg-slate-50 border font-medium border-blue-200 shadow-md rounded text-right"
              required
            />
          </div>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 shadow-md  rounded-lg text-sm flex flex-wrap items-center justify-between gap-2">
          <span>
            الإجمالي: <strong className='text-blue-500'>{totalAmount.toLocaleString('en-US')}</strong>
          </span>
          <span>
            المتبقي: <strong className='text-yellow-500'>{remainingPreview.toLocaleString('en-US')}</strong>
          </span>
          <span>
            المدة التقريبية: <strong>{estimatedDays.toLocaleString('en-US')} يوم</strong>
          </span>
        </div>

        <div className="space-y-1">
          <Label htmlFor="instProposalPhoto">صورة المقترح / العقد (اختياري)</Label>
          <input
            ref={fileInputRef}
            id="instProposalPhoto"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleProposalChange}
            className="w-full p-2 bg-slate-50 border font-medium border-sky-200 shadow-md rounded text-sm"
          />
          {proposalFile && (
            <p className="text-xs text-emerald-700 truncate">{proposalFile.name}</p>
          )}
        </div>

        <div className="flex items-center justify-between pt-2">
          <Button
            disabled={loading}
            type="submit"
            className="cursor-pointer bg-blue-500 hover:bg-blue-600 text-white"
          >
            {loading ? 'جاري الحفظ...' : 'إضافة القسط'}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="cursor-pointer bg-slate-400 hover:bg-slate-500 text-white"
            onClick={resetForm}
          >
            إلغاء
          </Button>
        </div>
      </form>
    </div>
  )
}