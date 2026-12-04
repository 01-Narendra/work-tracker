import { useState } from 'react';
import { api } from './api.js';
import Brand from './Logo.jsx';
import SciDentBackground from './SciDentBackground.jsx';

export default function Login({ onLogin }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const cleanUsername = f.username.trim();
    if (!cleanUsername || !f.password) {
      setErr('Please enter both username and password');
      return;
    }

    setBusy(true);
    setErr('');
    try {
      const { token, user } = await api('/login', {
        method: 'POST',
        body: { username: cleanUsername, password: f.password },
      });
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      onLogin(user);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  const input =
    'mt-1 w-full rounded border border-line bg-white px-3 py-2 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30';

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 overflow-hidden">
      <SciDentBackground variant="auth" />
      <form onSubmit={submit} className="relative z-10 w-full max-w-sm space-y-4 rounded-2xl border border-line/80 bg-white/95 backdrop-blur-md p-7 shadow-xl shadow-slate-900/5">
        <div className="border-b border-line pb-4 mb-2">
          <Brand />
        </div>
        <h1 className="text-xl font-semibold text-ink">Sign in</h1>
        <label className="block text-sm font-medium text-slate-700">
          Username
          <input
            className={input}
            autoFocus
            autoComplete="username"
            required
            value={f.username}
            onChange={(e) => setF({ ...f, username: e.target.value })}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Password
          <div className="relative mt-1">
            <input
              className="w-full rounded border border-line bg-white px-3 py-2 pr-10 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88"
                  />
                </svg>
              ) : (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              )}
            </button>
          </div>
        </label>
        {err && (
          <p role="alert" className="text-sm text-red-700 bg-red-50 p-2 rounded border border-red-200">
            {err}
          </p>
        )}
        <button
          disabled={busy}
          type="submit"
          className="w-full rounded bg-brand py-2 font-medium text-white hover:bg-brand-dark disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2 transition-colors"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
