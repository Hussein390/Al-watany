'use client'

import React, { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import DailyReceivedBoard from '../components/DailyMonthlyPdfReport'

function TasksPageInner() {
  const searchParams = useSearchParams()
  const [environmentId, setEnvironmentId] = useState<string | undefined>(undefined)

  useEffect(() => {
    const queryEnvId = searchParams.get('envId')?.trim()
    if (queryEnvId) {
      setEnvironmentId(queryEnvId)
      return
    }
    const storedEnvId = localStorage.getItem('envId')?.trim()
    if (storedEnvId) {
      setEnvironmentId(storedEnvId)
    }
  }, [searchParams])

  return <DailyReceivedBoard environmentId={environmentId} />
}

export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <div dir="rtl" className="p-6 text-center text-sm text-slate-600">
          جاري تحميل صفحة المهام...
        </div>
      }
    >
      <TasksPageInner />
    </Suspense>
  )
}