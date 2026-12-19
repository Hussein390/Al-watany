"use server"
import { db } from '@/db';
import { supabase } from '@/supabase';
import { startOfDay, endOfDay } from 'date-fns';
import { auth } from "@/auth" // adjust path to your NextAuth/Auth.js export
import { revalidatePath } from 'next/cache';
import {
  clearRoleCookie,
  getMatchedRoleCookie,
  type RoleType,
  setRoleCookie,
} from './role-cookie'
// ENVIRONMENT CREATION
export async function CREATE_ENVIRONMENT({name, password}: {name: string, password: string}) {  
  try {    
    const session = await auth();
  
    if (!session?.user?.email) {
        return ("You need to sing in first" )
    }
    const user = await db.user.findUnique({where: {email: session.user.email}});
      
      if (!user || !user.id) {
        return ("User Not Found");
    }
    const if_envirnoment_existsed = await db.environment.findMany({ where: { name } });
  
      if (!name || if_envirnoment_existsed!.length >=1) {
        return ("Name already exists");
    }
    const environment = await db.environment.create({
      data: {
        name,
        password,
        ownerId: user.id
      }
    })
    console.log("environment created successfully");
    return environment
  } catch (err: unknown) {
    if (err instanceof Error) return ("Error----" + err.message)
    else return "Unknown Error occurred"
  }

}
// ENVIRONMENT DISPLAY
export async function GET_ENVIRONMENT({ name }: { name: string }) {
  try {    
    const session = await auth();
  
    if (!session?.user?.email) {
        return ("You need to sing in first" )
    }
    const [user, environment] = await Promise.all([
      db.user.findUnique({ where: { email: session.user.email } }),
      db.environment.findMany({
        where: {
          name: { contains: name.trim(), mode: 'insensitive' },
        }, include: {
          clients: true,
          collaborators: true,
          owner: true
        } }),
    ]);
      
      if (!user || !user.id) {
        return ("User Not Found");
    }

    return environment
  } catch (err: unknown) {
    if (err instanceof Error) return ("Error----" + err.message)
    else return "Unknown Error occurred"
  }
}
export async function GET_ENVIRONMENT_BY_ID({ id }: { id: string }) {
  try {    
    const session = await auth();
  
    if (!session?.user?.email) {
        return ("You need to sing in first" )
    }
    const [user, environment] = await Promise.all([
      db.user.findUnique({ where: { email: session.user.email } }),
      db.environment.findUnique({
        where: { id },
        include: {
          owner: true
        }
      }),
    ]);
      
      if (!user || !user.id) {
        return ("User Not Found");
    }
    

    console.log("environment created successfully");
    return environment
  } catch (err: unknown) {
    if (err instanceof Error) return ("Error----" + err.message)
    else return "Unknown Error occurred"
  }
}
export async function DELETE_ENVIRONMENT_BY_ID({ id, password }: { id: string, password: string }) {
  try {    
    const session = await auth();
  
    if (!session?.user?.email) {
        return ("You need to sing in first" )
    }
    const [user, environment] = await Promise.all([
      db.user.findUnique({ where: { email: session.user.email } }),
      db.environment.findUnique({
        where: { id },
        select: { ownerId: true },
      }),
    ]);
      
      if (!user || !user.id) {
        return ("User Not Found");
    }

    if (!environment) return "Environment Not Found";
    const isOwner = environment.ownerId === user.id;
    if (!isOwner) {
      return "You are not allowed to delete this environment";
    }
    await db.environment.delete({
      where: {
        id,
        password
      },
      include: {
        clients: true,
        installments: true,
        collaborators: true, 
        owner: true
      }
    });

    console.log("environment deleted successfully");
    return 'environment deleted successfully'
  } catch (err: unknown) {
    if (err instanceof Error) return ("Error----" + err.message)
    else return "Unknown Error occurred"
  }
}




export async function Get_Environment_Overview(environmentIdRaw: string) {
  try {
    const authCheck = await getAuthorizedUserAndEnv(environmentIdRaw)
    if (!authCheck.ok) return authCheck

    const { environment } = authCheck

    const [rawClients, rawPayments] = await Promise.all([
      db.client.findMany({
        where: { environmentId: environment.id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          clientName: true,
          clientImage: true,
          IDBackImage: true,
          IDFrontImage: true,
          phone: true,
          address: true,
          latitude: true,
          longitude: true,
          createdAt: true,
          installments: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              stufName: true,
              isReceived: true,
              proposalImage: true,
              principalAmount: true,
              profitAmount: true,
              currentAmount: true,
              dailyAmount: true,
              remainingAmount: true,
              status: true,
              createdAt: true,
              user: true,
            },
          },
        },
      }),
      db.dailyPays.findMany({
        where: {
          installment: {
            environmentId: environment.id,
          },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          amountPaid: true,
          deliveryName: true,
          note: true,
          createdAt: true,
          installment: {
            select: {
              id: true,
              stufName: true,
              remainingAmount: true,
              client: {
                select: {
                  id: true,
                  clientName: true,
                  phone: true,
                },
              },
            },
          },
        },
      }),
    ])

    // Sum only payments due on or before today's end per installment
    const todayEndMs = endOfLocalDay(new Date()).getTime()
    const duePaidByInstallmentId = new Map<string, number>()

    for (const pay of rawPayments) {
      const instId = pay.installment?.id
      if (!instId) continue
      const createdAtMs = new Date(pay.createdAt).getTime()
      if (!Number.isNaN(createdAtMs) && createdAtMs <= todayEndMs) {
        duePaidByInstallmentId.set(
          instId,
          (duePaidByInstallmentId.get(instId) ?? 0) + Number(pay.amountPaid || 0)
        )
      }
    }

    // Settle any installments whose stored balance is ahead/behind due days
    const syncedBalanceByInstallmentId = new Map<
      string,
      { currentAmount: number; remainingAmount: number; status: string }
    >()
    const syncUpdates: Promise<unknown>[] = []

    for (const client of rawClients) {
      for (const inst of client.installments) {
        const duePaid = duePaidByInstallmentId.get(inst.id) ?? 0
        const totalContract =
          Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
        const nextRemainingAmount = Math.max(0, totalContract - duePaid)
        const nextStatus = nextRemainingAmount === 0 ? "COMPLETED" : "ACTIVE"

        const drifted =
          Number(inst.currentAmount || 0) !== duePaid ||
          Number(inst.remainingAmount || 0) !== nextRemainingAmount ||
          inst.status !== nextStatus

        if (drifted) {
          syncedBalanceByInstallmentId.set(inst.id, {
            currentAmount: duePaid,
            remainingAmount: nextRemainingAmount,
            status: nextStatus,
          })

          syncUpdates.push(
            db.installment.update({
              where: { id: inst.id },
              data: {
                currentAmount: duePaid,
                remainingAmount: nextRemainingAmount,
                status: nextStatus,
              },
            })
          )
        }
      }
    }

    if (syncUpdates.length > 0) {
      await Promise.all(syncUpdates)
    }

    // Resolve delivery names ONCE for all payments
    const resolvedPayments = await resolveDeliveryNames(rawPayments)

    // Keep payment installment remainingAmount consistent with settled balances
    const normalizedPayments = resolvedPayments.map((pay) => {
      const instId = pay.installment?.id
      const synced = instId ? syncedBalanceByInstallmentId.get(instId) : undefined
      if (!pay.installment || !synced) return pay
      return {
        ...pay,
        installment: {
          ...pay.installment,
          remainingAmount: synced.remainingAmount,
        },
      }
    })

    // Group payments by installmentId in a single pass
    const paymentsByInstallmentId = new Map<string, typeof normalizedPayments>()
    for (const pay of normalizedPayments) {
      const instId = pay.installment?.id
      if (!instId) continue
      const list = paymentsByInstallmentId.get(instId)
      if (list) {
        list.push(pay)
      } else {
        paymentsByInstallmentId.set(instId, [pay])
      }
    }

    const clients = rawClients.map((client) => ({
      ...client,
      installments: client.installments.map((inst) => {
        const synced = syncedBalanceByInstallmentId.get(inst.id)
        return {
          ...inst,
          ...(synced ?? {}),
          dailyPays: paymentsByInstallmentId.get(inst.id) ?? [],
        }
      }),
    }))

    return {
      ok: true as const,
      clients,
      payments: normalizedPayments,
    }
  } catch (err: unknown) {
    console.error("Get_Environment_Overview error:", err)
    return {
      ok: false as const,
      error: "حدث خطأ في الخادم أثناء جلب بيانات العملاء والأقساط والدفعات.",
    }
  }
}
export async function Get_Delivery_Tasks_And_Daily_History(
  environmentIdRaw: string
) {
  try {
    const authCheck = await getAuthorizedUserAndEnv(environmentIdRaw)
    if (!authCheck.ok) return authCheck

    const { environment } = authCheck

    const [rawClients, rawPayments] = await Promise.all([
      db.client.findMany({
        where: { environmentId: environment.id },
        orderBy: { clientName: 'asc' },
        select: {
          id: true,
          clientName: true,
          phone: true,
          address: true,
          installments: {
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              stufName: true,
              isReceived: true,
              principalAmount: true,
              profitAmount: true,
              currentAmount: true,
              dailyAmount: true,
              remainingAmount: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
      db.dailyPays.findMany({
        where: {
          installment: {
            environmentId: environment.id,
          },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          amountPaid: true,
          deliveryName: true,
          note: true,
          createdAt: true,
          installment: {
            select: {
              id: true,
              stufName: true,
              dailyAmount: true,
              remainingAmount: true,
              client: {
                select: {
                  id: true,
                  clientName: true,
                  phone: true,
                },
              },
            },
          },
        },
      }),
    ])

    const payments = await resolveDeliveryNames(rawPayments)

    // Sum only payments due on or before today's end per installment
    const todayEndMs = endOfLocalDay(new Date()).getTime()
    const duePaidByInstallmentId = new Map<string, number>()

    for (const pay of payments) {
      const instId = pay.installment?.id
      if (!instId) continue
      const createdAtMs = new Date(pay.createdAt).getTime()
      if (!Number.isNaN(createdAtMs) && createdAtMs <= todayEndMs) {
        duePaidByInstallmentId.set(
          instId,
          (duePaidByInstallmentId.get(instId) ?? 0) + Number(pay.amountPaid || 0)
        )
      }
    }

    // Settle drifted installment balances day-by-day
    const syncedBalanceByInstallmentId = new Map<
      string,
      { currentAmount: number; remainingAmount: number; status: string }
    >()
    const syncUpdates: Promise<unknown>[] = []

    for (const client of rawClients) {
      for (const inst of client.installments) {
        const duePaid = duePaidByInstallmentId.get(inst.id) ?? 0
        const totalContract =
          Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
        const nextRemainingAmount = Math.max(0, totalContract - duePaid)
        const nextStatus = nextRemainingAmount === 0 ? 'COMPLETED' : 'ACTIVE'

        const drifted =
          Number(inst.currentAmount || 0) !== duePaid ||
          Number(inst.remainingAmount || 0) !== nextRemainingAmount ||
          inst.status !== nextStatus

        if (drifted) {
          syncedBalanceByInstallmentId.set(inst.id, {
            currentAmount: duePaid,
            remainingAmount: nextRemainingAmount,
            status: nextStatus,
          })

          syncUpdates.push(
            db.installment.update({
              where: { id: inst.id },
              data: {
                currentAmount: duePaid,
                remainingAmount: nextRemainingAmount,
                status: nextStatus,
              },
            })
          )
        }
      }
    }

    if (syncUpdates.length > 0) {
      await Promise.all(syncUpdates)
    }

    const normalizedPayments = payments.map((pay) => {
      const instId = pay.installment?.id
      const synced = instId ? syncedBalanceByInstallmentId.get(instId) : undefined
      if (!pay.installment || !synced) return pay
      return {
        ...pay,
        installment: {
          ...pay.installment,
          remainingAmount: synced.remainingAmount,
        },
      }
    })

    // Group all dailyPays (including future advance rows) by installmentId for DailyCutForm
    const paymentsByInstallmentId = new Map<string, typeof normalizedPayments>()
    for (const pay of normalizedPayments) {
      const instId = pay.installment?.id
      if (!instId) continue
      const list = paymentsByInstallmentId.get(instId)
      if (list) {
        list.push(pay)
      } else {
        paymentsByInstallmentId.set(instId, [pay])
      }
    }

    const clients = rawClients.map((client) => ({
      ...client,
      installments: client.installments.map((inst) => {
        const synced = syncedBalanceByInstallmentId.get(inst.id)
        return {
          ...inst,
          ...(synced ?? {}),
          dailyPays: paymentsByInstallmentId.get(inst.id) ?? [],
        }
      }),
    }))

    return {
      ok: true as const,
      clients,
      payments: normalizedPayments,
    }
  } catch (err: unknown) {
    console.error('Get_Delivery_Tasks_And_Daily_History error:', err)
    return {
      ok: false as const,
      error: 'حدث خطأ أثناء جلب مهام المندوب وسجل الدفعات اليومية.',
    }
  }
}

function normalizePhoneDigits(raw: string): string {
  const arabicDigitsMap: Record<string, string> = {
    "٠": "0",
    "١": "1",
    "٢": "2",
    "٣": "3",
    "٤": "4",
    "٥": "5",
    "٦": "6",
    "٧": "7",
    "٨": "8",
    "٩": "9",
  }

  return raw
    .replace(/[٠-٩]/g, (d) => arabicDigitsMap[d] ?? d)
    .replace(/\D/g, "")
}

export async function Lookup_Client_By_Phone(
  phone: string,
  environmentId?: string
) {
  try {
    const cleanPhone = normalizePhoneDigits(phone || "")
    if (cleanPhone.length < 6) {
      return {
        ok: false as const,
        error: "يرجى إدخال رقم هاتف صحيح للبحث.",
      }
    }

    const lookupLength = Math.min(cleanPhone.length, 9)
    const tailDigits = cleanPhone.slice(-lookupLength)

    const clients = await db.client.findMany({
      where: {
        ...(environmentId ? { environmentId } : {}),
        phone: {
          contains: tailDigits,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        clientName: true,
        phone: true,
        address: true,
        createdAt: true,
        installments: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            stufName: true,
            isReceived: true,
            principalAmount: true,
            profitAmount: true,
            currentAmount: true,
            dailyAmount: true,
            remainingAmount: true,
            status: true,
            createdAt: true,
            dailyPays: {
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                amountPaid: true,
                deliveryName: true,
                note: true,
                createdAt: true,
              },
            },
          },
        },
      },
    })

    const exactOrCloseMatches = clients.filter((c) => {
      const dbDigits = normalizePhoneDigits(c.phone || "")
      return dbDigits === cleanPhone || dbDigits.endsWith(tailDigits)
    })

    const finalClients = exactOrCloseMatches.length > 0 ? exactOrCloseMatches : clients

    if (finalClients.length === 0) {
      return {
        ok: false as const,
        error: "لم يتم العثور على أي عميل بهذا الرقم.",
      }
    }

    const resolvedClients = await Promise.all(
      finalClients.map(async (client) => ({
        ...client,
        installments: await Promise.all(
          client.installments.map(async (inst) => ({
            ...inst,
            dailyPays: await resolveDeliveryNames(inst.dailyPays),
          }))
        ),
      }))
    )

    return {
      ok: true as const,
      clients: resolvedClients,
    }
  } catch (err: unknown) {
    console.error("Lookup_Client_By_Phone error:", err)
    return {
      ok: false as const,
      error: "حدث خطأ أثناء البحث عن معلومات العميل.",
    }
  }
}


// Edit

export async function Update_Daily_Pay(params: {
  paymentId: string
  newAmountPaid: number
  note?: string
}) {
  try {
    const paymentId = params.paymentId?.trim()
    const nextAmount = Number(params.newAmountPaid)

    if (!paymentId) {
      return { ok: false as const, error: 'معرّف الدفعة غير صالح.' }
    }

    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      return { ok: false as const, error: 'يجب أن يكون المبلغ أكبر من صفر.' }
    }

    const existingPay = await db.dailyPays.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        amountPaid: true,
        installmentId: true,
      },
    })

    if (!existingPay) {
      return { ok: false as const, error: 'الدفعة غير موجودة.' }
    }

    const updatedPayment = await db.dailyPays.update({
      where: { id: paymentId },
      data: {
        amountPaid: nextAmount,
        ...(params.note !== undefined ? { note: params.note.trim() || null } : {}),
      },
      select: {
        id: true,
        amountPaid: true,
        deliveryName: true,
        note: true,
        createdAt: true,
        installmentId: true,
      },
    })

    const diff = nextAmount - Number(existingPay.amountPaid || 0)
    let updatedInstallment: {
      id: string
      currentAmount: number
      remainingAmount: number
      status: string
    } | null = null

    if (diff !== 0) {
      const inst = await db.installment.findUnique({
        where: { id: existingPay.installmentId },
        select: {
          id: true,
          principalAmount: true,
          profitAmount: true,
          currentAmount: true,
        },
      })

      if (inst) {
        const nextCurrent = Math.max(0, Number(inst.currentAmount || 0) + diff)
        const totalContract =
          Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
        const nextRemaining = Math.max(0, totalContract - nextCurrent)
        const nextStatus = nextRemaining === 0 ? 'COMPLETED' : 'ACTIVE'

        updatedInstallment = await db.installment.update({
          where: { id: inst.id },
          data: {
            currentAmount: nextCurrent,
            remainingAmount: nextRemaining,
            status: nextStatus,
          },
          select: {
            id: true,
            currentAmount: true,
            remainingAmount: true,
            status: true,
          },
        })
      }
    }

    return {
      ok: true as const,
      payment: updatedPayment,
      installment: updatedInstallment,
    }
  } catch (err: unknown) {
    console.error('Update_Daily_Pay error:', err)
    return { ok: false as const, error: 'حدث خطأ أثناء تعديل المبلغ.' }
  }
}

export async function Delete_Daily_Pay(paymentIdRaw: string) {
  try {
    const paymentId = paymentIdRaw?.trim()
    if (!paymentId) {
      return { ok: false as const, error: 'معرّف الدفعة غير صالح.' }
    }

    const existingPay = await db.dailyPays.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        amountPaid: true,
        installmentId: true,
      },
    })

    if (!existingPay) {
      return { ok: false as const, error: 'الدفعة غير موجودة.' }
    }

    await db.dailyPays.delete({
      where: { id: paymentId },
    })

    const removedAmount = Number(existingPay.amountPaid || 0)
    let updatedInstallment: {
      id: string
      currentAmount: number
      remainingAmount: number
      status: string
    } | null = null

    const inst = await db.installment.findUnique({
      where: { id: existingPay.installmentId },
      select: {
        id: true,
        principalAmount: true,
        profitAmount: true,
        currentAmount: true,
      },
    })

    if (inst) {
      const nextCurrent = Math.max(0, Number(inst.currentAmount || 0) - removedAmount)
      const totalContract =
        Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
      const nextRemaining = Math.max(0, totalContract - nextCurrent)
      const nextStatus = nextRemaining === 0 ? 'COMPLETED' : 'ACTIVE'

      updatedInstallment = await db.installment.update({
        where: { id: inst.id },
        data: {
          currentAmount: nextCurrent,
          remainingAmount: nextRemaining,
          status: nextStatus,
        },
        select: {
          id: true,
          currentAmount: true,
          remainingAmount: true,
          status: true,
        },
      })
    }

    return {
      ok: true as const,
      deletedId: paymentId,
      installment: updatedInstallment,
    }
  } catch (err: unknown) {
    console.error('Delete_Daily_Pay error:', err)
    return { ok: false as const, error: 'حدث خطأ أثناء حذف الدفعة.' }
  }
}
//ADD A COLLABORATOR
type AddColla = {
  email: string,
  environmentId: string,
  role: AddColla_Role,
  address?: string,
  deliveryCost?: number,
}
enum AddColla_Role {
  DELIVERY = 'DELIVERY',  
  VIEWER = 'VIEWER',
  ADMIN = 'ADMIN',
}
export async function ADD_COLLABORATOR({ email, environmentId, role, address, deliveryCost }: AddColla) {
  try {
    const session = await auth();
    if (!session?.user?.email) return "You need to sign in first";
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) return "Please, enter a valid email \"example@email.com\"✅";

    const [user, environment, invitedUser] = await Promise.all([
      db.user.findUnique({ where: { email: session.user.email } }),
      db.environment.findUnique({
      where: { id: environmentId },
      select: { ownerId: true },
      }),
      await db.user.findUnique({ where: { email } })
    ]);

    if (!user?.id) return "User Not Found";

    if (!environment) return "Environment Not Found";


     // Find the user being invited
    if (!invitedUser) return "User with this email does not exist";

    // Check if the invited user is already a collaborator in this environment
    const isCollaboratorExist = await db.collaborator.findFirst({
      where: {
        userId: invitedUser.id,
        environmentId,
      },
    });
    if (isCollaboratorExist) return "This user is already a collaborator";

    // Check if current user is either the owner or a collaborator with permissions
    const isCollaborator = await db.collaborator.findFirst({
      where: { environmentId, userId: user.id },
    });

    const isOwner = environment.ownerId === user.id;
    if (!isOwner && (!isCollaborator || ['VIEWER', 'DELIVERY'].includes(isCollaborator.role))) {
      return "You are not allowed to add";
    }

    if (role === AddColla_Role.DELIVERY) {
      await db.collaborator.create({
      data: {
        userId: invitedUser.id,
        environmentId,
          role,
          deliveryProfile: {
            create: {
              address,
              deliveryCost,
              delivered: 0,
            },
          },
      },
      });
    } else if ([AddColla_Role.ADMIN, AddColla_Role.VIEWER].includes(role)) {
      await db.collaborator.create({
        data: {
          userId: invitedUser.id,
          environmentId,
          role,
        },
      })
    } 

    return "Collaborator added successfully";
  } catch (err: unknown) {
    if (err instanceof Error) return "Error----" + err.message;
    else return "Unknown Error occurred";
  }
}
export async function GET_COLLABORATORS(environmentId: string) {
  try {
    const session = await auth();
    if (!session?.user?.email) return "You need to sign in first";
      
      const user = await db.user.findUnique({ where: { email: session.user.email } });
      if (!user?.id) return "User Not Found";
  
      const environment = await db.environment.findUnique({
      where: { id: environmentId },
      include: {
        collaborators: {
          where: { userId: user.id }, 
          select: { role: true },
        },
      },
    });

    if (!environment) return "Environment ID Is Not Found";

    const isOwner = environment.ownerId === user.id;
    const isCollaborator = environment.collaborators[0];
      if (!isOwner && !isCollaborator) {
        return "Oh sorry, You are not allowed to view";
      }
  
      const collaborators = await db.collaborator.findMany({
        where: { environmentId },
        include: { user: true, deliveryProfile: true },
      });
  
        return collaborators;
    } catch (err: unknown) {
      if (err instanceof Error) return "Error----" + err.message;
      else return "Unknown Error occurred";
    }
}
  




export type EnvironmentRole = 'OWNER' | 'ADMIN' | 'VIEWER' | 'DELIVERY' | 'NONE'

export type CheckRoleResponse = {
  allowed: boolean
  role: EnvironmentRole
  error?: string
}


export interface CheckRoleResult {
  allowed: boolean
  role: RoleType
  isDelivery: boolean
  error?: string
}

export async function CHECK_ROLE(
  environmentId: string,
  options?: { forceRefresh?: boolean }
): Promise<CheckRoleResult> {
  try {
    const cleanEnvId = environmentId?.trim()
    if (!cleanEnvId) {
      return {
        allowed: false,
        role: 'NONE',
        isDelivery: false,
        error: 'Environment ID is required',
      }
    }

    const session = await auth()
    const email = session?.user?.email?.toLowerCase().trim()

    // لا توجد جلسة حالية -> امسح الكوكي إن وُجد
    if (!email) {
      await clearRoleCookie()
      return {
        allowed: false,
        role: 'NONE',
        isDelivery: false,
        error: 'You need to sign in first',
      }
    }

    // مطابقة الكوكي مع إيميل الجلسة الحالية و envId (وإذا اختلف الإيميل يتم مسحه تلقائياً)
    if (!options?.forceRefresh) {
      const matched = await getMatchedRoleCookie(email, cleanEnvId)
      if (matched) {
        return {
          allowed: matched.role !== 'NONE' && !matched.isDelivery,
          role: matched.role,
          isDelivery: matched.isDelivery,
        }
      }
    }

    // جلب الدور من قاعدة البيانات للحساب الحالي وتحديث الكوكي له
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    })

    if (!user?.id) {
      await clearRoleCookie()
      return {
        allowed: false,
        role: 'NONE',
        isDelivery: false,
        error: 'User Not Found',
      }
    }

    const environment = await db.environment.findUnique({
      where: { id: cleanEnvId },
      select: {
        ownerId: true,
        collaborators: {
          where: { userId: user.id },
          select: { role: true },
          take: 1,
        },
      },
    })

    if (!environment) {
      return {
        allowed: false,
        role: 'NONE',
        isDelivery: false,
        error: 'Environment ID Is Not Found',
      }
    }

    let resolvedRole: RoleType = 'NONE'
    if (environment.ownerId === user.id) {
      resolvedRole = 'OWNER'
    } else {
      const collabRole = environment.collaborators[0]?.role as RoleType | undefined
      if (collabRole === 'ADMIN' || collabRole === 'VIEWER' || collabRole === 'DELIVERY') {
        resolvedRole = collabRole
      }
    }

    if (resolvedRole === 'NONE') {
      await clearRoleCookie()
      return {
        allowed: false,
        role: 'NONE',
        isDelivery: false,
        error: 'Either sign in or create an environment',
      }
    }

    const isDelivery = resolvedRole === 'DELIVERY'
    const allowed = !isDelivery

    await setRoleCookie({
      userId: user.id,
      email: user.email?.toLowerCase().trim() ?? email,
      envId: cleanEnvId,
      role: resolvedRole,
      isDelivery,
    })

    return { allowed, role: resolvedRole, isDelivery }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown Error occurred'
    return {
      allowed: false,
      role: 'NONE',
      isDelivery: false,
      error: `Error----${message}`,
    }
  }
}



export interface AddClientOnlyInput {
  environmentId: string
  clientName: string
  clientImage?: string | null
  IDFrontImage?: string | null
  IDBackImage?: string | null
  phone: string
  address: string
  latitude?: number | null
  longitude?: number | null
}

export interface AddInstallmentOnlyInput {
  environmentId: string
  clientId: string
  stufName: string
  proposalImage?: string | null
  isReceived: boolean
  principalAmount: number
  profitAmount: number
  currentAmount?: number
  dailyAmount: number
}

function isValidImageUrl(value?: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.startsWith("/")) return trimmed
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

function isValidCoord(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  if (value < min || value > max) return null
  return value
}

async function getAuthorizedUserAndEnv(environmentIdRaw: string) {
  const session = await auth()
  const email = session?.user?.email?.trim().toLowerCase()
  if (!email) {
    return { ok: false as const, error: "يجب تسجيل الدخول أولاً." }
  }

  const dbUser = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
    },
  })
  if (!dbUser) {
    return { ok: false as const, error: "لم يتم العثور على حساب المستخدم." }
  }

  const environmentId = environmentIdRaw?.trim()
  if (!environmentId) {
    return { ok: false as const, error: "معرّف بيئة العمل مطلوب." }
  }

  const environment = await db.environment.findUnique({
    where: { id: environmentId },
    select: {
      id: true,
      ownerId: true,
      collaborators: {
        where: { userId: dbUser.id },
        select: { role: true },
      },
    },
  })

  if (!environment) {
    return { ok: false as const, error: "بيئة العمل غير موجودة." }
  }

  const isOwner = environment.ownerId === dbUser.id
  const collaboratorRole = environment.collaborators[0]?.role
  const canWrite =
    isOwner || collaboratorRole === "ADMIN" || collaboratorRole === "DELIVERY"

  if (!canWrite) {
    return {
      ok: false as const,
      error: "ليس لديك صلاحية لإضافة بيانات في بيئة العمل هذه.",
    }
  }

  return {
    ok: true as const,
    dbUser,
    sessionUserName: session?.user?.name?.trim() || null,
    environment,
  }
}

export async function Add_Client_Only(input: AddClientOnlyInput) {
  try {
    const authCheck = await getAuthorizedUserAndEnv(input.environmentId)
    if (!authCheck.ok) return authCheck

    const { dbUser, environment } = authCheck

    const clientName = input.clientName?.trim()
    const phone = input.phone?.trim()
    const address = input.address?.trim()

    if (!clientName || clientName.length < 2 || clientName.length > 120) {
      return { ok: false as const, error: "يرجى إدخال اسم عميل صحيح." }
    }
    if (!phone || phone.length < 6 || phone.length > 30) {
      return { ok: false as const, error: "يرجى إدخال رقم هاتف صحيح." }
    }
    if (!address || address.length < 2 || address.length > 250) {
      return { ok: false as const, error: "يرجى إدخال عنوان صحيح." }
    }

    const safeClientImage = isValidImageUrl(input.clientImage)
    const safeIDFrontImage = isValidImageUrl(input.IDFrontImage)
    const safeIDBackImage = isValidImageUrl(input.IDBackImage)
    const safeLatitude = isValidCoord(input.latitude, -90, 90)
    const safeLongitude = isValidCoord(input.longitude, -180, 180)

    const createdClient = await db.client.create({
      data: {
        clientName,
        clientImage: safeClientImage,
        IDFrontImage: safeIDFrontImage,
        IDBackImage: safeIDBackImage,
        phone,
        address,
        latitude: safeLatitude,
        longitude: safeLongitude,
        environmentId: environment.id,
        userId: dbUser.id,
      },
    })

    revalidatePath("/")

    return {
      ok: true as const,
      message: "تمت إضافة العميل بنجاح.",
      client: createdClient,
    }
  } catch (err: unknown) {
    console.error("Add_Client_Only error:", err)
    return {
      ok: false as const,
      error: "حدث خطأ في الخادم أثناء إضافة العميل.",
    }
  }
}

export async function Add_Installment_Only(input: AddInstallmentOnlyInput) {
  try {
    const authCheck = await getAuthorizedUserAndEnv(input.environmentId)
    if (!authCheck.ok) return authCheck

    const { dbUser, environment } = authCheck

    const clientId = input.clientId?.trim()
    const stufName = input.stufName?.trim()

    if (!clientId) {
      return { ok: false as const, error: "يرجى اختيار العميل." }
    }
    if (!stufName || stufName.length < 1 || stufName.length > 120) {
      return { ok: false as const, error: "يرجى إدخال اسم مادة أو قسط صحيح." }
    }
    if (typeof input.isReceived !== "boolean") {
      return { ok: false as const, error: "حالة الاستلام غير صحيحة." }
    }

    const principalAmount = Number(input.principalAmount)
    const profitAmount = Number(input.profitAmount)
    const currentAmount =
      input.currentAmount === undefined ? 0 : Number(input.currentAmount)
    const dailyAmount = Number(input.dailyAmount)

    if (
      !Number.isSafeInteger(principalAmount) ||
      !Number.isSafeInteger(profitAmount) ||
      !Number.isSafeInteger(currentAmount) ||
      !Number.isSafeInteger(dailyAmount)
    ) {
      return { ok: false as const, error: "يجب أن تكون المبالغ أرقاماً صحيحة." }
    }

    if (principalAmount <= 0) {
      return { ok: false as const, error: "يجب أن يكون رأس المال أكبر من 0." }
    }
    if (profitAmount < 0 || currentAmount < 0) {
      return {
        ok: false as const,
        error: "لا يمكن أن يكون الربح أو المبلغ الحالي سالباً.",
      }
    }
    if (dailyAmount <= 0) {
      return { ok: false as const, error: "يجب أن يكون القسط اليومي أكبر من 0." }
    }

    const totalAmount = principalAmount + profitAmount
    if (dailyAmount > totalAmount) {
      return {
        ok: false as const,
        error: "لا يمكن أن يتجاوز القسط اليومي إجمالي المبلغ المستحق.",
      }
    }

    const client = await db.client.findFirst({
      where: {
        id: clientId,
        environmentId: environment.id,
      },
      select: { id: true },
    })

    if (!client) {
      return {
        ok: false as const,
        error: "العميل غير موجود في بيئة العمل هذه.",
      }
    }

    const remainingAmount = Math.max(0, totalAmount - currentAmount)
    const safeProposalImage = isValidImageUrl(input.proposalImage)

    const createdInstallment = await db.installment.create({
      data: {
        stufName,
        proposalImage: safeProposalImage,
        isReceived: input.isReceived,
        principalAmount,
        profitAmount,
        currentAmount,
        dailyAmount,
        remainingAmount,
        clientId: client.id,
        environmentId: environment.id,
        userId: dbUser.id,
      },
    })

    revalidatePath("/")

    return {
      ok: true as const,
      message: "تمت إضافة القسط بنجاح.",
      installment: createdInstallment,
    }
  } catch (err: unknown) {
    console.error("Add_Installment_Only error:", err)
    return {
      ok: false as const,
      error: "حدث خطأ في الخادم أثناء إضافة القسط.",
    }
  }
}

export async function Get_Clients(environmentIdRaw: string) {
  try {
    const authCheck = await getAuthorizedUserAndEnv(environmentIdRaw)
    if (!authCheck.ok) return authCheck

    const { environment } = authCheck

    const clients = await db.client.findMany({
      where: {
        environmentId: environment.id,
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        clientName: true,
        clientImage: true,
        phone: true,
        address: true,
        latitude: true,
        longitude: true,
        createdAt: true,
        installments: {
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            stufName: true,
            isReceived: true,
            principalAmount: true,
            profitAmount: true,
            currentAmount: true,
            dailyAmount: true,
            remainingAmount: true,
            status: true,
            createdAt: true,
          },
        },
      },
    })

    return {
      ok: true as const,
      clients,
    }
  } catch (err: unknown) {
    console.error("Get_Clients error:", err)
    return {
      ok: false as const,
      error: "حدث خطأ في الخادم أثناء جلب قائمة العملاء.",
    }
  }
}







function splitAmountAcrossDays(totalAmount: number, daysCount: number): number[] {
  const safeTotal = Math.round(totalAmount)
  const safeDays = Math.max(1, Math.floor(daysCount))
  const base = Math.floor(safeTotal / safeDays)
  const remainder = safeTotal - base * safeDays

  return Array.from({ length: safeDays }, (_, idx) =>
    idx === 0 ? base + remainder : base
  )
}

function buildDayNoonDate(baseNow: Date, offsetDays: number): Date {
  return new Date(
    baseNow.getFullYear(),
    baseNow.getMonth(),
    baseNow.getDate() + offsetDays,
    12,
    0,
    0,
    0
  )
}

function startOfLocalDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    0,
    0,
    0,
    0
  )
}

function endOfLocalDay(date: Date, offsetDays = 0): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + offsetDays,
    23,
    59,
    59,
    999
  )
}

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export async function Sync_Installment_Balance_To_Today(installmentId: string) {
  const inst = await db.installment.findUnique({
    where: { id: installmentId },
    select: {
      id: true,
      principalAmount: true,
      profitAmount: true,
      dailyPays: {
        where: { createdAt: { lte: endOfLocalDay(new Date()) } },
        select: { amountPaid: true },
      },
    },
  })
  if (!inst) return null

  const appliedPaid = inst.dailyPays.reduce(
    (sum, p) => sum + Number(p.amountPaid || 0),
    0
  )
  const totalContract =
    Number(inst.principalAmount || 0) + Number(inst.profitAmount || 0)
  const remainingAmount = Math.max(0, totalContract - appliedPaid)
  const status = remainingAmount === 0 ? 'COMPLETED' : 'ACTIVE'

  return db.installment.update({
    where: { id: inst.id },
    data: {
      currentAmount: appliedPaid,
      remainingAmount,
      status,
    },
    select: {
      id: true,
      currentAmount: true,
      remainingAmount: true,
      status: true,
    },
  })
}

export async function Record_Daily_Pay(params: {
  installmentId: string
  amountPaid: number
  advanceDays?: number
  deliveryName?: string | null
  note?: string | null
}) {
  try {
    const installmentId = params.installmentId?.trim()
    const amountPaid = Math.round(Number(params.amountPaid))
    const advanceDays = Math.min(
      365,
      Math.max(1, Math.floor(Number(params.advanceDays) || 1))
    )

    if (!installmentId) {
      return { ok: false as const, error: 'معرّف القسط غير صالح.' }
    }

    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
      return { ok: false as const, error: 'يجب أن يكون المبلغ أكبر من صفر.' }
    }

    const installment = await db.installment.findUnique({
      where: { id: installmentId },
      select: {
        id: true,
        environmentId: true,
        principalAmount: true,
        profitAmount: true,
        currentAmount: true,
        remainingAmount: true,
        status: true,
      },
    })

    if (!installment) {
      return { ok: false as const, error: 'القسط غير موجود.' }
    }

    const authCheck = await getAuthorizedUserAndEnv(installment.environmentId)
    if (!authCheck.ok) {
      return authCheck
    }

    const authUserId =
      (authCheck as { dbUser?: { id?: string; name?: string | null; email?: string | null } })
        .dbUser?.id ?? null

    let dbUserName: string | null =
      (authCheck as { dbUser?: { name?: string | null } }).dbUser?.name?.trim() ||
      null
    let dbUserEmail: string | null =
      (authCheck as { dbUser?: { email?: string | null } }).dbUser?.email?.trim() ||
      null

    if (authUserId && (!dbUserName || !dbUserEmail)) {
      const foundUser = await db.user.findUnique({
        where: { id: authUserId },
        select: { name: true, email: true },
      })
      dbUserName = dbUserName || foundUser?.name?.trim() || null
      dbUserEmail = dbUserEmail || foundUser?.email?.trim() || null
    }

    const resolvedDeliveryName =
      params.deliveryName?.trim() ||
      dbUserName ||
      dbUserEmail ||
      authUserId ||
      null

    const now = new Date()
    const startOfDay = startOfLocalDay(now)
    const endOfCoveredDay = endOfLocalDay(now, advanceDays - 1)

    const overlappingPay = await db.dailyPays.findFirst({
      where: {
        installmentId,
        createdAt: {
          gte: startOfDay,
          lte: endOfCoveredDay,
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, createdAt: true },
    })

    if (overlappingPay) {
      const conflictDayKey = toLocalDayKey(new Date(overlappingPay.createdAt))
      const todayKey = toLocalDayKey(now)
      return {
        ok: false as const,
        error:
          conflictDayKey === todayKey
            ? 'تم تسجيل دفعة لهذا القسط اليوم بالفعل. يُسمح بدفعة واحدة فقط في اليوم.'
            : `يوجد دفعة مسجلة مسبقاً في اليوم ${conflictDayKey} ضمن نطاق الـ ${advanceDays} أيام.`,
      }
    }

    const perDayAmounts = splitAmountAcrossDays(amountPaid, advanceDays)
    const baseNote = params.note?.trim() || null

    const createdPayments = await Promise.all(
      perDayAmounts.map((dayAmount, offset) =>
        db.dailyPays.create({
          data: {
            installmentId,
            amountPaid: dayAmount,
            deliveryName: resolvedDeliveryName,
            createdAt: buildDayNoonDate(now, offset),
            note:
              advanceDays > 1
                ? [
                    baseNote,
                    `يوم ${offset + 1} من ${advanceDays} (دفع مقدم)`,
                  ]
                    .filter(Boolean)
                    .join(' — ')
                : baseNote,
          },
          select: {
            id: true,
            amountPaid: true,
            deliveryName: true,
            note: true,
            createdAt: true,
            installmentId: true,
          },
        })
      )
    )

    // Only apply payments due up to today's end so future advance days settle day-by-day
    const todayEnd = endOfLocalDay(now)
    const duePayments = await db.dailyPays.findMany({
      where: {
        installmentId,
        createdAt: { lte: todayEnd },
      },
      select: { amountPaid: true },
    })

    const nextCurrentAmount = duePayments.reduce(
      (sum, p) => sum + Number(p.amountPaid || 0),
      0
    )
    const totalContract =
      Number(installment.principalAmount || 0) + Number(installment.profitAmount || 0)
    const nextRemainingAmount = Math.max(0, totalContract - nextCurrentAmount)
    const nextStatus = nextRemainingAmount === 0 ? 'COMPLETED' : 'ACTIVE'

    const updatedInstallment = await db.installment.update({
      where: { id: installment.id },
      data: {
        currentAmount: nextCurrentAmount,
        remainingAmount: nextRemainingAmount,
        status: nextStatus,
      },
      select: {
        id: true,
        currentAmount: true,
        remainingAmount: true,
        status: true,
      },
    })

    return {
      ok: true as const,
      payment: createdPayments[0],
      payments: createdPayments,
      coveredDays: advanceDays,
      coveredThroughDate: toLocalDayKey(buildDayNoonDate(now, advanceDays - 1)),
      installment: updatedInstallment,
    }
  } catch (err: unknown) {
    console.error('Record_Daily_Pay error:', err)
    return {
      ok: false as const,
      error: 'حدث خطأ أثناء تسجيل الدفعة اليومية.',
    }
  }
}
const MONGO_OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/

async function resolveDeliveryNames<T extends { deliveryName?: string | null }>(
  records: T[]
): Promise<T[]> {
  if (!Array.isArray(records) || records.length === 0) {
    return records
  }

  const idsToLookup = Array.from(
    new Set(
      records
        .map((r) => r.deliveryName?.trim())
        .filter((val): val is string => Boolean(val && MONGO_OBJECT_ID_REGEX.test(val)))
    )
  )

  if (idsToLookup.length === 0) {
    return records
  }

  const users = await db.user.findMany({
    where: {
      id: { in: idsToLookup },
    },
    select: {
      id: true,
      name: true,
      email: true,
    },
  })

  const nameById = new Map<string, string>()
  for (const u of users) {
    const display = u.name?.trim() || u.email?.trim()
    if (display) {
      nameById.set(u.id, display)
    }
  }

  return records.map((record) => {
    const raw = record.deliveryName?.trim()
    if (raw && nameById.has(raw)) {
      return {
        ...record,
        deliveryName: nameById.get(raw)!,
      }
    }
    return record
  })
}

export async function Get_Daily_Pays(params: {
  environmentId: string
  clientId?: string
  installmentId?: string
}) {
  try {
    const authCheck = await getAuthorizedUserAndEnv(params.environmentId)
    if (!authCheck.ok) return authCheck

    const { environment } = authCheck
    const clientId = params.clientId?.trim()
    const installmentId = params.installmentId?.trim()

    if (installmentId) {
      const installment = await db.installment.findFirst({
        where: {
          id: installmentId,
          ...(clientId ? { clientId } : {}),
          environmentId: environment.id,
        },
        select: {
          id: true,
          stufName: true,
          principalAmount: true,
          profitAmount: true,
          currentAmount: true,
          dailyAmount: true,
          remainingAmount: true,
          status: true,
          client: {
            select: {
              id: true,
              clientName: true,
              phone: true,
            },
          },
          dailyPays: {
            orderBy: {
              createdAt: "desc",
            },
            select: {
              id: true,
              amountPaid: true,
              deliveryName: true,
              note: true,
              createdAt: true,
            },
          },
        },
      })

      if (!installment) {
        return {
          ok: false as const,
          error: "القسط المطلوب غير موجود في بيئة العمل هذه.",
        }
      }

      const resolvedBase = await resolveDeliveryNames(installment.dailyPays)
      const resolvedPayments = resolvedBase.map((pay) => ({
        ...pay,
        clientId: installment.client?.id ?? null,
        clientName: installment.client?.clientName?.trim() || null,
        clientPhone: installment.client?.phone ?? null,
        stufName: installment.stufName,
        installment: {
          id: installment.id,
          stufName: installment.stufName,
          remainingAmount: installment.remainingAmount,
          client: installment.client,
        },
      }))

      return {
        ok: true as const,
        payments: resolvedPayments,
        installment: {
          ...installment,
          dailyPays: resolvedPayments,
        },
      }
    }

    const payments = await db.dailyPays.findMany({
      where: {
        installment: {
          environmentId: environment.id,
          ...(clientId ? { clientId } : {}),
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        amountPaid: true,
        deliveryName: true,
        note: true,
        createdAt: true,
        installment: {
          select: {
            id: true,
            stufName: true,
            remainingAmount: true,
            client: {
              select: {
                id: true,
                clientName: true,
                phone: true,
              },
            },
          },
        },
      },
    })

    const resolvedBase = await resolveDeliveryNames(payments)
    const resolvedPayments = resolvedBase.map((pay) => ({
      ...pay,
      clientId: pay.installment?.client?.id ?? null,
      clientName: pay.installment?.client?.clientName?.trim() || null,
      clientPhone: pay.installment?.client?.phone ?? null,
      stufName: pay.installment?.stufName ?? null,
    }))

    return {
      ok: true as const,
      payments: resolvedPayments,
    }
  } catch (err: unknown) {
    console.error("Get_Daily_Pays error:", err)
    return {
      ok: false as const,
      error: "حدث خطأ في الخادم أثناء جلب سجل الدفعات اليومية.",
    }
  }
}









export async function GET_DELIVERY_TASKS(environmentId: string, day?: number, month?: number) {
  try {
    const session = await auth()
    if (!session?.user?.email) return "You need to sign in first"

    const { data: userData, error: userError } = await supabase
      .from('User')
      .select('id')
      .eq('email', session.user.email)
      .single()

    if (userError || !userData?.id) return "User Not Found"

    // 2. Fetch environment and collaborator info
    const { data: envData, error: envError } = await supabase
      .from('Environment')
      .select(`
        _id,
        ownerId,
        Collaborator (
          role,
          user:User (
            email
          )
        )
      `)
      .eq('_id', environmentId)
      .single()

    if (envError || !envData) return  envError.message;

    const isOwner = envData.ownerId === userData.id
    const isCollaborator = envData.Collaborator.find((c: any) => c.user.email === session.user!.email)

    if (!isOwner && (!isCollaborator || isCollaborator.role === 'DELIVERY')) {
      return "You are not allowed to view"
    }

    // 3. Filter by date
    const now = new Date()
    const targetDay = day ?? now.getDate()
    const targetMonth = month ?? now.getMonth()
    const targetDate = new Date(now.getFullYear(), targetMonth, targetDay)
    const from = startOfDay(targetDate).toISOString()
    const to = endOfDay(targetDate).toISOString()

    // 4. Get delivery tasks
    const { data: tasks, error: taskError } = await supabase
      .from('Dilvered')
      .select(`
        *,
        user:User(*)
      `)
      .gte('createdAt', from)
      .lte('createdAt', to)
      .eq('environmentId', environmentId)
      .order('createdAt', { ascending: true })

    if (taskError) return "Error fetching tasks: " + taskError.message
    if (!tasks || tasks.length === 0) return "No delivery task found"

    return tasks

  } catch (err: unknown) {
    if (err instanceof Error) return "Error----" + err.message
    return "Unknown Error occurred"
  }
}




export interface AllowedEnvironmentCreator {
  id: string
  name?: string | null
  username?: string | null
  email?: string | null
  role?: 'DELIVERY' | 'VIEWER' | 'ADMIN' | null
  isOwner?: boolean
}

export async function Get_Environment_Creator_Users(
  environmentIdRaw: string
): Promise<{
  ok: boolean
  users?: AllowedEnvironmentCreator[]
  error?: string
}> {
  const authResult = await getAuthorizedUserAndEnv(environmentIdRaw)
  if (!authResult.ok) {
    return { ok: false, error: authResult.error }
  }

  const envId = authResult.environment.id

  const envWithMembers = await db.environment.findUnique({
    where: { id: envId },
    select: {
      ownerId: true,
      collaborators: {
        select: {
          role: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              // include `username: true` here only if your User model has a `username` field
            },
          },
        },
      },
    },
  })

  if (!envWithMembers) {
    return { ok: false, error: 'بيئة العمل غير موجودة.' }
  }

  const ownerUser = envWithMembers.ownerId
    ? await db.user.findUnique({
        where: { id: envWithMembers.ownerId },
        select: {
          id: true,
          name: true,
          email: true,
          // include `username: true` here only if your User model has a `username` field
        },
      })
    : null

  const byId = new Map<string, AllowedEnvironmentCreator>()

  if (ownerUser) {
    byId.set(ownerUser.id, {
      id: ownerUser.id,
      name: ownerUser.name,
      email: ownerUser.email,
      isOwner: true,
    })
  }

  for (const collab of envWithMembers.collaborators ?? []) {
    const role = String(collab.role ?? '').trim().toUpperCase()
    if (role !== 'ADMIN' && role !== 'VIEWER') continue // excludes DELIVERY
    if (!collab.user?.id) continue

    const existing = byId.get(collab.user.id)
    byId.set(collab.user.id, {
      id: collab.user.id,
      name: collab.user.name,
      email: collab.user.email,
      role: role as 'ADMIN' | 'VIEWER',
      isOwner: existing?.isOwner || collab.user.id === envWithMembers.ownerId,
    })
  }

  return {
    ok: true,
    users: Array.from(byId.values()),
  }
}