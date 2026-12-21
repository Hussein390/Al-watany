'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Add_Client_Only } from '@/backend/delivery'
import { DataPhones } from '../DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import imageCompression from 'browser-image-compression'
import type { ClientWithInstallmentsOption } from './dailyCuts'

type ClientPhotoSlot = 'client' | 'idFront' | 'idBack'

interface ClientPhotoFiles {
  client: File | null
  idFront: File | null
  idBack: File | null
}

interface AddClientFormProps {
  existingClients?: ClientWithInstallmentsOption[]
  onSuccess?: (newClient?: ClientWithInstallmentsOption) => void | Promise<void>
}

function normalizeDigits(raw: string): string {
  const map: Record<string, string> = {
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
  return raw.replace(/[٠-٩]/g, (d) => map[d] ?? d)
}

function parseLocationString(raw: string): { lat: number; lng: number } | null {
  const trimmed = normalizeDigits(raw).trim()
  if (!trimmed) return null

  const match =
    trimmed.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
    trimmed.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
    trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ||
    trimmed.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/)

  if (!match) return null
  const lat = Number(match[1])
  const lng = Number(match[2])
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null
  }
  return { lat, lng }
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

async function reverseGeocodeArabic(lat: number, lng: number): Promise<string> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=ar`
    )
    if (!res.ok) return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
    const data = await res.json()
    return data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  } catch {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  }
}

export default function AddClientForm({
  existingClients = [],
  onSuccess,
}: AddClientFormProps) {
  const { showAlert, getTasks } = DataPhones()

  const [clientName, setClientName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)

  const [loading, setLoading] = useState(false)
  const [locating, setLocating] = useState(false)
  const [mapsModalOpen, setMapsModalOpen] = useState(false)
  const [mapsPaste, setMapsPaste] = useState('')

  const [files, setFiles] = useState<ClientPhotoFiles>({
    client: null,
    idFront: null,
    idBack: null,
  })

  const [previews, setPreviews] = useState<Record<ClientPhotoSlot, string | null>>({
    client: null,
    idFront: null,
    idBack: null,
  })

  const inputRefs = useRef<Record<ClientPhotoSlot, HTMLInputElement | null>>({
    client: null,
    idFront: null,
    idBack: null,
  })

  useEffect(() => {
    const nextPreviews: Record<ClientPhotoSlot, string | null> = {
      client: files.client ? URL.createObjectURL(files.client) : null,
      idFront: files.idFront ? URL.createObjectURL(files.idFront) : null,
      idBack: files.idBack ? URL.createObjectURL(files.idBack) : null,
    }
    setPreviews(nextPreviews)

    return () => {
      Object.values(nextPreviews).forEach((url) => {
        if (url) URL.revokeObjectURL(url)
      })
    }
  }, [files])

  const matchingExisting = useMemo(() => {
    const nameQ = clientName.trim().toLowerCase()
    const phoneQ = normalizeDigits(phone).trim()
    if (nameQ.length < 2 && phoneQ.length < 4) return []

    return existingClients.filter((c) => {
      const sameName = nameQ.length >= 2 && c.clientName.toLowerCase().includes(nameQ)
      const samePhone =
        phoneQ.length >= 4 && Boolean(normalizeDigits(c.phone || '').includes(phoneQ))
      return sameName || samePhone
    })
  }, [existingClients, clientName, phone])

  const googleMapsUrl = useMemo(() => {
    if (coords) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${coords.lat},${coords.lng}`
      )}`
    }
    if (address.trim()) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        address.trim()
      )}`
    }
    return 'https://www.google.com/maps'
  }, [coords, address])

  const applyMapsPaste = async (raw: string) => {
    setMapsPaste(raw)
    const parsed = parseLocationString(raw)
    if (!parsed) return

    setCoords(parsed)
    const resolved = await reverseGeocodeArabic(parsed.lat, parsed.lng)
    setAddress(resolved)
  }

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      showAlert('المتصفح لا يدعم تحديد الموقع الجغرافي', false)
      return
    }

    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setCoords(next)
        setMapsPaste(`${next.lat.toFixed(6)}, ${next.lng.toFixed(6)}`)
        const resolved = await reverseGeocodeArabic(next.lat, next.lng)
        setAddress(resolved)
        setLocating(false)
      },
      () => {
        showAlert('تعذر الحصول على الموقع الحالي، تأكد من تفعيل GPS', false)
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleFileChange =
    (slot: ClientPhotoSlot) => async (e: React.ChangeEvent<HTMLInputElement>) => {
      const selectedFile = e.target.files?.[0]
      if (!selectedFile) return

      let finalFile = selectedFile
      if (
        selectedFile.type === 'image/heic' ||
        selectedFile.name.toLowerCase().endsWith('.heic')
      ) {
        try {
          const heic2any = (await import('heic2any')).default
          const converted = await heic2any({
            blob: selectedFile,
            toType: 'image/jpeg',
            quality: 0.9,
          })
          const blob = Array.isArray(converted) ? converted[0] : converted
          finalFile = new File([blob], selectedFile.name.replace(/\.heic$/i, '.jpeg'), {
            type: 'image/jpeg',
          })
        } catch {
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
        setFiles((prev) => ({ ...prev, [slot]: compressed }))
      } catch {
        showAlert('فشل ضغط الصورة', false)
      }
    }

  const clearPhoto = (slot: ClientPhotoSlot) => {
    setFiles((prev) => ({ ...prev, [slot]: null }))
    const el = inputRefs.current[slot]
    if (el) el.value = ''
  }

  const resetForm = () => {
    setClientName('')
    setPhone('')
    setAddress('')
    setCoords(null)
    setMapsPaste('')
    setFiles({ client: null, idFront: null, idBack: null })
      ; (Object.keys(inputRefs.current) as ClientPhotoSlot[]).forEach((slot) => {
        const el = inputRefs.current[slot]
        if (el) el.value = ''
      })
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const envId = localStorage.getItem('envId')
    if (!envId) {
      showAlert('لم يتم العثور على بيئة العمل', false)
      return
    }
    if (!clientName.trim()) {
      showAlert('يرجى إدخال اسم المشترك', false)
      return
    }
    if (!files.client) {
      showAlert('يرجى اختيار صورة المشترك', false)
      return
    }

    setLoading(true)
    try {
      const [clientImageUrl, idFrontUrl, idBackUrl] = await Promise.all([
        uploadImageToSupabase(files.client),
        files.idFront ? uploadImageToSupabase(files.idFront) : Promise.resolve<string | null>(null),
        files.idBack ? uploadImageToSupabase(files.idBack) : Promise.resolve<string | null>(null),
      ])

      const res = await Add_Client_Only({
        environmentId: envId,
        clientName: clientName.trim(),
        phone: normalizeDigits(phone).trim(),
        address: address.trim(),
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
        clientImage: clientImageUrl,
        IDFrontImage: idFrontUrl,
        IDBackImage: idBackUrl,
      })

      if (!res.ok) {
        showAlert(res.error || 'فشل إضافة المشترك', false)
        return
      }

      showAlert(res.message || 'تمت إضافة المشترك بنجاح', true)
      resetForm()

      if (typeof getTasks === 'function') await getTasks()
      await onSuccess?.({
        id: res.client.id,
        clientName: res.client.clientName,
        phone: res.client.phone,
        installments: [],
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      showAlert('فشل إضافة المشترك -- ' + message, false)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      dir="rtl"
      className="lg:w-[540px] w-full mx-auto mt-8 p-6 bg-white shadow-md rounded-2xl text-right"
    >
      <h2 className="text-xl font-semibold mb-4">إضافة عميل جديد</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="clientName">اسم المشترك</Label>
          <input
            id="clientName"
            type="text"
            placeholder="أدخل اسم المشترك"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            className="w-full p-2 bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md"
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="phone">رقم الهاتف</Label>
          <input
            id="phone"
            type="tel"
            placeholder="مثال: 07700000000"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full p-2 bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md"
            required
          />
        </div>

        {matchingExisting.length > 0 && (
          <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 space-y-1">
            <p className="font-semibold">تنبيه: يوجد عملاء مسجلون ببيانات مشابهة:</p>
            {matchingExisting.slice(0, 3).map((c) => (
              <p key={c.id}>
                - {c.clientName} {c.phone ? `(${c.phone})` : ''}
              </p>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="address">العنوان</Label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={locating}
                onClick={handleUseCurrentLocation}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {locating ? 'جاري التحديد...' : 'موقعي الحالي'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setMapsPaste(coords ? `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}` : '')
                  setMapsModalOpen(true)
                }}
                className="text-xs font-bold border-blue-200 text-blue-700 cursor-pointer"
              >
                Google Maps
              </Button>
            </div>
          </div>

          <input
            id="address"
            type="text"
            placeholder="العنوان أو لصق رابط / إحداثيات"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full p-2 bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md"
            required
          />

          {coords && (
            <p className="text-xs text-emerald-700 font-medium" dir="ltr">
              {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
          <div className="min-w-0 flex flex-col justify-between space-y-1.5">
            <Label htmlFor="client-photo" className="leading-snug text-xs sm:text-sm">
              صورة المشترك
            </Label>
            {previews.client && (
              <div className="space-y-1">
                <img
                  src={previews.client}
                  alt="صورة المشترك"
                  className="w-full h-24 object-cover rounded-xl border border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => clearPhoto('client')}
                  className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  إزالة الصورة
                </button>
              </div>
            )}
            <div className="space-y-1">
              <input
                ref={(el) => {
                  inputRefs.current.client = el
                }}
                id="client-photo"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange('client')}
                className="w-full min-w-0 p-1.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-xs file:ml-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
              />
              {files.client && (
                <p className="text-xs text-emerald-700 truncate">{files.client.name}</p>
              )}
            </div>
          </div>

          <div className="min-w-0 flex flex-col justify-between space-y-1.5">
            <Label htmlFor="id-front-photo" className="leading-snug text-xs sm:text-sm">
              صورة الموحده/سكن (الوجه)
            </Label>
            {previews.idFront && (
              <div className="space-y-1">
                <img
                  src={previews.idFront}
                  alt="صورة الموحده/سكن (الوجه)"
                  className="w-full h-24 object-cover rounded-xl border border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => clearPhoto('idFront')}
                  className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  إزالة الصورة
                </button>
              </div>
            )}
            <div className="space-y-1">
              <input
                ref={(el) => {
                  inputRefs.current.idFront = el
                }}
                id="id-front-photo"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange('idFront')}
                className="w-full min-w-0 p-1.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-xs file:ml-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
              />
              {files.idFront && (
                <p className="text-xs text-emerald-700 truncate">{files.idFront.name}</p>
              )}
            </div>
          </div>

          <div className="min-w-0 flex flex-col justify-between space-y-1.5">
            <Label htmlFor="id-back-photo" className="leading-snug text-xs sm:text-sm">
              صورة الموحده/سكن (الظهر)
            </Label>
            {previews.idBack && (
              <div className="space-y-1">
                <img
                  src={previews.idBack}
                  alt="صورة الموحده/سكن (الظهر)"
                  className="w-full h-24 object-cover rounded-xl border border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => clearPhoto('idBack')}
                  className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  إزالة الصورة
                </button>
              </div>
            )}
            <div className="space-y-1">
              <input
                ref={(el) => {
                  inputRefs.current.idBack = el
                }}
                id="id-back-photo"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange('idBack')}
                className="w-full min-w-0 p-1.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-xs file:ml-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
              />
              {files.idBack && (
                <p className="text-xs text-emerald-700 truncate">{files.idBack.name}</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <Button
            disabled={loading}
            type="submit"
            className="cursor-pointer bg-blue-500 hover:bg-blue-600 text-white"
          >
            {loading ? 'جاري الإضافة...' : 'إضافة عميل'}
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

      {mapsModalOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setMapsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl w-full max-w-md p-4 space-y-3 text-right"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base">Google Maps</h3>
              <button
                type="button"
                onClick={() => setMapsModalOpen(false)}
                className="text-sm text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                إغلاق ✕
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                disabled={locating}
                onClick={handleUseCurrentLocation}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {locating ? 'جاري التحديد...' : 'موقعي الحالي'}
              </Button>
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center px-3 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                فتح Google Maps ↗
              </a>
            </div>

            <div className="space-y-1">
              <Label htmlFor="maps-paste">لصق رابط أو إحداثيات من Google Maps</Label>
              <input
                id="maps-paste"
                type="text"
                dir="ltr"
                value={mapsPaste}
                onChange={(e) => void applyMapsPaste(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text')
                  e.preventDefault()
                  void applyMapsPaste(pasted)
                }}
                placeholder="33.3152, 44.3661"
                className="w-full p-2 border rounded-xl text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                onClick={() => setMapsModalOpen(false)}
                className="bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                تم
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}