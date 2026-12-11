'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Get_Delivery_Tasks_And_Daily_History } from '@/backend/delivery'
import AddClientForm from './create'
import AddInstallmentForm from './addInstalments'
import DailyCutForm, { type ClientWithInstallmentsOption } from './dailyCuts'
import DailyPaysHistory, { type DailyPayRecord } from './DailyPaysHistory'

type DeliveryTab = 'client' | 'installment' | 'daily-cut' | 'history'

interface DeliveryProps {
  defaultClientId?: string
  defaultTab?: DeliveryTab
}

export default function Delivery({
  defaultClientId = '',
  defaultTab = 'client',
}: DeliveryProps) {
  const [activeTab, setActiveTab] = useState<DeliveryTab>(defaultTab)
  const [clients, setClients] = useState<ClientWithInstallmentsOption[]>([])
  const [payments, setPayments] = useState<DailyPayRecord[]>([])
  const [selectedClientId, setSelectedClientId] = useState<string>(defaultClientId)
  const [loadingOverview, setLoadingOverview] = useState<boolean>(true)

  const didInitialFetchRef = useRef(false)

  const refreshOverview = useCallback(async () => {
    const envId = localStorage.getItem('envId')?.trim()
    if (!envId) {
      setLoadingOverview(false)
      return
    }

    setLoadingOverview(true)
    try {
      const res = await Get_Delivery_Tasks_And_Daily_History(envId)
      if (res.ok) {
        const nextClients = (res.clients ?? []) as ClientWithInstallmentsOption[]
        const nextPayments = (res.payments ?? []) as DailyPayRecord[]

        setClients(nextClients)
        setPayments(nextPayments)

        setSelectedClientId((prev) => {
          if (prev && nextClients.some((c) => c.id === prev)) return prev
          if (defaultClientId && nextClients.some((c) => c.id === defaultClientId)) {
            return defaultClientId
          }
          return nextClients[0]?.id ?? ''
        })
      }
    } finally {
      setLoadingOverview(false)
    }
  }, [defaultClientId])

  useEffect(() => {
    if (didInitialFetchRef.current) return
    didInitialFetchRef.current = true
    void refreshOverview()
  }, [refreshOverview])

  useEffect(() => {
    if (defaultClientId) {
      setSelectedClientId(defaultClientId)
    }
  }, [defaultClientId])

  const handleClientAdded = useCallback(
    (newClient?: ClientWithInstallmentsOption) => {
      if (!newClient) {
        void refreshOverview()
        return
      }

      setClients((prev) => {
        if (prev.some((c) => c.id === newClient.id)) return prev
        return [newClient, ...prev]
      })
      setSelectedClientId(newClient.id)
    },
    [refreshOverview]
  )

  return (
    <div dir="rtl" className="w-full max-w-2xl mx-auto mt-6 px-4 text-right">
      <div className="lg:w-[540px] w-full mx-auto bg-slate-100 p-1.5 rounded-2xl border grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('client')}
          className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${activeTab === 'client'
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white/70'
            }`}
        >
          إضافة عميل
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('installment')}
          className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${activeTab === 'installment'
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white/70'
            }`}
        >
          إضافة قسط
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('daily-cut')}
          className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${activeTab === 'daily-cut'
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white/70'
            }`}
        >
          الخصم اليومي
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${activeTab === 'history'
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white/70'
            }`}
        >
          سجل الدفعات
        </button>
      </div>

      {loadingOverview && clients.length === 0 && (
        <p className="lg:w-[540px] w-full mx-auto mt-3 text-xs text-slate-500 text-center">
          جاري مزامنة بيانات العملاء والأقساط...
        </p>
      )}

      <div className="mt-2">
        <div className={activeTab === 'client' ? 'block' : 'hidden'}>
          <AddClientForm
            existingClients={clients}
            onSuccess={handleClientAdded}
          />
        </div>

        <div className={activeTab === 'installment' ? 'block' : 'hidden'}>
          <AddInstallmentForm
            clients={clients}
            defaultClientId={selectedClientId}
            onSuccess={() => void refreshOverview()}
          />
        </div>

        <div className={activeTab === 'daily-cut' ? 'block' : 'hidden'}>
          <DailyCutForm
            clients={clients}
            defaultClientId={selectedClientId}
            onSuccess={() => void refreshOverview()}
          />
        </div>

        <div className={activeTab === 'history' ? 'block' : 'hidden'}>
          <DailyPaysHistory
            clients={clients}
            initialPayments={payments}
          />
        </div>
      </div>
    </div>
  )
}