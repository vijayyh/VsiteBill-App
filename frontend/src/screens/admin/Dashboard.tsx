import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminShell } from '../../components/AdminShell'
import { PaymentSheetAdmin } from '../../components/PaymentSheetAdmin'
import { IconAlertTriangle, IconCheck } from '../../components/icons'
import { btnPrimary } from '../../components/ui'
import { api, ApiError, useApiGet } from '../../lib/api'
import { NewPasswordForm } from './NewPasswordForm'
import type { AdminOverview, DriveStatus, PasswordResetRequest, SharedDrive } from '../../lib/types'

export function AdminDashboard() {
  const { data: overview, refetch: refetchOverview } = useApiGet<AdminOverview>('/api/admin/overview')
  const {
    data: resetsData,
    refetch: refetchResets,
  } = useApiGet<{ requests: PasswordResetRequest[] }>('/api/admin/password-resets')
  const { data: driveStatus, refetch: refetchDrive } = useApiGet<DriveStatus>('/api/admin/drive/status')
  const { data: sharedDrivesData } = useApiGet<{ sharedDrives: SharedDrive[] }>(
    driveStatus?.connected ? '/api/admin/drive/shared-drives' : null,
  )
  const [resolving, setResolving] = useState<number | null>(null)
  // The request whose new-password box is open, and the error from setting it.
  const [answering, setAnswering] = useState<number | null>(null)
  const [resolveError, setResolveError] = useState<string | null>(null)
  // Requests resolved on this screen, kept (with their new password) after they leave the
  // pending list, so the admin can still read the password out until they tap Done.
  const [resolved, setResolved] = useState<{ request: PasswordResetRequest; password: string }[]>([])
  const [connecting, setConnecting] = useState(false)
  const [settingDrive, setSettingDrive] = useState(false)
  const [driveError, setDriveError] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    const drive = searchParams.get('drive')
    if (!drive) return
    if (drive === 'error') setDriveError('Could not connect that Google account. Try again.')
    refetchDrive()
    setSearchParams({}, { replace: true })
  }, [searchParams])

  const stillPending = resetsData?.requests ?? []
  const pending = [
    ...stillPending,
    ...resolved.map((r) => r.request).filter((req) => !stillPending.some((p) => p.id === req.id)),
  ]
  const passwordFor = (id: number) => resolved.find((r) => r.request.id === id)?.password

  async function connectDrive() {
    setConnecting(true)
    setDriveError(null)
    try {
      const res = await api.get<{ authUrl: string }>('/api/admin/drive/connect')
      window.location.href = res.authUrl
    } catch {
      setDriveError('Could not start the Google connection. Try again.')
      setConnecting(false)
    }
  }

  async function disconnectDrive() {
    await api.post('/api/admin/drive/disconnect')
    refetchDrive()
  }

  async function chooseSharedDrive(id: string) {
    setSettingDrive(true)
    setDriveError(null)
    try {
      const selected = sharedDrivesData?.sharedDrives.find((d) => d.id === id)
      await api.post('/api/admin/drive/shared-drive', { id: id || null, name: selected?.name ?? null })
      refetchDrive()
    } catch {
      setDriveError('Could not switch the Drive location. Try again.')
    } finally {
      setSettingDrive(false)
    }
  }

  async function resolve(requestId: number, password: string) {
    setResolving(requestId)
    setResolveError(null)
    try {
      const res = await api.post<{ temporaryPassword: string; request: PasswordResetRequest }>(
        `/api/admin/password-resets/${requestId}/resolve`,
        { password },
      )
      setResolved((prev) => [...prev, { request: res.request, password: res.temporaryPassword }])
      setAnswering(null)
      refetchOverview()
      refetchResets()
    } catch (err) {
      setResolveError(err instanceof ApiError ? err.message : 'Could not set the password. Try again.')
    } finally {
      setResolving(null)
    }
  }

  return (
    <AdminShell title="Overview">
      {/* Desktop view: the Drive and payment-sheet cards side by side (one after the other on a phone). */}
      <div className="contents desk:grid desk:grid-cols-2 desk:gap-4 desk:items-start">
      <div className="contents desk:block">
      <div className="text-[18px] font-semibold text-ink-muted leading-[1.25] mb-2.5">Google Drive</div>
      <div className="glass rounded-card p-4 mb-5">
        {driveError && <div className="text-[13px] font-semibold text-warning-text mb-2">{driveError}</div>}

        {!driveStatus?.configured && (
          <div className="text-[14px] text-ink-muted">
            Not set up yet — Google API credentials need to be added on the server first.
          </div>
        )}

        {driveStatus?.configured && driveStatus.connected && driveStatus.account && (
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-full bg-success-bg flex items-center justify-center flex-shrink-0">
              <IconCheck size={16} stroke="var(--color-success-text)" strokeWidth={2.5} />
            </div>
            <div className="flex-grow">
              <div className="text-[14.5px] font-semibold">Connected as {driveStatus.account.email}</div>
              <div className="text-[13px] text-ink-muted mt-0.5">
                Connected by {driveStatus.account.connectedBy}
              </div>

              <label className="text-[12px] font-semibold text-label mt-2.5 mb-1 block">
                Save bill photos to
              </label>
              <select
                className="w-full rounded-[14px] glass-strong px-3 py-2.5 text-[13.5px] outline-none"
                value={driveStatus.account.sharedDriveId ?? ''}
                disabled={settingDrive}
                onChange={(e) => chooseSharedDrive(e.target.value)}
              >
                <option value="">My Drive (personal — {driveStatus.account.email})</option>
                {sharedDrivesData?.sharedDrives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (Shared Drive)
                  </option>
                ))}
              </select>

              {driveStatus.account.rootFolderUrl ? (
                <>
                  <a
                    href={driveStatus.account.rootFolderUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2.5 inline-block text-[13.5px] font-semibold text-accent-ink"
                  >
                    Open Drive folder ↗
                  </a>
                  <div className="text-[12px] text-ink-faint mt-1.5 leading-snug">
                    Accountants see this archive view-only in their app. To let them open it, add their
                    Google accounts as <b>Viewer</b> in Google Drive.
                  </div>
                </>
              ) : (
                <div className="mt-2.5 text-[13px] text-ink-muted">
                  The Drive folder will appear here once it's created.
                </div>
              )}

              <div>
                <button
                  onClick={disconnectDrive}
                  className="mt-2.5 text-[13px] font-semibold text-warning-text"
                >
                  Disconnect
                </button>
              </div>
            </div>
          </div>
        )}

        {driveStatus?.configured && !driveStatus.connected && (
          <div>
            <div className="text-[14px] text-ink-muted mb-2.5">
              Connect a Google account so accountants can save bill photos straight to Drive, organized by
              project.
            </div>
            <button
              onClick={connectDrive}
              disabled={connecting}
              className={`${btnPrimary} text-[13.5px] px-4 py-2`}
            >
              {connecting ? 'Connecting…' : 'Connect Google Drive'}
            </button>
          </div>
        )}
      </div>

      </div>
      <div className="contents desk:block">
      <PaymentSheetAdmin onReconnect={connectDrive} reconnecting={connecting} />
      </div>
      </div>

      <div className="grid grid-cols-2 desk:grid-cols-4 desk:order-first gap-2.5 mb-5">
        <Link to="/admin/users" className="clay rounded-card p-3.5 text-left transition-transform duration-150 active:scale-[0.98]">
          <div className="text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums">
            {overview ? overview.userCounts.supervisor + overview.userCounts.accountant : '–'}
          </div>
          <div className="text-[12.5px] font-medium text-ink-muted mt-2 leading-tight">
            {overview ? `Users (${overview.userCounts.supervisor} supervisor, ${overview.userCounts.accountant} accountant)` : 'Users'}
          </div>
        </Link>
        <Link to="/admin/projects" className="clay rounded-card p-3.5 text-left transition-transform duration-150 active:scale-[0.98]">
          <div className="text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums">{overview?.projectCount ?? '–'}</div>
          <div className="text-[12.5px] font-medium text-ink-muted mt-2 leading-tight">Projects</div>
        </Link>
        <Link to="/admin/deliveries" className="clay rounded-card p-3.5 text-left transition-transform duration-150 active:scale-[0.98]">
          <div className="text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums">{overview?.deliveryCount ?? '–'}</div>
          <div className="text-[12.5px] font-medium text-ink-muted mt-2 leading-tight">Bills logged</div>
        </Link>
        <button
          onClick={() => document.getElementById('notifications')?.scrollIntoView({ behavior: 'smooth' })}
          className="bg-warning-bg/85 ring-1 ring-warning-border rounded-card p-3.5 text-left shadow-soft transition-transform duration-150 active:scale-[0.98]"
        >
          <div className="text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums text-warning-text">{overview?.pendingPasswordResets ?? '–'}</div>
          <div className="text-[12.5px] font-medium text-warning-text mt-2 leading-tight">Password resets pending</div>
        </button>
      </div>

      <div id="notifications" className="text-[18px] font-semibold text-ink-muted leading-[1.25] mb-2.5">
        Notifications
      </div>

      {resetsData && pending.length === 0 && (
        <div className="text-[15px] text-ink-muted">No pending requests — you're all caught up.</div>
      )}

      <div className="stagger flex flex-col gap-2.5 desk:grid desk:grid-cols-2 desk:items-start">
        {pending.map((req) => (
          <div key={req.id} className="glass rounded-card p-4 ring-1 ring-warning-border/70">
            <div className="flex items-start gap-2.5">
              <IconAlertTriangle size={16} stroke="var(--color-warning-text)" strokeWidth={2.5} />
              <div className="flex-grow">
                <div className="text-[14.5px] font-semibold">
                  {req.user.name} asked for a new password
                </div>
                <div className="text-[13px] text-ink-muted mt-0.5">
                  {req.user.phone} &middot; {req.user.role}
                </div>
                {req.note && <div className="text-[13px] text-ink-muted mt-1 italic">"{req.note}"</div>}

                {passwordFor(req.id) ? (
                  <div className="mt-2.5 bg-success-bg border border-success-border rounded-lg px-3 py-2">
                    <div className="text-[12px] text-success-text font-semibold">
                      New password — send this to {req.user.name} on WhatsApp:
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <div className="text-[16px] font-semibold text-success-text tracking-wide select-all">
                        {passwordFor(req.id)}
                      </div>
                      <button
                        onClick={() => setResolved((prev) => prev.filter((r) => r.request.id !== req.id))}
                        className="text-[13px] font-semibold text-success-text bg-card/70 rounded-full px-3 py-1"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : answering === req.id ? (
                  <NewPasswordForm
                    name={req.user.name}
                    busy={resolving === req.id}
                    error={resolveError}
                    onCancel={() => setAnswering(null)}
                    onSubmit={(password) => void resolve(req.id, password)}
                  />
                ) : (
                  <button
                    onClick={() => {
                      setAnswering(req.id)
                      setResolveError(null)
                    }}
                    className="mt-2.5 text-[13.5px] font-semibold text-white bg-accent rounded-full px-4 py-2 shadow-soft"
                  >
                    Set new password
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  )
}
