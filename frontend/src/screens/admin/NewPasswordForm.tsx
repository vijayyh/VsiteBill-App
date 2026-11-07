import { useState } from 'react'

/**
 * The admin sets someone's new password: types one, or leaves the box empty and the server makes
 * one up. Used for a password request (Overview) and for Reset password (Users).
 */
export function NewPasswordForm({
  name,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  name: string
  busy: boolean
  error: string | null
  onCancel: () => void
  onSubmit: (password: string) => void
}) {
  const [password, setPassword] = useState('')
  const typed = password.trim()
  const tooShort = typed.length > 0 && typed.length < 8

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!tooShort) onSubmit(typed)
      }}
      className="mt-2.5 flex flex-col gap-2"
    >
      <label className="text-[12.5px] font-semibold text-label ml-1" htmlFor={`new-pass-${name}`}>
        New password for {name}
      </label>
      <input
        id={`new-pass-${name}`}
        type="text"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder="Type one, or leave empty to make one up"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-full glass-strong px-4 py-2.5 text-[14.5px] text-ink placeholder:text-ink-faint outline-solid outline-0 outline-transparent focus:outline-2 focus:outline-accent/50"
      />
      <div className={`text-[12px] ml-1 ${tooShort ? 'text-warning-text font-semibold' : 'text-ink-faint'}`}>
        At least 8 characters. Their old password stops working on every phone.
      </div>
      {error && <div className="text-[13px] font-semibold text-warning-text ml-1">{error}</div>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-grow py-2 rounded-full glass text-ink text-[13.5px] font-semibold">
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy || tooShort}
          className="flex-grow py-2 rounded-full bg-accent text-white text-[13.5px] font-semibold disabled:opacity-60"
        >
          {busy ? 'Setting…' : typed ? 'Set this password' : 'Make one up'}
        </button>
      </div>
    </form>
  )
}
