"use client"
import Profile from "./Profile"
import { SessionProvider } from "next-auth/react"

import Envirnoment from "./envirnoment/envirnoment"
import Search from "./envirnoment/search"
import Link from "next/link"
import { DataPhones } from "./DataProvider"

export default function Header() {
  const { isAllowed } = DataPhones()
  return (
    <div className="relative flex items-center justify-between  h-[50px] mt-3">
      <div className="flex items-center gap-x-4 pb-0">
        <SessionProvider>
          <Profile />
        </SessionProvider>
        <Search />
      </div>
      {isAllowed === true ?
        <div className="lg:flex items-center gap-x-3 pb-0 hidden">
          <Link href={'/tasks'} className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-2  hover:bg-stone-100 delay-75 cursor-pointer rounded-md delay-100" >Received Tasks</Link>
          <Link href={'/client-mangement'} className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-2  hover:bg-stone-100 delay-75 cursor-pointer " >Client Mangement</Link>
          <Link href={'/'} className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-2  hover:bg-stone-100 delay-75 cursor-pointer " >Home</Link>
          <Envirnoment />
        </div>
        : ''
      }
    </div>
  )
}