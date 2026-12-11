'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Add_Client_Only } from '@/backend/delivery'
import { DataPhones } from '../DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import imageCompression from 'browser-image-compression'
import type L from 'leaflet'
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
  const [mapOpen, setMapOpen] = useState(false)

  const [files, setFiles] = useState<ClientPhotoFiles>({
    client: null,
    idFront: null,
    idBack: null,
  })

  const inputRefs = useRef<Record<ClientPhotoSlot, HTMLInputElement | null>>({
    client: null,
    idFront: null,
    idBack: null,
  })

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.CircleMarker | null>(null)

  // Instant front-end check for already registered clients with similar name or phone
  const matchingExisting = useMemo(() => {
    const nameQ = clientName.trim().toLowerCase()
    const phoneQ = phone.trim()
    if (nameQ.length < 2 && phoneQ.length < 4) return []

    return existingClients.filter((c) => {
      const sameName = nameQ.length >= 2 && c.clientName.toLowerCase().includes(nameQ)
      const samePhone = phoneQ.length >= 4 && Boolean(c.phone?.includes(phoneQ))
      return sameName || samePhone
    })
  }, [existingClients, clientName, phone])

  const resetForm = () => {
    setClientName('')
    setPhone('')
    setAddress('')
    setCoords(null)
    setFiles({
      client: null,
      idFront: null,
      idBack: null,
    })

      ; (Object.keys(inputRefs.current) as ClientPhotoSlot[]).forEach((slot) => {
        const el = inputRefs.current[slot]
        if (el) el.value = ''
      })
  }

  useEffect(() => {
    if (!mapOpen || !mapContainerRef.current) return

    let isCancelled = false

      ; (async () => {
        const leaflet = (await import('leaflet')).default
        if (isCancelled || !mapContainerRef.current) return

        const initialLat = coords?.lat ?? 33.3152
        const initialLng = coords?.lng ?? 44.3661

        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove()
          mapInstanceRef.current = null
        }

        const map = leaflet.map(mapContainerRef.current).setView([initialLat, initialLng], 15)
        mapInstanceRef.current = map

        leaflet
          .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap',
          })
          .addTo(map)

        const marker = leaflet
          .circleMarker([initialLat, initialLng], {
            radius: 9,
            color: '#1d4ed8',
            fillColor: '#3b82f6',
            fillOpacity: 0.9,
          })
          .addTo(map)
        markerRef.current = marker

        map.on('click', async (e: L.LeafletMouseEvent) => {
          const { lat, lng } = e.latlng
          marker.setLatLng([lat, lng])
          setCoords({ lat, lng })
          const resolvedAddress = await reverseGeocodeArabic(lat, lng)
          setAddress(resolvedAddress)
        })

        setTimeout(() => {
          map.invalidateSize()
        }, 100)
      })()

    return () => {
      isCancelled = true
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOpen])

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      showAlert('المتصفح لا يدعم تحديد الموقع الجغرافي', false)
      return
    }

    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude
        const lng = position.coords.longitude
        setCoords({ lat, lng })

        if (mapInstanceRef.current && markerRef.current) {
          mapInstanceRef.current.setView([lat, lng], 16)
          markerRef.current.setLatLng([lat, lng])
        }

        const resolvedAddress = await reverseGeocodeArabic(lat, lng)
        setAddress(resolvedAddress)
        setLocating(false)
      },
      (err) => {
        console.error('Geolocation error:', err)
        showAlert('تعذر الحصول على موقعك الحالي، تأكد من تفعيل GPS', false)
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleFileChange = (slot: ClientPhotoSlot) => async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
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

      setFiles((prev) => ({ ...prev, [slot]: compressed }))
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
        phone: phone.trim(),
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

      if (typeof getTasks === 'function') {
        await getTasks()
      }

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
            className="w-full p-2 bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md "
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
            className="w-full p-2 bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-mdborder "
            required
          />
        </div>

        {matchingExisting.length > 0 && (
          <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 space-y-1">
            <p className="font-semibold">تنبيه: يوجد عملاء مسجلون ببيانات مشابهة:</p>
            {matchingExisting.slice(0, 3).map((c) => (
              <p key={c.id}>
                • {c.clientName} {c.phone ? `(${c.phone})` : ''}
              </p>
            ))}
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="address">العنوان</Label>
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className="text-xs text-blue-600 hover:underline cursor-pointer"
            >
              فتح الخريطة
            </button>
          </div>
          <input
            id="address"
            type="text"
            placeholder="اضغط لفتح الخريطة واختيار الموقع"
            value={address}
            onClick={() => setMapOpen(true)}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full p-2 bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-mdborder  cursor-pointer"
            required
          />
          {coords && (
            <p className="text-xs text-slate-500">
              الإحداثيات: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
          <div className="min-w-0 flex flex-col justify-between space-y-1.5">
            <Label htmlFor="client-photo" className="leading-snug text-xs sm:text-sm">
              صورة المشترك
            </Label>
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

      {mapOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base">اختر موقع المشترك على الخريطة</h3>
              <button
                type="button"
                onClick={() => setMapOpen(false)}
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
                className="bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                {locating ? 'جاري تحديد الموقع...' : 'موقعي الحالي'}
              </Button>
              <span className="text-xs text-slate-500">
                أو اضغط على أي مكان في الخريطة لتحديد النقطة
              </span>
            </div>

            <div
              ref={mapContainerRef}
              className="w-full h-64 rounded-xl overflow-hidden border"
            />

            <div className="space-y-1">
              <Label htmlFor="modal-address">العنوان المحدد</Label>
              <input
                id="modal-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="العنوان سيظهر هنا تلقائياً أو يمكنك كتابته"
                className="w-full p-2 border rounded text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                onClick={() => setMapOpen(false)}
                className="bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                تأكيد العنوان
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}