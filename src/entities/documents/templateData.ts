import { brandContactsStore } from '@/entities/microloans/brandContacts'
import { loanApplicationsStore, type LoanApplication } from '@/entities/microloans/applications'
import { loanClientsStore } from '@/entities/microloans/loanClients'
import { cardText, scheduleOf, type Loan } from '@/entities/microloans/loans'
import type { Brand } from '@/shared/config/workspaces'
import type { Lang } from '@/shared/i18n/dictionaries'
import { formatDate, formatDateTime, groupDigits } from '@/shared/lib/format'
import type { FieldKey } from './templates'

/** One row of the payment schedule block. */
export type ScheduleRow = {
  n: number
  due: Date
  principal: number
  interest: number
  amount: number
  before: number
  after: number
}

/** What a document is filled with: the fields as text, the schedule, the borrower's photo. */
export type DocData = {
  values: Partial<Record<FieldKey, string>>
  schedule: ScheduleRow[]
  /** Where the QR code points: the brand's public offer. */
  offerUrl: string
  /** From MyID; none in the samples. */
  photoUrl?: string
}

const sum = (value: number) => groupDigits(Math.round(value))

const phoneText = (digits: string) =>
  `+998 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 7)} ${digits.slice(7)}`

// MyID returns where and when the passport was issued; the samples make up a believable one.
const ISSUERS = [
  'Fargʻona shahar IIB',
  'Margʻilon shahar IIB',
  'Qoʻqon shahar IIB',
  'Toshkent sh. Chilonzor tumani IIB',
  'Andijon shahar IIB',
]

type Terms = {
  brand: Brand
  amount: number
  rate: number
  term: number
  issuedAt: Date
  payDay: number
  prepayments: Loan['prepayments']
}

/** Fills the fields from a loan's terms and whatever is known about the borrower and the ariza. */
function build(
  terms: Terms,
  lang: Lang,
  extra: Partial<Record<FieldKey, string>>,
  passport: string,
): DocData {
  const items = scheduleOf(terms)
  let left = terms.amount
  const schedule = items.map((item) => {
    const before = left
    left = Math.max(0, left - item.principal)
    return { ...item, before, after: left }
  })
  const interest = items.reduce((total, item) => total + item.interest, 0)
  const r = terms.rate / 100 / 12
  const contacts = brandContactsStore.get(terms.brand)
  const seed = Number(passport.replace(/\D/g, '').slice(-4)) || 0
  const issued = new Date(2019 + (seed % 5), seed % 12, 1 + (seed % 27))
  return {
    values: {
      loanAmount: sum(terms.amount),
      term: String(terms.term),
      rate: String(terms.rate),
      payDay: String(terms.payDay),
      endDate: items.length ? formatDate(items[items.length - 1].due) : '',
      interestTotal: sum(interest),
      totalCost: sum(terms.amount + interest),
      monthlyAnnuity: items.length ? sum(items[0].amount) : '',
      monthlyDifferential: sum(terms.amount / terms.term + terms.amount * r),
      repaymentMethod: lang === 'ru' ? 'Аннуитет' : 'Annuitet',
      passportSeries: passport.slice(0, 2),
      passportNumber: passport.slice(2),
      passportIssuedAt: formatDate(issued),
      passportIssuedBy: ISSUERS[seed % ISSUERS.length],
      orgAddress: contacts?.address[lang] ?? '',
      orgPhone: contacts ? phoneText(contacts.phones[0]) : '',
      orgWebsite: contacts?.website ?? '',
      orgEmail: contacts?.email ?? '',
      ...extra,
    },
    schedule,
    offerUrl: `https://${contacts?.website ?? 'birzumnasiya.uz'}/oferta`,
  }
}

const clientOf = (brand: Brand, passport: string) => loanClientsStore.get(`${brand}-${passport}`)

/** A paid-out loan's documents, with its ariza when it came through the app. */
export function docDataOfLoan(loan: Loan, lang: Lang): DocData {
  const app = loanApplicationsStore.get(loan.applicationId)
  const client = clientOf(loan.brand, loan.borrower.passport)
  const signed = app?.history.find((entry) => entry.status === 'signed')?.at ?? loan.issuedAt
  return build(
    loan,
    lang,
    {
      applicationNumber: app ? String(app.number) : '',
      applicationDate: app ? formatDate(app.createdAt) : '',
      contractNumber: loan.number,
      contractDate: formatDate(loan.issuedAt),
      smsConfirmedAt: formatDateTime(signed),
      paymentId: loan.number.replace(/\D/g, '').slice(-8),
      borrowerName: loan.borrower.name,
      birthDate: app?.borrower.birthDate ?? client?.birthDate ?? '',
      borrowerPhone: phoneText(loan.borrower.phone),
      borrowerAddress: client?.address ?? '',
      card: cardText(loan.card),
    },
    loan.borrower.passport,
  )
}

/**
 * An ariza's documents before the loan exists (the info sheet the borrower sees when applying):
 * the asked or offered sum, and payments counted from the day it came in.
 */
export function docDataOfApplication(app: LoanApplication, lang: Lang, loan?: Loan): DocData {
  if (loan) return docDataOfLoan(loan, lang)
  const client = clientOf(app.brand, app.borrower.passport)
  return build(
    {
      brand: app.brand,
      amount: app.offered ?? app.amount,
      rate: app.rate,
      term: app.term,
      issuedAt: app.createdAt,
      payDay: Math.min(20, app.createdAt.getDate()),
      prepayments: [],
    },
    lang,
    {
      applicationNumber: String(app.number),
      applicationDate: formatDate(app.createdAt),
      borrowerName: app.borrower.name,
      birthDate: app.borrower.birthDate,
      borrowerPhone: phoneText(app.borrower.phone),
      borrowerAddress: client?.address ?? '',
      card: cardText(app.card),
    },
    app.borrower.passport,
  )
}
