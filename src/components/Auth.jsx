import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Auth() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState('login')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      if (mode === 'register') {
        const { error } = await supabase.auth.signUp({
          email,
          password,
        })

        if (error) throw error

        setMessage(
          'Registro completado. Comprueba tu correo si se requiere confirmación.'
        )
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })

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
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-amber-900 bg-[#17171a] p-8"
      >
        <p className="text-amber-400 text-xs tracking-[3px]">
          OSCARTRACKER · 2027
        </p>

        <h1 className="text-3xl font-serif mt-4">
          {mode === 'login' ? 'Bienvenido' : 'Crear cuenta'}
        </h1>

        <p className="text-gray-400 mt-2 mb-7">
          Tu espacio personal para seguir los Oscar.
        </p>

        <label className="block text-sm mb-2">Correo electrónico</label>
        <input
          type="email"
          required
          value={email}
          onChange={e => setEmail(e.target.value)}
          className="w-full rounded-lg bg-black border border-gray-700 p-3 mb-5"
        />

        <label className="block text-sm mb-2">Contraseña</label>
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={e => setPassword(e.target.value)}
          className="w-full rounded-lg bg-black border border-gray-700 p-3"
        />

        {message && (
          <p className="text-sm text-amber-300 mt-4">
            {message}
          </p>
        )}

        <button
          disabled={loading}
          className="w-full mt-6 rounded-lg bg-amber-400 text-black font-bold p-3 disabled:opacity-50"
        >
          {loading
            ? 'Procesando...'
            : mode === 'login'
              ? 'Iniciar sesión'
              : 'Registrarme'}
        </button>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login')
            setMessage('')
          }}
          className="w-full mt-5 text-sm text-gray-400"
        >
          {mode === 'login'
            ? '¿No tienes cuenta? Regístrate'
            : '¿Ya tienes cuenta? Inicia sesión'}
        </button>
      </form>
    </div>
  )
}
