"use client"
import Profile from "./Profile"
import { SessionProvider } from "next-auth/react"

import Envirnoment from "./envirnoment/envirnoment"
import Search from "./envirnoment/search"
import Link from "next/link"
import { DataPhones } from "./DataProvider"
import { useEffect, useRef, useState } from "react"

export default function Header() {
  const { isAllowed } = DataPhones()
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])
  return (
    <div className="relative flex items-center justify-between h-[50px] mt-3">
      <div className="flex items-center gap-x-4 pb-0">
        <SessionProvider>
          <Profile />
        </SessionProvider>
        <Search />
      </div>
      {isAllowed === true ? (
        <div className="relative">
          {/* Desktop / Large (>= lg): exact original layout */}
          <div className="hidden lg:flex items-center gap-x-3 pb-0">
            <Link
              href="/tasks"
              className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-2 hover:bg-stone-100 delay-75 cursor-pointer"
            >
              المهام المستلمة
            </Link>
            <Link
              href="/client-mangement"
              className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-2 hover:bg-stone-100 delay-75 cursor-pointer"
            >
              إدارة العملاء
            </Link>
            <Link
              href="/"
              className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-2 hover:bg-stone-100 delay-75 cursor-pointer"
            >
              الرئيسية
            </Link>
            <Envirnoment />
          </div>

          {/* Under Large (< lg): dropdown menu */}
          <div ref={menuRef} className="lg:hidden relative">
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              aria-expanded={open}
              aria-haspopup="menu"
              className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md px-3.5 py-2 hover:bg-stone-100 transition cursor-pointer flex items-center gap-2 text-sm text-slate-900"
            >
              <span>القائمة</span>
              <span className="text-xs">{open ? '▲' : '▼'}</span>
            </button>

            {open && (
              <div
                role="menu"
                className="absolute -left-32 lg:left-0 mt-2 w-56 bg-white border border-blue-200 rounded-2xl shadow-xl p-2 z-50 flex flex-col gap-1.5"
              >
                <Link
                  href="/tasks"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="bg-slate-50 border border-blue-100 rounded-xl font-medium px-3 py-2 text-sm hover:bg-stone-100 transition"
                >
                  المهام المستلمة
                </Link>
                <Link
                  href="/client-mangement"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="bg-slate-50 border border-blue-100 rounded-xl font-medium px-3 py-2 text-sm hover:bg-stone-100 transition"
                >
                  إدارة العملاء
                </Link>
                <Link
                  href="/"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="bg-slate-50 border border-blue-100 rounded-xl font-medium px-3 py-2 text-sm hover:bg-stone-100 transition"
                >
                  الرئيسية
                </Link>
                <div className="pt-1 border-t border-slate-100">
                  <Envirnoment />
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        ''
      )}
    </div>
  )
}