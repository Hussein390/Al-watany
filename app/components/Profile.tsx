"use client"
import { signIn, signOut, useSession } from "next-auth/react"
import { Menubar, MenubarContent, MenubarItem, MenubarMenu } from "@/components/ui/menubar"
import { MenubarTrigger } from "@radix-ui/react-menubar"
import Image from "next/image"

export default function Profile() {
  const { data: session, status } = useSession()
  const username = session?.user?.name ?? ""

  if (status === "loading") {
    return <p className="mr-3 animate-bounce">Loading...</p>
  }

  if (!session) {
    return (
      <div>
        <button
          className="bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md hover:text-stone-300 m-2 p-2"
          onClick={() => signIn("google", { callbackUrl: "/" })}
        >
          Sign In
        </button>
      </div>
    )
  }

  return (
    <Menubar className="border-none">
      <MenubarMenu>
        <MenubarTrigger>
          <div className="flex items-center gap-x-3 cursor-pointer bg-slate-50 border rounded-2xl font-medium border-blue-200 shadow-md p-2 hover:bg-slate-100 hover:ease-in-out">
            <h2 className="text-sm font-semibold text-black">
              {username.length > 15 ? username.slice(0, 15) : username}
            </h2>
            {session.user?.image && (
              <Image
                width={26}
                height={26}
                className="rounded-full"
                src={session.user.image}
                alt={username || "User avatar"}
              />
            )}
          </div>
        </MenubarTrigger>
        <MenubarContent className="border-none z-20 bg-white hover:bg-slate-100 delay-100">
          <MenubarItem
            className="cursor-pointer"
            onClick={() => signOut({ callbackUrl: "/" })}
          >
            Logout
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  )
}