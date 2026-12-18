import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Auth() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState('login')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  async function handleGoogle() {
    setGoogleLoading(true)
    setMessage('')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) {
      setMessage(error.message)
      setGoogleLoading(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setMessage('')
    try {
      if (mode === 'register') {
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: email.split('@')[0] } } })
        if (error) throw error
        setMessage('Registro completado. Comprueba tu correo si se requiere confirmación.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0b0b0d] flex items-center justify-center p-5">
      <form onSubmit={handleSubmit} className="auth-card w-full max-w-md rounded-2xl border border-amber-900 bg-[#17171a] p-8">
        <p className="text-amber-400 text-xs tracking-[3px]">OSCARTRACKER · THE ROAD TO THE OSCARS</p>
        <h1 className="text-3xl font-serif mt-4">{mode === 'login' ? 'Bienvenido' : 'Crear cuenta'}</h1>
        <p className="text-gray-400 mt-2 mb-7">Tu espacio personal para seguir los Oscar y compartirlo con tus amigos.</p>
        <button type="button" onClick={handleGoogle} disabled={googleLoading || loading} className="google-login-button">
          <GoogleMark /> {googleLoading ? 'Conectando con Google…' : 'Continuar con Google'}
        </button>
        <div className="auth-divider"><span>o con tu correo</span></div>
        <label className="block text-sm mb-2">Correo electrónico</label>
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="auth-input w-full rounded-lg bg-black border border-gray-700 p-3 mb-5" />
        <label className="block text-sm mb-2">Contraseña</label>
        <input type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} className="auth-input w-full rounded-lg bg-black border border-gray-700 p-3" />
        {message && <p className="text-sm text-amber-300 mt-4" role="status">{message}</p>}
        <button disabled={loading || googleLoading} className="w-full mt-6 rounded-lg bg-amber-400 text-black font-bold p-3 disabled:opacity-50">
          {loading ? 'Procesando…' : mode === 'login' ? 'Iniciar sesión' : 'Registrarme'}
        </button>
        <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setMessage('') }} className="w-full mt-5 text-sm text-gray-400">
          {mode === 'login' ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión'}
        </button>
      </form>
    </div>
  )
}

function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" width="19" height="19"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 37.96 46.98 31.87 46.98 24.55Z"/><path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.18 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>
}
