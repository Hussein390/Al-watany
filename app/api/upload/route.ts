import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import crypto from "crypto"

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"])
const MAX_SIZE_BYTES = 2 * 1024 * 1024 // 2 MB
const BUCKET_NAME = "client-images"

function getSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = 
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY 
    
  if (!url || !key) {
    throw new Error("Missing Supabase URL or key environment variables.")
  }

  return createClient(url, key, {
    auth: { persistSession: false },
  })
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get("file")

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 })
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, WEBP, or GIF images are allowed." },
        { status: 400 }
      )
    }

    if (file.size <= 0 || file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Image size must be 2 MB or less." },
        { status: 400 }
      )
    }

    const extMap: Record<string, string> = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
      "image/gif": ".gif",
    }
    const ext = extMap[file.type] || ".jpg"
    const filePath = `clients/${Date.now()}-${crypto.randomUUID()}${ext}`

    const supabase = getSupabaseServerClient()
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filePath, buffer, {
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      console.error("Supabase storage upload error:", uploadError)
      return NextResponse.json({ error: uploadError.message }, { status: 500 })
    }

    const { data: publicUrlData } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(filePath)

    return NextResponse.json(
      { url: publicUrlData.publicUrl, path: filePath },
      { status: 201 }
    )
  } catch (err) {
    console.error("Upload route error:", err)
    return NextResponse.json(
      { error: "Failed to upload image to Supabase." },
      { status: 500 }
    )
  }
}