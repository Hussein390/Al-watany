'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Get_Environment_Creator_Users, Get_Environment_Overview } from '@/backend/delivery'
import { DataPhones } from '../components/DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

export type UserRole = 'DELIVERY' | 'VIEWER' | 'ADMIN'

export interface ClientPayRecord {
  id: string
  amountPaid: number
  deliveryName?: string | null
  note?: string | null
  createdAt: string | Date
}

export interface InstallmentUserInfo {
  id: string
  name?: string | null
  username?: string | null
  email?: string | null
  role?: UserRole | string | null
  isOwner?: boolean
}

export interface ClientStuffInstallment {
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
  userId?: string | null
  user?: InstallmentUserInfo | null
  dailyPays?: ClientPayRecord[]
}

export interface ManagedClientRecord {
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
  installments: ClientStuffInstallment[]
}

export interface EditClientPayload {
  clientId: string
  clientName: string
  phone: string
  address: string
  clientImage?: string | null
  IDFrontImage?: string | null
  IDBackImage?: string | null
  latitude?: number | null
  longitude?: number | null
}

export interface ClientManagementBoardProps {
  environmentId?: string
  initialClients?: ManagedClientRecord[]
  users?: InstallmentUserInfo[]
  onUpdateClient?: (
    payload: EditClientPayload
  ) => Promise<{ ok: boolean; error?: string }>
  onUpdateInstallmentUser?: (
    installmentId: string,
    userId: string
  ) => Promise<{ ok: boolean; error?: string }>
  onDeleteClient?: (
    clientId: string
  ) => Promise<{ ok: boolean; error?: string }>
  onDeleteInstallment?: (
    clientId: string,
    installmentId: string
  ) => Promise<{ ok: boolean; error?: string }>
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

function formatMoney(value: number | null | undefined): string {
  return (Number(value) || 0).toLocaleString('en-US')
}

function getContractTotal(inst: ClientStuffInstallment): number {
  return Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
}

function getRemaining(inst: ClientStuffInstallment): number {
  const total = getContractTotal(inst)
  const paid = Number(inst.currentAmount || 0)
  return Math.max(
    0,
    inst.remainingAmount !== undefined && inst.remainingAmount !== null
      ? Number(inst.remainingAmount)
      : total - paid
  )
}

function getUserDisplayName(
  user?: InstallmentUserInfo | null,
  fallbackUserId?: string | null
): string {
  const label =
    user?.username?.trim() ||
    user?.name?.trim() ||
    user?.email?.trim() ||
    (typeof fallbackUserId === 'string' ? fallbackUserId.trim() : '')
  return label || 'غير محدد'
}

function isAllowedCreatorUser(user: InstallmentUserInfo): boolean {
  if (user.isOwner) return true
  const role = String(user.role ?? '').trim().toUpperCase()
  if (role === 'DELIVERY') return false
  return role === 'ADMIN' || role === 'VIEWER'
}

function getClientStats(client: ManagedClientRecord) {
  let totalContract = 0
  let totalPaid = 0
  let totalRemaining = 0
  let totalProfit = 0

  for (const inst of client.installments ?? []) {
    const contract = getContractTotal(inst)
    const paid = Number(inst.currentAmount || 0)
    const rem = getRemaining(inst)

    totalContract += contract
    totalPaid += paid
    totalRemaining += rem
    totalProfit += Number(inst.profitAmount || 0)
  }

  return {
    totalContract,
    totalPaid,
    totalRemaining,
    totalProfit,
    stuffCount: (client.installments ?? []).length,
  }
}

function parseLocationPaste(raw: string): {
  address: string
  latitude: number | null
  longitude: number | null
} {
  const trimmed = raw.trim()
  if (!trimmed) return { address: '', latitude: null, longitude: null }

  const coordMatch =
    trimmed.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
    trimmed.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
    trimmed.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/)

  if (coordMatch) {
    const lat = Number(coordMatch[1])
    const lng = Number(coordMatch[2])
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return {
        address: trimmed.startsWith('http') ? `${lat}, ${lng}` : trimmed,
        latitude: lat,
        longitude: lng,
      }
    }
  }

  return { address: trimmed, latitude: null, longitude: null }
}

function readImageFileAsDataUrl(
  file: File,
  maxWidth = 1024,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => resolve(String(reader.result || ''))
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(String(reader.result || ''))
          return
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}

export default function ClientManagementBoard({
  environmentId,
  initialClients = [],
  users: propUsers = [],
  onUpdateClient,
  onUpdateInstallmentUser,
  onDeleteClient,
  onDeleteInstallment,
}: ClientManagementBoardProps) {
  const { showAlert } = DataPhones()
  const didInitialFetchRef = useRef(false)

  const [clients, setClients] = useState<ManagedClientRecord[]>(initialClients)
  const [loading, setLoading] = useState<boolean>(initialClients.length === 0)
  const [searchQuery, setSearchQuery] = useState<string>('')

  // Edit Client Modal state
  const [editingClient, setEditingClient] = useState<ManagedClientRecord | null>(null)
  const [editName, setEditName] = useState<string>('')
  const [editPhone, setEditPhone] = useState<string>('')
  const [editLocationInput, setEditLocationInput] = useState<string>('')
  const [editLatitude, setEditLatitude] = useState<number | null>(null)
  const [editLongitude, setEditLongitude] = useState<number | null>(null)
  const [editAddress, setEditAddress] = useState<string>('')
  const [editClientImage, setEditClientImage] = useState<string>('')
  const [editIDFrontImage, setEditIDFrontImage] = useState<string>('')
  const [editIDBackImage, setEditIDBackImage] = useState<string>('')
  const [savingEdit, setSavingEdit] = useState<boolean>(false)

  // Manage Stuff / Delete Client / Edit Installment User state
  const [managingClientId, setManagingClientId] = useState<string | null>(null)
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null)
  const [confirmDeleteStuffId, setConfirmDeleteStuffId] = useState<string | null>(null)
  const [editingUserInstId, setEditingUserInstId] = useState<string | null>(null)
  const [selectedUserId, setSelectedUserId] = useState<string>('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [fetchedUsers, setFetchedUsers] = useState<InstallmentUserInfo[]>([])

  // Only allow ADMIN, VIEWER, or environment owner (exclude DELIVERY)
  const availableUsers = useMemo<InstallmentUserInfo[]>(() => {
    const map = new Map<string, InstallmentUserInfo>()

    for (const u of [...propUsers, ...fetchedUsers]) {
      if (u?.id && isAllowedCreatorUser(u)) {
        map.set(u.id, u)
      }
    }

    for (const c of clients) {
      for (const inst of c.installments ?? []) {
        const u = inst.user
        if (u?.id && isAllowedCreatorUser(u) && !map.has(u.id)) {
          map.set(u.id, u)
        }
      }
    }

    return Array.from(map.values())
  }, [propUsers, fetchedUsers, clients])

  const loadClients = useCallback(async () => {
    const envId = environmentId?.trim() || localStorage.getItem('envId') || ''
    if (!envId) {
      showAlert('لم يتم العثور على بيئة العمل', false)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const [res, creatorsRes] = await Promise.all([
        Get_Environment_Overview(envId),
        Get_Environment_Creator_Users(envId),
      ])
      if (!res.ok) {
        showAlert(res.error || 'فشل جلب بيانات العملاء', false)
        return
      }
      setClients((res.clients ?? []) as ManagedClientRecord[])
      if (creatorsRes.ok && Array.isArray(creatorsRes.users)) {
        setFetchedUsers(creatorsRes.users)
      }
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

    if (initialClients.length > 0) {
      setClients(initialClients)
      setLoading(false)
      return
    }
    void loadClients()
  }, [initialClients, loadClients])

  const managingClient = useMemo(
    () => clients.find((c) => c.id === managingClientId) ?? null,
    [clients, managingClientId]
  )

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const qDigits = normalizeDigits(q)
    if (!q) return clients

    return clients.filter((c) => {
      const nameMatch = (c.clientName || '').toLowerCase().includes(q)
      const addressMatch = (c.address || '').toLowerCase().includes(q)
      const phoneMatch =
        (c.phone || '').toLowerCase().includes(q) ||
        (qDigits.length > 0 && normalizeDigits(c.phone || '').includes(qDigits))
      const stuffMatch = (c.installments ?? []).some((inst) =>
        (inst.stufName || '').toLowerCase().includes(q)
      )
      return nameMatch || addressMatch || phoneMatch || stuffMatch
    })
  }, [clients, searchQuery])

  const openEditModal = (client: ManagedClientRecord) => {
    setEditingClient(client)
    setEditName(client.clientName || '')
    setEditPhone(client.phone || '')
    setEditLocationInput(
      client.latitude != null && client.longitude != null
        ? `${client.latitude}, ${client.longitude}`
        : client.address || ''
    )
    setEditLatitude(client.latitude ?? null)
    setEditLongitude(client.longitude ?? null)
    setEditAddress(client.address || '')
    setEditClientImage(client.clientImage || '')
    setEditIDFrontImage(client.IDFrontImage || '')
    setEditIDBackImage(client.IDBackImage || '')
  }

  const closeEditModal = () => {
    if (savingEdit) return
    setEditingClient(null)
  }

  const handleSaveClientEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingClient) return

    const trimmedName = editName.trim()
    if (!trimmedName) {
      showAlert('اسم العميل مطلوب', false)
      return
    }

    const parsedLoc = parseLocationPaste(editLocationInput)
    const nextLat = parsedLoc.latitude ?? editLatitude ?? editingClient.latitude ?? null
    const nextLng = parsedLoc.longitude ?? editLongitude ?? editingClient.longitude ?? null
    const nextAddress =
      editAddress.trim() || parsedLoc.address || editLocationInput.trim()

    const payload: EditClientPayload = {
      clientId: editingClient.id,
      clientName: trimmedName,
      phone: editPhone.trim(),
      address: nextAddress,
      clientImage: editClientImage.trim() || null,
      IDFrontImage: editIDFrontImage.trim() || null,
      IDBackImage: editIDBackImage.trim() || null,
      latitude: nextLat,
      longitude: nextLng,
    }

    const previousClients = clients
    setSavingEdit(true)

    setClients((prev) =>
      prev.map((c) =>
        c.id === editingClient.id
          ? {
            ...c,
            clientName: payload.clientName,
            phone: payload.phone || null,
            address: payload.address || null,
            clientImage: payload.clientImage,
            IDFrontImage: payload.IDFrontImage,
            IDBackImage: payload.IDBackImage,
            latitude: payload.latitude ?? null,
            longitude: payload.longitude ?? null,
          }
          : c
      )
    )

    try {
      if (onUpdateClient) {
        const result = await onUpdateClient(payload)
        if (!result.ok) {
          setClients(previousClients)
          showAlert(result.error || 'فشل تعديل بيانات العميل', false)
          return
        }
      } else {
        const res = await fetch('/api/clients/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          setClients(previousClients)
          showAlert(data?.error || 'فشل تعديل بيانات العميل', false)
          return
        }
      }

      showAlert('تم تحديث بيانات العميل بنجاح', true)
      setEditingClient(null)
    } catch (err) {
      setClients(previousClients)
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء تعديل العميل -- ' + msg, false)
    } finally {
      setSavingEdit(false)
    }
  }

  const handleUpdateInstallmentUser = async (
    clientId: string,
    installmentId: string,
    nextUserId: string
  ) => {
    const cleanInstId = String(installmentId || '').trim()
    const cleanUserId = String(nextUserId || '').trim()

    if (!cleanInstId) {
      showAlert('معرف المادة / القسط مطلوب', false)
      return
    }
    if (!cleanUserId) {
      showAlert('يرجى اختيار المالك الجديد', false)
      return
    }

    const matchedUser = availableUsers.find((u) => u.id === cleanUserId)
    if (!matchedUser) {
      showAlert('يمكن تعيين المنشئ لـ ADMIN أو VIEWER أو مالك البيئة فقط', false)
      return
    }

    const previousClients = clients
    setBusyId(cleanInstId)

    setClients((prev) =>
      prev.map((c) =>
        c.id === clientId
          ? {
            ...c,
            installments: (c.installments ?? []).map((inst) =>
              inst.id === cleanInstId
                ? {
                  ...inst,
                  userId: cleanUserId,
                  user: matchedUser,
                }
                : inst
            ),
          }
          : c
      )
    )

    try {
      if (onUpdateInstallmentUser) {
        const result = await onUpdateInstallmentUser(cleanInstId, cleanUserId)
        if (!result.ok) {
          setClients(previousClients)
          showAlert(result.error || 'فشل تعديل مستخدم القسط', false)
          return
        }
      } else {
        const res = await fetch('/api/clients/update-id', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            installmentId: cleanInstId,
            id: cleanInstId,
            userId: cleanUserId,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          setClients(previousClients)
          showAlert(data?.error || 'فشل تعديل مستخدم القسط', false)
          return
        }

        if (data?.user) {
          setClients((prev) =>
            prev.map((c) =>
              c.id === clientId
                ? {
                  ...c,
                  installments: (c.installments ?? []).map((inst) =>
                    inst.id === cleanInstId
                      ? {
                        ...inst,
                        userId: data.user.id ?? cleanUserId,
                        user: data.user,
                      }
                      : inst
                  ),
                }
                : c
            )
          )
        }
      }

      setEditingUserInstId(null)
      showAlert('تم تحديث المستخدم المنشئ للمادة بنجاح', true)
    } catch (err) {
      setClients(previousClients)
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء تحديث مستخدم القسط -- ' + msg, false)
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteEntireClient = async (clientId: string) => {
    const previousClients = clients
    setBusyId(clientId)

    setClients((prev) => prev.filter((c) => c.id !== clientId))
    if (managingClientId === clientId) {
      setManagingClientId(null)
      setEditingUserInstId(null)
    }
    setConfirmDeleteClientId(null)

    try {
      if (onDeleteClient) {
        const result = await onDeleteClient(clientId)
        if (!result.ok) {
          setClients(previousClients)
          showAlert(result.error || 'فشل حذف العميل', false)
          return
        }
      } else {
        const res = await fetch('/api/clients/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          setClients(previousClients)
          showAlert(data?.error || 'فشل حذف العميل', false)
          return
        }
      }

      showAlert('تم حذف العميل وجميع مواده وأقساطه', true)
    } catch (err) {
      setClients(previousClients)
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء حذف العميل -- ' + msg, false)
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteSingleStuff = async (
    clientId: string,
    installmentId: string
  ) => {
    const cleanInstId = String(installmentId || '').trim()
    const cleanClientId = String(clientId || '').trim()
    if (!cleanInstId) {
      showAlert('معرف المادة غير متوفر في السجل', false)
      return
    }

    const previousClients = clients
    setBusyId(cleanInstId)

    setClients((prev) =>
      prev.map((c) =>
        c.id === cleanClientId
          ? {
            ...c,
            installments: (c.installments ?? []).filter(
              (inst) => inst.id !== cleanInstId
            ),
          }
          : c
      )
    )
    setConfirmDeleteStuffId(null)
    if (editingUserInstId === cleanInstId) {
      setEditingUserInstId(null)
    }

    try {
      if (onDeleteInstallment) {
        const result = await onDeleteInstallment(cleanClientId, cleanInstId)
        if (!result.ok) {
          setClients(previousClients)
          showAlert(result.error || 'فشل حذف المادة', false)
          return
        }
      } else {
        const res = await fetch('/api/clients/installment', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: cleanClientId,
            installmentId: cleanInstId,
            id: cleanInstId,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          setClients(previousClients)
          showAlert(data?.error || 'فشل حذف المادة', false)
          return
        }
      }

      showAlert('تم حذف المادة / القسط بنجاح', true)
    } catch (err) {
      setClients(previousClients)
      const msg = err instanceof Error ? err.message : String(err)
      showAlert('خطأ أثناء حذف المادة -- ' + msg, false)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div dir="rtl" className="max-w-6xl w-full mx-auto px-4 py-6 text-right space-y-6">
      {/* Header */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            إدارة العملاء والمواد (تعديل وحذف)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تعديل معلومات العميل، تعديل المستخدم المنشئ للقسط، حذف مادة أو قسط محدد للعميل، أو حذف العميل بالكامل مع مواده.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => void loadClients()}
          disabled={loading}
          className="cursor-pointer bg-white border rounded-2xl font-bold border-blue-200"
        >
          {loading ? 'جاري التحديث...' : 'تحديث القائمة'}
        </Button>
      </div>

      {/* Search Bar */}
      <div className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-4 space-y-1">
        <Label htmlFor="manageClientSearch">
          بحث سريع (اسم العميل، رقم الهاتف، العنوان، أو اسم المادة)
        </Label>
        <input
          id="manageClientSearch"
          type="search"
          autoComplete="off"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="ابحث عن عميل أو مادة..."
          className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
        />
      </div>

      {/* Clients List */}
      {loading && clients.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border text-center text-sm text-slate-500">
          جاري تحميل العملاء...
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border text-center text-sm text-slate-500">
          لا توجد سجلات عملاء مطابقة.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredClients.map((client) => {
            const stats = getClientStats(client)
            const isDeletingClient = confirmDeleteClientId === client.id
            const isBusy = busyId === client.id

            return (
              <div
                key={client.id}
                className="bg-slate-50 border rounded-2xl border-blue-200 shadow-sm p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {client.clientImage ? (
                      <img
                        src={client.clientImage}
                        alt={client.clientName}
                        className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-sky-100 text-sky-900 font-bold flex items-center justify-center text-lg shrink-0 border border-sky-200">
                        {client.clientName.slice(0, 1)}
                      </div>
                    )}

                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-slate-900 truncate">
                        {client.clientName}
                      </h2>
                      <p className="text-xs text-slate-600" dir="ltr">
                        {client.phone || 'بدون رقم هاتف'}
                      </p>
                      {client.address && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          العنوان: {client.address.slice(0, 35)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditModal(client)}
                      disabled={isBusy}
                      className="font-bold text-xs bg-white hover:bg-sky-50 text-blue-700 border-blue-200 cursor-pointer"
                    >
                      تعديل العميل
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setConfirmDeleteStuffId(null)
                        setEditingUserInstId(null)
                        setManagingClientId(client.id)
                      }}
                      disabled={isBusy}
                      className="font-bold text-xs bg-white hover:bg-slate-100 text-slate-800 border-slate-300 cursor-pointer"
                    >
                      المواد ({formatMoney(stats.stuffCount)})
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setConfirmDeleteClientId(
                          isDeletingClient ? null : client.id
                        )
                      }
                      disabled={isBusy}
                      className="font-bold text-xs bg-white hover:bg-rose-50 text-rose-700 border-rose-200 cursor-pointer"
                    >
                      حذف العميل
                    </Button>
                  </div>
                </div>

                {/* Client Financial Snapshot */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <p className="text-slate-500">الكلي</p>
                    <p className="font-bold text-slate-900 mt-0.5">
                      {formatMoney(stats.totalContract)}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-blue-50/70 border border-blue-200">
                    <p className="text-blue-900">إجمالي المدفوع</p>
                    <p className="font-bold text-blue-800 mt-0.5">
                      {formatMoney(stats.totalPaid)}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-50/70 border border-rose-200">
                    <p className="text-rose-900">المتبقي</p>
                    <p className="font-bold text-rose-800 mt-0.5">
                      {formatMoney(stats.totalRemaining)}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-200">
                    <p className="text-emerald-900">الربح</p>
                    <p className="font-bold text-emerald-800 mt-0.5">
                      {formatMoney(stats.totalProfit)}
                    </p>
                  </div>
                </div>

                {/* Confirm Delete Client Banner */}
                {isDeletingClient && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-rose-900">
                      تحذير: سيتم حذف العميل &ldquo;{client.clientName}&rdquo; وجميع مواده وأقساطه ({formatMoney(stats.stuffCount)} مادة). هل أنت متأكد؟
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleDeleteEntireClient(client.id)}
                        disabled={isBusy}
                        className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        تأكيد الحذف النهائي
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmDeleteClientId(null)}
                        disabled={isBusy}
                        className="bg-white text-xs font-bold cursor-pointer"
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

      {/* Edit Client Modal */}
      {editingClient && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={closeEditModal}
        >
          <form
            dir="rtl"
            onSubmit={(e) => void handleSaveClientEdit(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4 text-right"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                تعديل بيانات العميل
              </h3>
              <button
                type="button"
                onClick={closeEditModal}
                disabled={savingEdit}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                إغلاق ✕
              </button>
            </div>

            <div className="space-y-1">
              <Label htmlFor="editClientName">اسم العميل</Label>
              <input
                id="editClientName"
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="editClientPhone">رقم الهاتف</Label>
              <input
                id="editClientPhone"
                type="text"
                dir="ltr"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="editClientLocationPaste">
                الموقع (لصق إحداثيات أو رابط خرائط Google)
              </Label>
              <input
                id="editClientLocationPaste"
                type="text"
                dir="ltr"
                value={editLocationInput}
                onChange={(e) => {
                  const val = e.target.value
                  setEditLocationInput(val)
                  const parsed = parseLocationPaste(val)
                  setEditLatitude(parsed.latitude)
                  setEditLongitude(parsed.longitude)
                  if (
                    parsed.latitude != null &&
                    parsed.longitude != null &&
                    !editAddress.trim()
                  ) {
                    setEditAddress(`${parsed.latitude}, ${parsed.longitude}`)
                  }
                }}
                placeholder="مثال: 33.3152, 44.3661 أو رابط Google Maps"
                className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
              />
              {editLatitude != null && editLongitude != null && (
                <p className="text-[11px] text-emerald-700 font-bold" dir="ltr">
                  تم التقاط الإحداثيات: {editLatitude.toFixed(6)},{' '}
                  {editLongitude.toFixed(6)}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="editClientAddress">وصف العنوان (اختياري)</Label>
              <input
                id="editClientAddress"
                type="text"
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                placeholder="المنطقة / الشارع / أقرب نقطة دالة"
                className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {[
                {
                  id: 'editClientImgFile',
                  label: 'صورة العميل',
                  value: editClientImage,
                  setValue: setEditClientImage,
                },
                {
                  id: 'editIdFrontFile',
                  label: 'الهوية (الوجه)',
                  value: editIDFrontImage,
                  setValue: setEditIDFrontImage,
                },
                {
                  id: 'editIdBackFile',
                  label: 'الهوية (الظهر)',
                  value: editIDBackImage,
                  setValue: setEditIDBackImage,
                },
              ].map((slot) => (
                <div
                  key={slot.id}
                  className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-center"
                >
                  <Label htmlFor={slot.id} className="text-xs font-bold block">
                    {slot.label}
                  </Label>
                  {slot.value ? (
                    <img
                      src={slot.value}
                      alt={slot.label}
                      className="w-full h-24 object-cover rounded-lg border border-slate-200"
                    />
                  ) : (
                    <div className="w-full h-24 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-400">
                      لا توجد صورة
                    </div>
                  )}
                  <input
                    id={slot.id}
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      try {
                        const dataUrl = await readImageFileAsDataUrl(file)
                        slot.setValue(dataUrl)
                      } catch {
                        showAlert('تعذر قراءة الصورة', false)
                      }
                    }}
                    className="block w-full text-[11px] text-slate-600 file:mr-0 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                  />
                  {slot.value && (
                    <button
                      type="button"
                      onClick={() => slot.setValue('')}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={closeEditModal}
                disabled={savingEdit}
                className="font-bold text-xs cursor-pointer"
              >
                إلغاء
              </Button>
              <Button
                type="submit"
                disabled={savingEdit}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
              >
                {savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Client Stuff / Installments Manager Modal (Edit Creator User & Delete Individual Stuff) */}
      {managingClient && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => {
            setManagingClientId(null)
            setConfirmDeleteStuffId(null)
            setEditingUserInstId(null)
          }}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-y-auto p-6 space-y-4 text-right"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  مواد وأقساط العميل: {managingClient.clientName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  يمكنك تعديل المستخدم المنشئ لأي مادة (المشرف، المشاهد، أو مالك البيئة فقط) أو حذفها بشكل مستقل.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManagingClientId(null)
                  setConfirmDeleteStuffId(null)
                  setEditingUserInstId(null)
                }}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                إغلاق ✕
              </button>
            </div>

            {(managingClient.installments ?? []).length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">
                لا توجد مواد مسجلة لهذا العميل.
              </p>
            ) : (
              <div className="space-y-2.5">
                {managingClient.installments.map((inst) => {
                  const contract = getContractTotal(inst)
                  const paid = Number(inst.currentAmount || 0)
                  const rem = getRemaining(inst)
                  const isConfirming = confirmDeleteStuffId === inst.id
                  const isEditingUser = editingUserInstId === inst.id
                  const isBusy = busyId === inst.id
                  const creatorName = getUserDisplayName(inst.user, inst.userId)

                  return (
                    <div
                      key={inst.id}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {inst.stufName || 'مادة غير مسماة'}
                          </p>
                          <p className="text-sm font-bold text-slate-600 mt-2">
                            الكلي: <strong>{formatMoney(contract)}</strong> · المدفوع:{' '}
                            <strong className="text-emerald-700">{formatMoney(paid)}</strong> · المتبقي:{' '}
                            <strong className="text-rose-700">{formatMoney(rem)}</strong> · الربح:{' '}
                            <strong className="text-blue-700">
                              {formatMoney(inst.profitAmount)}
                            </strong>
                          </p>
                          <p className="text-sm font-bold text-slate-500 mt-2">
                            المالك: <strong className="text-slate-700">{creatorName}</strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmDeleteStuffId(null)
                              if (isEditingUser) {
                                setEditingUserInstId(null)
                              } else {
                                setEditingUserInstId(inst.id)
                                const currentIsAllowed =
                                  inst.user && isAllowedCreatorUser(inst.user)
                                setSelectedUserId(
                                  currentIsAllowed && inst.user?.id
                                    ? inst.user.id
                                    : availableUsers[0]?.id || ''
                                )
                              }
                            }}
                            className="text-xs font-bold bg-white hover:bg-blue-50 text-blue-700 border-blue-200 cursor-pointer"
                          >
                            تعديل المالك
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingUserInstId(null)
                              setConfirmDeleteStuffId(isConfirming ? null : inst.id)
                            }}
                            className="text-xs font-bold bg-white hover:bg-rose-50 text-rose-700 border-rose-200 cursor-pointer"
                          >
                            حذف المادة
                          </Button>
                        </div>
                      </div>

                      {isEditingUser && (
                        <div className="pt-2 border-t border-blue-200 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-1 min-w-[210px]">
                            <label
                              htmlFor={`inst-creator-${inst.id}`}
                              className="text-xs font-bold text-blue-950 shrink-0"
                            >
                              المالك الجديد:
                            </label>
                            {availableUsers.length > 0 ? (
                              <select
                                id={`inst-creator-${inst.id}`}
                                value={selectedUserId}
                                onChange={(e) => setSelectedUserId(e.target.value)}
                                className="flex-1 p-1.5 text-xs font-bold bg-white border border-blue-300 rounded-lg text-slate-900"
                              >
                                {availableUsers.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {getUserDisplayName(u, u.id)}
                                    {u.isOwner
                                      ? ' (مالك)'
                                      : u.role === 'ADMIN'
                                        ? ' (مشرف)'
                                        : u.role === 'VIEWER'
                                          ? ' (مشاهد)'
                                          : ''}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs text-rose-700 font-bold">
                                لا يوجد مشرفون أو مشاهدون متاحون حالياً
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={
                                isBusy ||
                                !selectedUserId.trim() ||
                                availableUsers.length === 0
                              }
                              onClick={() =>
                                void handleUpdateInstallmentUser(
                                  managingClient.id,
                                  inst.id,
                                  selectedUserId
                                )
                              }
                              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                            >
                              {isBusy ? 'جاري الحفظ...' : 'حفظ التغيير'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => setEditingUserInstId(null)}
                              className="bg-white text-xs font-bold cursor-pointer"
                            >
                              إلغاء
                            </Button>
                          </div>
                        </div>
                      )}

                      {isConfirming && (
                        <div className="pt-2 border-t border-rose-200 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-rose-800">
                            تأكيد حذف المادة &ldquo;{inst.stufName}&rdquo;؟
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                void handleDeleteSingleStuff(
                                  managingClient.id,
                                  inst.id
                                )
                              }
                              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                            >
                              تأكيد الحذف
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteStuffId(null)}
                              className="bg-white text-xs font-bold cursor-pointer"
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
        </div>
      )}
    </div>
  )
}