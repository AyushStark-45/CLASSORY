import { createClient } from '@supabase/supabase-js'

export const db = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
)

export const check = ({ data, error }) => {
  if (error) alert(error.message)
  return data
}

export const values = e => {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.target))
}