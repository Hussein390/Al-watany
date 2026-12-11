'use client'

import React, {
  createContext,
  Dispatch,
  ReactNode,
  SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { CHECK_ROLE, GET_DELIVERY_TASKS } from '@/backend/delivery'
import type { RoleType } from '@/backend/role-cookie'

export type client = {
  id: string
  environmentId: string
  clientName: string
  clientImage?: string
  IDFrontImage?: string
  IDBackImage?: string
  proposalImage?: string
  phone: string
  address: string
  isReceived?: boolean
  principalAmount: number
  profitAmount: number
  currentAmount: number
  dailyAmount: number
  createdAt?: Date
  updatedAt?: Date
  user?: {
    name: string
  }
}

type IsOpenContextType = {
  tasks: client[]
  setTasks: Dispatch<SetStateAction<client[]>>
  showAlert: (message: string, isSuccess?: boolean) => void
  getTasks: (day?: number) => Promise<void>
  isAllowed: boolean | null
  userRole: RoleType | null
  isDelivery: boolean
  refreshRole: (
    envIdOverride?: string,
    opts?: { forceRefresh?: boolean }
  ) => Promise<void>
}

const DataContext = createContext<IsOpenContextType>({
  tasks: [],
  setTasks: () => { },
  showAlert: () => { },
  getTasks: async () => { },
  isAllowed: null,
  userRole: null,
  isDelivery: false,
  refreshRole: async () => { },
})

interface DataProviderProps {
  children: ReactNode
  initialIsAllowed?: boolean | null
  initialRole?: RoleType | null
  initialIsDelivery?: boolean
}

export const DataProvider = ({
  children,
  initialIsAllowed = null,
  initialRole = null,
  initialIsDelivery = false,
}: DataProviderProps) => {
  const [tasks, setTasks] = useState<client[]>([])
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [alertSuccessMessage, setAlertSuccessMessage] = useState<string | null>(null)
  const [isAllowed, setIsAllowed] = useState<boolean | null>(initialIsAllowed)
  const [userRole, setUserRole] = useState<RoleType | null>(initialRole)
  const [isDelivery, setIsDelivery] = useState<boolean>(initialIsDelivery)

  const alertTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didCheckRoleRef = useRef(false)
  const inFlightRef = useRef<Promise<void> | null>(null)

  const showAlert = useCallback((message: string, isSuccess = false) => {
    if (alertTimeoutRef.current) {
      clearTimeout(alertTimeoutRef.current)
    }

    if (isSuccess) {
      setAlertSuccessMessage(message)
      setAlertMessage(null)
    } else {
      setAlertMessage(message)
      setAlertSuccessMessage(null)
    }

    alertTimeoutRef.current = setTimeout(() => {
      setAlertMessage(null)
      setAlertSuccessMessage(null)
      alertTimeoutRef.current = null
    }, 5000)
  }, [])

  useEffect(() => {
    return () => {
      if (alertTimeoutRef.current) {
        clearTimeout(alertTimeoutRef.current)
      }
    }
  }, [])

  const getTasks = useCallback(
    async (day: number = new Date().getDate()) => {
      const envId = localStorage.getItem('envId')

      if (!envId) {
        showAlert('Environment not found', false)
        return
      }

      const res = await GET_DELIVERY_TASKS(envId, day)

      if (res instanceof Error && 'message' in res) {
        showAlert(res.message, false)
        return
      }
      if (typeof res === 'string') {
        showAlert(res, false)
        return
      }

      setTasks(Array.isArray(res) && res.length >= 1 ? (res as client[]) : [])
    },
    [showAlert]
  )

  const refreshRole = useCallback(
    async (envIdOverride?: string, opts?: { forceRefresh?: boolean }) => {
      if (inFlightRef.current) {
        return inFlightRef.current
      }

      const exec = async () => {
        const envId = envIdOverride?.trim() || localStorage.getItem('envId')

        if (!envId) {
          setIsAllowed(false)
          setUserRole('NONE')
          setIsDelivery(false)
          showAlert('Environment not found', false)
          return
        }

        try {
          const res = await CHECK_ROLE(envId, {
            forceRefresh: opts?.forceRefresh,
          })

          if (res.error) {
            setIsAllowed(false)
            setUserRole(res.role)
            setIsDelivery(false)
            showAlert(res.error, false)
            return
          }

          setIsAllowed(res.allowed)
          setUserRole(res.role)
          setIsDelivery(res.isDelivery)

          try {
            localStorage.setItem('userRole', JSON.stringify(res.role))
          } catch {
            // Ignore storage errors
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to check role'
          setIsAllowed(false)
          setUserRole('NONE')
          setIsDelivery(false)
          showAlert(msg, false)
        } finally {
          inFlightRef.current = null
        }
      }

      inFlightRef.current = exec()
      return inFlightRef.current
    },
    [showAlert]
  )

  useEffect(() => {
    if (didCheckRoleRef.current) return
    didCheckRoleRef.current = true
    void refreshRole()
  }, [refreshRole])

  return (
    <DataContext.Provider
      value={{
        isAllowed,
        userRole,
        isDelivery,
        refreshRole,
        getTasks,
        setTasks,
        tasks,
        showAlert,
      }}
    >
      {children}
      {(alertMessage || alertSuccessMessage) && (
        <div
          className={`fixed top-20 right-3 outline-2 ${alertSuccessMessage ? 'outline-green-600' : 'outline-red-600'
            } outline rounded-md z-50`}
        >
          <div className="bg-white p-4 rounded shadow-md max-w-sm text-center">
            <p className="text-black font-semibold">
              {alertSuccessMessage || alertMessage}
            </p>
          </div>
        </div>
      )}
    </DataContext.Provider>
  )
}

export const DataPhones = () => {
  return useContext(DataContext)
}