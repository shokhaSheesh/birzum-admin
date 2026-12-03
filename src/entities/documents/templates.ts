import type { Brand } from '@/shared/config/workspaces'
import type { Lang } from '@/shared/i18n/dictionaries'
import { createStore } from '@/shared/lib/createStore'

/**
 * Documents a brand's app fills in for every borrower: the «Axborot varaqasi» (shown before the
 * ariza is sent) and the «Individual shartnoma» (signed by SMS code before the payout). Admins build
 * them from blocks; text can hold fields like `{{loanAmount}}` that are filled from the ariza,
 * the loan and the borrower. Each edit is a draft until it is published as a new version from a
 * date; a borrower's documents always stay in the version in force when they got them.
 */
export const TEMPLATE_KINDS = ['infoSheet', 'contract'] as const
export type TemplateKind = (typeof TEMPLATE_KINDS)[number]

export type Align = 'left' | 'center' | 'right'

/**
 * One block of a document. Text may hold fields (`{{key}}`), `**bold**` parts and line breaks.
 * `schedule` is the payment schedule, one row per month, filled from the loan.
 */
export type Block =
  | { id: string; type: 'heading'; text: string; align: Align; level: 1 | 2 }
  | { id: string; type: 'paragraph'; text: string; align: Align; indent: boolean }
  | { id: string; type: 'box'; title: string; text: string }
  | { id: string; type: 'table'; title: string; header: boolean; rows: string[][] }
  | { id: string; type: 'schedule'; columns: string[] }
  | { id: string; type: 'qr'; caption: string; align: Align }
  | { id: string; type: 'photo'; caption: string; align: Align }
  | { id: string; type: 'pageBreak' }

export type BlockType = Block['type']
export const BLOCK_TYPES: BlockType[] = [
  'heading',
  'paragraph',
  'box',
  'table',
  'schedule',
  'qr',
  'photo',
  'pageBreak',
]

/** A document's text in both languages. `ru` is null until someone makes the Russian copy. */
export type TemplateContent = Record<Lang, Block[] | null>

export type TemplateVersion = {
  n: number
  content: TemplateContent
  /** Borrowers get this version from this day until the next one starts. */
  effectiveFrom: Date
  publishedAt: Date
  publishedBy: string
  /** What changed, e.g. the law it follows. */
  note: string
}

export type DocTemplate = {
  id: string
  brand: Brand
  kind: TemplateKind
  /** Oldest first. */
  versions: TemplateVersion[]
  /** Unpublished edits; borrowers do not see them. */
  draft: TemplateContent | null
  draftSavedAt?: Date
  draftBy?: string
}

let blockSeq = 0
/** A block id that stays unique even when many blocks are made in the same millisecond. */
const blockId = () => `b${Date.now().toString(36)}${(blockSeq++).toString(36)}`

/** Fields a template can hold, by group, in the order the picker lists them. */
export const FIELD_GROUPS = {
  application: ['applicationNumber', 'applicationDate'],
  contract: ['contractNumber', 'contractDate', 'smsConfirmedAt', 'paymentId'],
  borrower: [
    'borrowerName',
    'passportSeries',
    'passportNumber',
    'passportIssuedAt',
    'passportIssuedBy',
    'birthDate',
    'borrowerPhone',
    'borrowerAddress',
    'card',
  ],
  loan: [
    'loanAmount',
    'term',
    'rate',
    'payDay',
    'endDate',
    'interestTotal',
    'totalCost',
    'monthlyAnnuity',
    'monthlyDifferential',
    'repaymentMethod',
  ],
  org: ['orgAddress', 'orgPhone', 'orgWebsite', 'orgEmail'],
} as const
export type FieldGroup = keyof typeof FIELD_GROUPS
export type FieldKey = (typeof FIELD_GROUPS)[FieldGroup][number]
export const FIELD_KEYS = Object.values(FIELD_GROUPS).flat() as FieldKey[]

/** `{{key}}` in a block's text. */
export const FIELD_PATTERN = /\{\{([a-zA-Z]+)\}\}/g

/** The version borrowers got on a day: the latest one that had started by then. */
export function versionAt(template: DocTemplate, day: Date) {
  const started = template.versions.filter((version) => version.effectiveFrom <= day)
  return started[started.length - 1] ?? template.versions[0]
}

/** The version in force today, and one that starts later if any. */
export function currentVersions(template: DocTemplate, today: Date) {
  const current = versionAt(template, today)
  const upcoming = template.versions.find((version) => version.effectiveFrom > today)
  return { current, upcoming }
}

/** The text of every block, for checking the fields it uses. */
export function textsOf(block: Block): string[] {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return [block.text]
    case 'box':
      return [block.title, block.text]
    case 'table':
      return [block.title, ...block.rows.flat()]
    case 'schedule':
      return block.columns
    case 'qr':
    case 'photo':
      return [block.caption]
    default:
      return []
  }
}

/** Field keys written in the blocks that are not real fields (a typo, or a removed one). */
export function unknownFields(blocks: Block[]) {
  const out = new Set<string>()
  for (const text of blocks.flatMap(textsOf))
    for (const match of text.matchAll(FIELD_PATTERN))
      if (!FIELD_KEYS.includes(match[1] as FieldKey)) out.add(match[1])
  return [...out]
}

/** A fresh block of a kind, with sensible starting text. */
export function newBlock(type: BlockType, lang: Lang): Block {
  const id = blockId()
  const ru = lang === 'ru'
  switch (type) {
    case 'heading':
      return { id, type, text: '', align: 'center', level: 1 }
    case 'paragraph':
      return { id, type, text: '', align: 'left', indent: true }
    case 'box':
      return { id, type, title: ru ? 'ВНИМАНИЕ!' : 'OGOHLANTIRISH!', text: '' }
    case 'table':
      return {
        id,
        type,
        title: '',
        header: false,
        rows: [
          ['', ''],
          ['', ''],
        ],
      }
    case 'schedule':
      return { id, type, columns: [...(ru ? SCHEDULE_COLUMNS_RU : SCHEDULE_COLUMNS_UZ)] }
    case 'qr':
      return { id, type, caption: ru ? 'Публичная оферта' : 'Ommaviy oferta', align: 'right' }
    case 'photo':
      return { id, type, caption: ru ? 'Фото заёмщика' : 'Qarzdor rasmi', align: 'right' }
    default:
      return { id, type: 'pageBreak' }
  }
}

/** The same blocks with new ids, e.g. to start the Russian copy from the Uzbek one. */
export const copyBlocks = (blocks: Block[]): Block[] =>
  blocks.map((block) => ({ ...structuredClone(block), id: blockId() }))

export const SCHEDULE_COLUMNS_UZ = [
  '№',
  'Toʻlov sanasi',
  'Asosiy qarz toʻlovi',
  'Hisoblangan foiz toʻlovi',
  'Umumiy toʻlov summasi',
  'Asosiy qarz summasi (toʻlovdan oldin)',
  'Asosiy qarz summasi (toʻlovdan keyin)',
]
const SCHEDULE_COLUMNS_RU = [
  '№',
  'Дата платежа',
  'Погашение основного долга',
  'Начисленные проценты',
  'Общая сумма платежа',
  'Основной долг (до платежа)',
  'Основной долг (после платежа)',
]

// ── Sample templates: the client's two documents of 03.12.2026, for each brand. Replace with the API.

type Org = {
  name: string
  inn: string
  phone: string
  address: string
  website: string
  email: string
}

const b = {
  h: (text: string, level: 1 | 2 = 1, align: Align = 'center'): Block => ({
    id: blockId(),
    type: 'heading',
    text,
    align,
    level,
  }),
  p: (text: string, align: Align = 'left', indent = true): Block => ({
    id: blockId(),
    type: 'paragraph',
    text,
    align,
    indent,
  }),
  t: (rows: string[][], header = false, title = ''): Block => ({
    id: blockId(),
    type: 'table',
    title,
    header,
    rows,
  }),
}

const WARNING: Block = {
  id: 'warning',
  type: 'box',
  title: 'OGOHLANTIRISH!',
  text: [
    '**Kredit boʻyicha majburiyatlarni oʻz vaqtida bajarmaslik:**',
    '– umumiy qarzdorlik miqdorining oshishiga;',
    '– qarzni undirish boʻyicha majburiy ijro choralarining koʻrilishiga;',
    '– kredit boʻyicha yuzaga kelgan qarzdorlikni qoplash uchun nomingizdagi mol-mulkka undiruv qaratilishiga, agarda mol-mulk sotilgandan tushgan mablagʻ qarzni toʻliq qoplashga yetmasa, qolgan qarzdorlik zimmangizda saqlanib qolishiga;',
    '– undiruv uchinchi shaxs tomonidan garovga qoʻyilgan mol-mulkka qaratilishiga yoki qarzdorlikni qoplash majburiyatining kafil zimmasiga yuklatilishiga;',
    '– kafil yoki garovga qoʻyuvchi tomonidan qoplangan qarzdorlik summasining keyinchalik sizdan undirilishiga;',
    '– hisobvaraqlaringizdagi mablagʻlar xatlanishiga;',
    '– sudning yoki davlat ijrochisining qarori bilan Oʻzbekiston Respublikasidan chiqish huquqingiz vaqtincha cheklanishiga;',
    '– kredit tarixingizga salbiy taʼsir koʻrsatib, kelajakda kredit olish imkoniyatingizni cheklanishiga olib kelishi mumkin.',
  ].join('\n'),
}

function contractUz(org: Org, warning: boolean): Block[] {
  return [
    ...(warning ? [{ ...WARNING, id: blockId() }] : []),
    b.h('Onlayn mikroqarz ajratish toʻgʻrisidagi individual shartnoma\n№ {{contractNumber}}'),
    b.p('{{contractDate}}', 'right', false),
    b.p(
      'Ushbu individual onlayn mikroqarz shartnoma ommaviy oferta umumiy shartlari asosida tuziladi va tomonlarning munosabatlarini tartibga soladi.',
    ),
    b.p(
      `${org.name} bundan keyin – «Qarz beruvchi» deb yuritiluvchi bir tomondan va bundan keyin «Qarz oluvchi» deb yuritiladigan Oʻzbekiston Respublikasi fuqarosi **{{borrowerName}}** (pasport seriya {{passportSeries}}, № {{passportNumber}}, {{passportIssuedAt}} {{passportIssuedBy}} tomonidan berilgan), boshqa tomondan, ular birgalikda «Tomonlar» deb yuritiladilar, quyidagilar toʻgʻrisida ushbu shartnomani tuzdilar:`,
    ),
    b.h('1. SHARTNOMA MAZMUNI', 2),
    b.p(
      '1.1. «Qarz beruvchi» «Qarz oluvchi»ga mikroqarz berishning umumiy shartlari asosida va ommaviy oferta shartlari asosida mazkur shartnomada belgilangan miqdorda mikroqarz berish majburiyatini zimmasiga oladi, «Qarz oluvchi» esa, oʻz navbatida, ushbu individual shartnoma hamda ommaviy oferta shartlari asosida olingan pul mablagʻlarini belgilangan muddatlarda qaytarish majburiyatini oʻz zimmasiga oladi.',
    ),
    b.p(
      '1.2. Qarz oluvchi mazkur individual shartnoma asosida berilgan mikroqarzni ushbu individual shartnomaning ajralmas qismi boʻlgan toʻlov jadvali (1-ilova) «{{repaymentMethod}}» asosida belgilangan tartibda amalga oshiradi.',
    ),
    b.t(
      [
        ['t/r', 'Shartlar', 'Shartlarning mazmuni'],
        ['1', 'Mikroqarz summasi:', '{{loanAmount}} soʻm'],
        ['2', 'Mikroqarzdan foydalanish muddati:', '{{term}} oy'],
        ['3', 'Mikroqarzni qaytarishning oxirgi sanasi:', '{{endDate}}'],
        ['4', 'Mikroqarz boʻyicha foiz stavkasi:', 'Yillik {{rate}}%'],
        ['5', 'Toʻlov sanasi:', 'Har oyning {{payDay}} sanasi'],
        ['6', 'Mikroqarzning umumiy qiymati:', '{{totalCost}} soʻm'],
        ['7', 'Toʻlov kechikkanlik uchun jarima:', '1%'],
      ],
      true,
      'Mikroqarz berishning individual shartlari',
    ),
    b.p(
      `**Eslatma:** Ommaviy oferta (www.birzumnasiya.uz web-saytida joylashtirilgan) shartlarini qabul qilish, «BirZum_Nasiya» elektron tizimi orqali ${org.name} tomonidan individual shartlar asosida mikroqarz berish boʻyicha taklifni qabul qilish ushbu individual kredit shartnomani tuzishga olib keladi.`,
    ),
    b.p(
      `**Qarz beruvchi:**\n${org.name}\n${org.address}\nINN: ${org.inn}\nTel: ${org.phone}`,
      'left',
      false,
    ),
    { id: blockId(), type: 'qr', caption: 'Ommaviy oferta', align: 'right' },
    b.t([['SMS HABAR ORQALI TASDIQLANGAN', 'SANA: {{smsConfirmedAt}}']]),
    { id: blockId(), type: 'pageBreak' },
    b.p('**Mikroqarz berish boʻyicha individual shartnomaga**\n**1-ilova**', 'right', false),
    b.p(
      `${org.name} va {{borrowerName}} oʻrtasida imzolangan {{contractDate}} kungi № {{contractNumber}} – sonli mikroqarz ajratish toʻgʻrisidagi individual shartnomasining`,
      'center',
      false,
    ),
    b.h('Toʻlov jadvali / Muddatli majburiyat', 2),
    { id: blockId(), type: 'schedule', columns: [...SCHEDULE_COLUMNS_UZ] },
    b.p(
      '**Eslatma:** Toʻlovlar har oy toʻlov sanasida biriktirilgan kartadan avtomatik ravishda toʻlov jadvaliga muvofiq yechib olinadi, agarda toʻlov uchun biriktirilgan kartada yetarli mablagʻ mavjud boʻlmaganda toʻlov sanasi soat 11:00 ga qadar boshqa toʻlov usullaridan foydalangan holda toʻlovlarni amalga oshirish talab etiladi.',
      'left',
      false,
    ),
    b.t([
      ['{{paymentId}}', '*PULBERRY *CLICK *PAYME *XAZNA ilovalari orqali toʻlov qilish mumkin'],
    ]),
    b.p(`**Toʻlov uchun ID:** {{paymentId}}\n**Tel:** ${org.phone}`, 'left', false),
    b.p('**Qarz oluvchi:**\n{{borrowerName}}\n{{borrowerPhone}}', 'left', false),
    { id: blockId(), type: 'photo', caption: 'Qarzdor rasmi', align: 'right' },
  ]
}

function infoSheetUz(org: Org): Block[] {
  return [
    b.h('Kreditning asosiy shartlari toʻgʻrisidagi axborot\nVARAQASI'),
    b.t([
      ['Mikromoliya tashkilotining nomi', org.name],
      ['Rasmiy veb-sayti', '{{orgWebsite}}'],
      ['Telefon raqamlari', org.phone],
    ]),
    b.h('1-boʻlim. Kredit boʻyicha maʼlumotlar', 2),
    b.t([
      ['1. Kreditning turi', 'mikroqarz'],
      ['2. Kreditning maqsadi', 'shaxsiy ehtiyojlar uchun'],
      ['3. Kreditning miqdori', '{{loanAmount}} soʻm'],
      ['4. Kreditdan foydalanish muddati', '{{term}} oy'],
      [
        '5. Kreditdan foydalanish muddati davomidagi foiz stavkasi (nominal miqdorda) va ushbu foiz miqdori boʻyicha toʻlanishi lozim boʻlgan summa',
        'Yillik {{rate}}% · {{interestTotal}} soʻm',
      ],
      [
        '6. Kreditning toʻliq foydalanish muddati davomida toʻlanadigan jami summa',
        '{{loanAmount}} + {{interestTotal}} = **{{totalCost}} soʻm**',
      ],
      ['7. Kreditning imtiyozli davri', 'mavjud emas'],
      ['8. Toʻlovlarning davriyligi', 'har oyda'],
      ['9. Kreditni soʻndirish usuli', '{{repaymentMethod}}'],
      [
        '10. Bir oylik toʻlov summasi',
        'annuitet usulida: {{monthlyAnnuity}} soʻm\ndifferensial usulida: {{monthlyDifferential}} soʻm',
      ],
      ['11. Kreditni ajratish shakli', 'bank kartasiga oʻtkazish'],
      ['12. Kredit bilan bogʻliq qoʻshimcha xarajatlar', 'mavjud emas'],
      [
        '13. Kreditning toʻliq qiymati (nominal foiz stavkasini va kreditga xizmat koʻrsatish xarajatlarini oʻz ichiga oladi)',
        '{{totalCost}} soʻm',
      ],
      [
        '14. Kredit olish boʻyicha taqdim qilingan arizani koʻrib chiqish muddati',
        'Ariza topshirilgan kundan kechiktirilmagan holda',
      ],
    ]),
    b.h('2-boʻlim. Boshqa moliyaviy majburiyatlar bilan bogʻliq muhim shartlar', 2),
    b.t([
      [
        '1. Kredit boʻyicha qarzdorlik oʻz vaqtida soʻndirilmaganligi uchun shartnomada koʻzda tutilayotgan toʻlashi lozim boʻlgan neustoyka (jarima, penya)',
        '1%',
      ],
      [
        '2. Kredit boʻyicha qarzdorlik oʻz vaqtida soʻndirilmaganligi uchun kredit summasidan toʻlanadigan oshirilgan foiz stavkasi miqdori',
        '45%',
      ],
      ['3. Kreditning taʼminoti', 'mavjud emas'],
    ]),
    b.p('**Kredit olishga rozi boʻlishdan oldin diqqat bilan oʻrganib chiqing!**', 'center', false),
    b.p(
      'Siz kreditning shartlari va qiymati toʻgʻrisida, toʻlovlar va hisob-kitoblar tartibi toʻgʻrisida (foizlar, jarima va penyalar), kredit shartnomasi boʻyicha Sizning huquqlaringiz va majburiyatlaringiz toʻgʻrisida, kredit shartnomasi boʻyicha yuzaga kelishi mumkin boʻlgan xatarlar va javobgarliklar toʻgʻrisida, shuningdek Sizga tushunarsiz boʻlgan boshqa masalalar yuzasidan mikromoliya tashkilotidan toʻliq va batafsil maʼlumot olishga haqlisiz.',
    ),
    b.p(
      `Agar Sizda shikoyatlar mavjud boʻlsa, u holda Siz murojaatingizni (${org.phone}) raqamli telefonga yoki ${org.address} manzilga yoki ${org.email} elektron manzilga joʻnatishingiz mumkin.`,
    ),
  ]
}

function infoSheetRu(org: Org & { nameRu: string; addressRu: string }): Block[] {
  return [
    b.h('Информационный ЛИСТ\nоб основных условиях кредита'),
    b.t([
      ['Наименование микрофинансовой организации', org.nameRu],
      ['Официальный веб-сайт', '{{orgWebsite}}'],
      ['Номера телефонов', org.phone],
    ]),
    b.h('Раздел 1. Сведения о кредите', 2),
    b.t([
      ['1. Вид кредита', 'микрозаём'],
      ['2. Цель кредита', 'на личные нужды'],
      ['3. Сумма кредита', '{{loanAmount}} сум'],
      ['4. Срок пользования кредитом', '{{term}} мес.'],
      [
        '5. Процентная ставка (номинальная) за весь срок и сумма процентов к уплате',
        'Годовых {{rate}}% · {{interestTotal}} сум',
      ],
      [
        '6. Общая сумма к уплате за весь срок кредита',
        '{{loanAmount}} + {{interestTotal}} = **{{totalCost}} сум**',
      ],
      ['7. Льготный период', 'нет'],
      ['8. Периодичность платежей', 'ежемесячно'],
      ['9. Способ погашения', '{{repaymentMethod}}'],
      [
        '10. Сумма ежемесячного платежа',
        'аннуитетным способом: {{monthlyAnnuity}} сум\nдифференцированным способом: {{monthlyDifferential}} сум',
      ],
      ['11. Форма выдачи кредита', 'перевод на банковскую карту'],
      ['12. Дополнительные расходы по кредиту', 'нет'],
      [
        '13. Полная стоимость кредита (включает номинальную ставку и расходы на обслуживание)',
        '{{totalCost}} сум',
      ],
      ['14. Срок рассмотрения заявки', 'Не позднее дня подачи заявки'],
    ]),
    b.h('Раздел 2. Важные условия, связанные с другими финансовыми обязательствами', 2),
    b.t([
      ['1. Неустойка (штраф, пеня) за несвоевременное погашение задолженности', '1%'],
      ['2. Повышенная процентная ставка за несвоевременное погашение', '45%'],
      ['3. Обеспечение кредита', 'нет'],
    ]),
    b.p('**Внимательно ознакомьтесь перед тем, как согласиться на кредит!**', 'center', false),
    b.p(
      'Вы вправе получить от микрофинансовой организации полную и подробную информацию об условиях и стоимости кредита, порядке платежей и расчётов (проценты, штрафы и пени), о ваших правах и обязанностях по кредитному договору, о возможных рисках и ответственности, а также по другим непонятным вам вопросам.',
    ),
    b.p(
      `Если у вас есть жалобы, вы можете направить обращение по телефону ${org.phone}, по адресу: ${org.addressRu}, или на электронную почту ${org.email}.`,
    ),
  ]
}

const at = (month: number, day: number) => new Date(2026, month, day, 10)

/**
 * Each brand's own details as its documents print them. The «Tashkilot» fields read these too.
 * Replace with the brand's contacts from the API.
 */
export const ORGS: Record<Brand, Org & { nameRu: string; addressRu: string; mainPhone: string }> = {
  fortuna: {
    name: '“Fortuna Biznes mikromoliya tashkiloti” MChJ',
    nameRu: 'ООО «Микрофинансовая организация Fortuna Biznes»',
    inn: '303 863 499',
    phone: '+998 55 808 40 00',
    mainPhone: '+998 73 244 40 00',
    address: 'Fargʻona viloyati, Fargʻona sh., B. Margʻinoniy 12-uy',
    addressRu: 'Ферганская область, г. Фергана, ул. Б. Маргиноний, 12',
    website: 'fortunabiznes.uz',
    email: 'info@fortunabiznes.uz',
  },
  vodiy: {
    name: '“Vodiy Taraqqiyot mikromoliya tashkiloti” MChJ',
    nameRu: 'ООО «Микрофинансовая организация Vodiy Taraqqiyot»',
    inn: '___ ___ ___',
    phone: '+998 73 529 14 34',
    mainPhone: '+998 73 529 14 34',
    address: 'Fargʻona viloyati, Buvayda tumani, Yangiqoʻrgʻon MFY, Yangiqoʻrgʻon koʻchasi, 2-uy',
    addressRu: 'Ферганская область, Бувайдинский район, МСГ Янгикурган, ул. Янгикурган, 2',
    website: 'vodiytaraqqiyot.uz',
    email: 'vodiymko@mail.ru',
  },
}

function seed(): DocTemplate[] {
  const orgOf = (brand: Brand) => ORGS[brand]
  return (['fortuna', 'vodiy'] as const).flatMap((brand): DocTemplate[] => {
    const org = orgOf(brand)
    return [
      {
        id: `${brand}-infoSheet`,
        brand,
        kind: 'infoSheet',
        versions: [
          {
            n: 1,
            content: { uz: infoSheetUz(org), ru: brand === 'fortuna' ? infoSheetRu(org) : null },
            effectiveFrom: at(7, 1),
            publishedAt: at(6, 28),
            publishedBy: 'Sardor Saidov',
            note: 'Mijozdan kelgan shablon',
          },
        ],
        draft: null,
      },
      {
        id: `${brand}-contract`,
        brand,
        kind: 'contract',
        versions: [
          {
            n: 1,
            content: { uz: contractUz(org, false), ru: null },
            effectiveFrom: at(7, 1),
            publishedAt: at(6, 28),
            publishedBy: 'Sardor Saidov',
            note: 'Mijozdan kelgan shablon',
          },
          {
            n: 2,
            content: { uz: contractUz(org, true), ru: null },
            effectiveFrom: at(10, 20),
            publishedAt: at(10, 18),
            publishedBy: 'Malika Rasulova',
            note: 'Markaziy bank talabi: shartnoma boshiga «OGOHLANTIRISH!» ramkasi qoʻshildi',
          },
        ],
        draft: null,
      },
    ]
  })
}

export const templatesStore = createStore<DocTemplate>(seed())
