'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Get_Environment_Overview } from '@/backend/delivery'
import { DataPhones } from '../components/DataProvider'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

export interface ClientPayRecord {
  id: string
  amountPaid: number
  deliveryName?: string | null
  note?: string | null
  createdAt: string | Date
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
  onUpdateClient?: (
    payload: EditClientPayload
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

export default function ClientManagementBoard({
  environmentId,
  initialClients = [],
  onUpdateClient,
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
  const [editAddress, setEditAddress] = useState<string>('')
  const [editClientImage, setEditClientImage] = useState<string>('')
  const [editIDFrontImage, setEditIDFrontImage] = useState<string>('')
  const [editIDBackImage, setEditIDBackImage] = useState<string>('')
  const [savingEdit, setSavingEdit] = useState<boolean>(false)

  // Manage Stuff / Delete Client Drawer or Modal state
  const [managingClientId, setManagingClientId] = useState<string | null>(null)
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null)
  const [confirmDeleteStuffId, setConfirmDeleteStuffId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadClients = useCallback(async () => {
    const envId = environmentId?.trim() || localStorage.getItem('envId') || ''
    if (!envId) {
      showAlert('لم يتم العثور على بيئة العمل', false)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const res = await Get_Environment_Overview(envId)
      if (!res.ok) {
        showAlert(res.error || 'فشل جلب بيانات العملاء', false)
        return
      }
      setClients((res.clients ?? []) as ManagedClientRecord[])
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

    const payload: EditClientPayload = {
      clientId: editingClient.id,
      clientName: trimmedName,
      phone: editPhone.trim(),
      address: editAddress.trim(),
      clientImage: editClientImage.trim() || null,
      IDFrontImage: editIDFrontImage.trim() || null,
      IDBackImage: editIDBackImage.trim() || null,
      latitude: editingClient.latitude ?? null,
      longitude: editingClient.longitude ?? null,
    }

    const previousClients = clients
    setSavingEdit(true)

    // Optimistic update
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

  const handleDeleteEntireClient = async (clientId: string) => {
    const previousClients = clients
    setBusyId(clientId)

    // Optimistic remove
    setClients((prev) => prev.filter((c) => c.id !== clientId))
    if (managingClientId === clientId) {
      setManagingClientId(null)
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
    if (!cleanInstId) {
      showAlert('معرف المادة غير متوفر في السجل', false)
      return
    }

    const previousClients = clients
    setBusyId(cleanInstId)

    setClients((prev) =>
      prev.map((c) =>
        c.id === clientId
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

    try {
      if (onDeleteInstallment) {
        const result = await onDeleteInstallment(clientId, cleanInstId)
        if (!result.ok) {
          setClients(previousClients)
          showAlert(result.error || 'فشل حذف المادة', false)
          return
        }
      } else {
        const res = await fetch('/api/installments/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId,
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
            تعديل معلومات العميل، حذف مادة أو قسط محدد للعميل، أو حذف العميل بالكامل مع مواده.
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
          type="text"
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
                          العنوان: {client.address}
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
                    <p className="text-slate-500">إجمالي العقود</p>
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
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={closeEditModal}
        >
          <form
            onSubmit={(e) => void handleSaveClientEdit(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 text-right"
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
              <Label htmlFor="editClientAddress">العنوان</Label>
              <input
                id="editClientAddress"
                type="text"
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="w-full p-2.5 border border-sky-300 rounded-xl bg-sky-50 text-black font-bold text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="editClientImage">رابط صورة العميل</Label>
              <input
                id="editClientImage"
                type="text"
                dir="ltr"
                value={editClientImage}
                onChange={(e) => setEditClientImage(e.target.value)}
                placeholder="https://..."
                className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 text-black text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="editIDFront">رابط الهوية (الوجه)</Label>
                <input
                  id="editIDFront"
                  type="text"
                  dir="ltr"
                  value={editIDFrontImage}
                  onChange={(e) => setEditIDFrontImage(e.target.value)}
                  placeholder="https://..."
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 text-black text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="editIDBack">رابط الهوية (الظهر)</Label>
                <input
                  id="editIDBack"
                  type="text"
                  dir="ltr"
                  value={editIDBackImage}
                  onChange={(e) => setEditIDBackImage(e.target.value)}
                  placeholder="https://..."
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 text-black text-xs"
                />
              </div>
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

      {/* Client Stuff / Installments Manager Modal (Delete Individual Stuff) */}
      {managingClient && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => {
            setManagingClientId(null)
            setConfirmDeleteStuffId(null)
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-y-auto p-6 space-y-4 text-right"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  مواد وأقساط العميل: {managingClient.clientName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  يمكنك حذف أي مادة أو قسط تابع لهذا العميل بشكل مستقل.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManagingClientId(null)
                  setConfirmDeleteStuffId(null)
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
                  const isBusy = busyId === inst.id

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
                          <p className="text-xs text-slate-600 mt-0.5">
                            الكلي: <strong>{formatMoney(contract)}</strong> · المدفوع:{' '}
                            <strong className="text-emerald-700">{formatMoney(paid)}</strong> · المتبقي:{' '}
                            <strong className="text-rose-700">{formatMoney(rem)}</strong> · الربح:{' '}
                            <strong className="text-blue-700">
                              {formatMoney(inst.profitAmount)}
                            </strong>
                          </p>
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() =>
                            setConfirmDeleteStuffId(isConfirming ? null : inst.id)
                          }
                          className="text-xs font-bold bg-white hover:bg-rose-50 text-rose-700 border-rose-200 cursor-pointer"
                        >
                          حذف المادة
                        </Button>
                      </div>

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