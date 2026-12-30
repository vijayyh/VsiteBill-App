import type { Role } from './session'

export type ProjectAccent = 'accent' | 'forest' | 'clay'

export interface Project {
  id: string
  code: string
  name: string
  accent: ProjectAccent
}

/** A project as returned by the GET /api/projects list, with per-status bill counts. */
export interface ProjectSummary extends Project {
  pendingCount: number
  flaggedCount: number
  matchedCount: number
}

export type DeliveryStatus = 'PENDING' | 'REVIEW' | 'MATCHED'

/** A bill approved for payment: its row in the payment sheet. */
export interface PaymentApproval {
  payId: string
  category: string
  billAmount: number
  amountOnHold: number
  advance: number
  tds: number
  /** The TDS % picked, if the TDS was worked out from one. */
  tdsRate?: number | null
  payable: number
  sheetRow: number | null
  approvedBy: string | null
  approvedAt: string
  /** The Status the payment manager set in the sheet (read back; Paid means paid). */
  sheetStatus?: string | null
  /** When the app first saw it Paid in the sheet, and the receipt / UTR there. */
  paidAt?: string | null
  paymentReference?: string | null
}

/** How urgently the office wants a bill paid (null: Unassigned). */
export type PaymentPriority = 'critical' | 'high' | 'medium' | 'low'

/** How soon an unpaid bill is due, from its due date. */
export type PaymentUrgency = 'overdue' | 'today' | 'urgent' | 'upcoming' | 'normal'

/** A bill approved for payment, as the Payments tabs list it (GET /api/payments). */
export interface PaymentEntry {
  deliveryId: number
  projectId: string
  project: { code: string; name: string; accent: ProjectAccent }
  vendor: string
  invoiceNumber: string | null
  billDate: string | null
  dueDate: string | null
  /** The due date is the bill date + the usual credit period, not set by the office. */
  dueDateDefault: boolean
  amount: number
  payable: number
  paymentPriority: PaymentPriority | null
  payId: string
  sheetStatus: string | null
  paid: boolean
  rejected: boolean
  /** Days until due (negative: overdue); null when paid or without a due date. */
  daysLeft: number | null
  urgency: PaymentUrgency | null
  paidAt: string | null
  paymentReference: string | null
}

/** GET /api/payment-sheet: whether bills can be approved for payment, and where the sheet is. */
export interface PaymentSheetStatus {
  googleConnected: boolean
  googleEmail: string | null
  /** The connected Google account has allowed Sheets access (accounts connected earlier need reconnecting). */
  sheetsAllowed: boolean
  sheet: { title: string; tabTitle: string; url: string; connectedBy: string | null; connectedAt: string } | null
  categories: string[]
}

/** What a bill is for: goods delivered, or a service (labour, hire, repairs). */
export type BillType = 'goods' | 'service'

/** One line of a bill: goods, or on a service bill a piece of work (quantity is its days or hours). */
export interface DeliveryItem {
  description: string
  /** Service bills only: how many workers. Missing from an older server. */
  workers?: number | null
  quantity: number | null
  unit: string | null
  rate: number | null
  amount: number | null
}

export type ReadingState = 'waiting' | 'done' | 'failed'

export interface Delivery {
  id: number
  projectId: string
  vendor: string
  /** The item names joined: what lists show. */
  item: string
  items: DeliveryItem[]
  /** Set once the office has approved it for payment (a row in the payment sheet). */
  payment: PaymentApproval | null
  status: DeliveryStatus
  /** Said by the supervisor when sending; the office can correct it. Missing from an older server (goods). */
  billType?: BillType
  poNumber: string | null
  invoiceNumber: string | null
  /** YYYY-MM-DD, as printed on the bill. */
  billDate: string | null
  taxableAmount: number | null
  cgst: number | null
  sgst: number | null
  igst: number | null
  totalAmount: number | null
  ordered: number | null
  /** The items' quantities added up: what the office compares with the PO. */
  delivered: number | null
  quantityLowConfidence: boolean
  note: string | null
  photoUrl: string | null
  /** Every page of the bill, in order (the first is photoUrl). Missing from an older server. */
  photoUrls?: string[]
  /** Sent although the phone's photo check found it hard to read. Missing from an older server. */
  photoUnclear?: boolean
  /** A bill that arrived unread: being read at the server, read, or it couldn't be. */
  readingState?: ReadingState | null
  /** Values still as the photo reading left them, that it wasn't sure of ("vendor", "items.2").
   *  Only when one bill is asked for. */
  unsureFields?: string[]
  uploadedBy: string | null
  uploadedAt: string
  driveFileId: string | null
  driveWebViewLink: string | null
  driveSyncedAt: string | null
  /** Set by the office (null: Unassigned). Missing from an older server. */
  paymentPriority?: PaymentPriority | null
  /** YYYY-MM-DD: set by the office, or the bill date + the credit period (dueDateDefault). */
  dueDate?: string | null
  dueDateDefault?: boolean
}

/** One value a save changed. Item fields are "items.2.quantity"; a whole row added or removed is "items.2". */
export interface BillChange {
  field: string
  from: string | number | null
  to: string | number | null
}

/** One save of a bill (GET /api/deliveries/<id>/changes; office and admin only). */
export interface BillHistoryEntry {
  id: number
  /**
   * "sent": the supervisor sending it, with what they changed from the photo reading. "read": the
   * photo read after the bill arrived, with where what they typed differs. "edited": an office save. "payment": approved for payment (the change's "to" is the Pay ID).
   */
  action: 'sent' | 'read' | 'edited' | 'payment'
  fromReading: boolean
  changes: BillChange[]
  by: { name: string; role: Role }
  at: string
}

export interface AdminUser {
  id: number
  name: string
  initials: string
  role: Role
  phone: string
  createdAt: string
  projectsUploadedTo: number
  deliveryCount: number
  /** Supervisors only: the projects an admin assigned them (they see and send bills to these). */
  projectIds?: string[]
  /** A demo login or the starter admin made at setup (not a real person), and what it is. */
  isDemo?: boolean
  demoNote?: string
  /** When an admin removed this user (they can't log in); null while active. */
  removedAt?: string | null
}

export interface AdminOverview {
  userCounts: { supervisor: number; accountant: number; admin: number }
  projectCount: number
  deliveryCount: number
  pendingPasswordResets: number
}

export interface PasswordResetRequest {
  id: number
  status: 'PENDING' | 'RESOLVED'
  note: string | null
  createdAt: string
  resolvedAt: string | null
  user: { id: number; name: string; phone: string; role: Role }
  resolvedBy: string | null
}

export interface DriveStatus {
  configured: boolean
  connected: boolean
  account: {
    email: string
    connectedBy: string | null
    connectedAt: string
    sharedDriveId: string | null
    sharedDriveName: string | null
    rootFolderUrl: string | null
  } | null
}

export type NotificationKind = 'bill_new' | 'bill_flagged' | 'bill_matched' | 'password_reset'

export interface AppNotification {
  id: number
  kind: NotificationKind
  title: string
  body: string | null
  link: string | null
  createdAt: string
  read: boolean
}

/** GET /api/office/drive — read-only Drive links for accountants and admins. */
export interface OfficeDrive {
  connected: boolean
  email?: string
  sharedDriveName?: string | null
  rootFolderUrl?: string | null
  projectFolderUrls?: Record<string, string>
}

export interface SharedDrive {
  id: string
  name: string
}

export interface AdminDelivery extends Delivery {
  project: { code: string; name: string; accent: ProjectAccent }
}
