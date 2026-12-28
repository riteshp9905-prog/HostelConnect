import { supabase } from './supabaseClient.js'

// =====================================
// LOGIN USER
// =====================================

export async function loginUser(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  })

  if (error) {
    throw error
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', data.user.id)
    .single()

  if (profileError) {
    await supabase.auth.signOut()
    throw profileError
  }

  return {
    user: data.user,
    profile
  }
}


// =====================================
// LOGOUT USER
// =====================================

export async function logoutUser() {
  const { error } = await supabase.auth.signOut()

  if (error) {
    throw error
  }
}