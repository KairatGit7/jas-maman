import { guideDocuments } from './guideDocuments'
import type { Bilingual, RegulatoryDocument } from '../../types/workspace'

export const regulatoryDocuments: RegulatoryDocument[] = [
  {
    "id": "order-130",
    "number": "130",
    "adoptedAt": "2020-04-06",
    "kind": "order",
    "title": {
      "kk": "Педагогтер жүргізуге міндетті құжаттар және олардың нысандары",
      "ru": "Обязательные документы педагогов и их формы"
    },
    "summary": {
      "kk": "8-қосымшада техникалық және кәсіптік, орта білімнен кейінгі білім беру ұйымдарына арналған оқу сабағының жоспары берілген.",
      "ru": "Приложение 8 содержит форму плана учебного занятия для организаций ТиПО и послесреднего образования."
    },
    "checkedAt": "2026-11-25",
    "status": "current",
    "source": {
      "kk": "https://old.adilet.zan.kz/kaz/docs/V2000020317",
      "ru": "https://old.adilet.zan.kz/rus/docs/V2000020317"
    },
    "pdfEdition": "2026-09-30",
    "pdf": {
      "kk": "/assets/regulatory/order-130-kaz.pdf",
      "ru": "/assets/regulatory/order-130-rus.pdf"
    }
  },
  {
    "id": "order-83",
    "number": "83",
    "adoptedAt": "2016-01-27",
    "kind": "order",
    "title": {
      "kk": "Педагогтерді аттестаттаудан өткізу қағидалары",
      "ru": "Правила и условия проведения аттестации педагогов"
    },
    "summary": {
      "kk": "Аттестаттау тәртібі, біліктілік санаттары және оларды беру шарттары.",
      "ru": "Порядок аттестации, квалификационные категории и условия их присвоения."
    },
    "checkedAt": "2026-11-25",
    "status": "current",
    "source": {
      "kk": "https://old.adilet.zan.kz/kaz/docs/V1600013317",
      "ru": "https://old.adilet.zan.kz/rus/docs/V1600013317"
    },
    "pdfEdition": "2025-02-25",
    "pdf": {
      "kk": "/assets/regulatory/order-83-kaz.pdf",
      "ru": "/assets/regulatory/order-83-rus.pdf"
    }
  },
  {
    "id": "law-293",
    "number": "293-VI",
    "adoptedAt": "2019-12-27",
    "kind": "law",
    "title": {
      "kk": "Педагог мәртебесі туралы",
      "ru": "О статусе педагога"
    },
    "summary": {
      "kk": "Педагогтің құқықтары, міндеттері, әлеуметтік кепілдіктері мен кәсіби қызметіне қатысты нормалар.",
      "ru": "Права, обязанности, социальные гарантии и положения о профессиональной деятельности педагогов."
    },
    "checkedAt": "2026-11-25",
    "status": "current",
    "source": {
      "kk": "https://old.adilet.zan.kz/kaz/docs/Z1900000293",
      "ru": "https://old.adilet.zan.kz/rus/docs/Z1900000293"
    },
    "pdfEdition": "2026-08-13",
    "pdf": {
      "kk": "/assets/regulatory/law-293-kaz.pdf",
      "ru": "/assets/regulatory/law-293-rus.pdf"
    }
  },
  {
    "id": "law-319",
    "number": "319-III",
    "adoptedAt": "2007-07-27",
    "kind": "law",
    "title": {
      "kk": "Білім туралы",
      "ru": "Об образовании"
    },
    "summary": {
      "kk": "Қазақстан Республикасының білім беру жүйесі мен білім беру қызметінің негіздері.",
      "ru": "Основы системы образования и образовательной деятельности в Республике Казахстан."
    },
    "checkedAt": "2026-11-25",
    "status": "current",
    "source": {
      "kk": "https://old.adilet.zan.kz/kaz/docs/Z070000319_",
      "ru": "https://old.adilet.zan.kz/rus/docs/Z070000319_"
    },
    "pdfEdition": "2026-09-06",
    "pdf": {
      "kk": "/assets/regulatory/law-319-kaz.pdf",
      "ru": "/assets/regulatory/law-319-rus.pdf"
    }
  },
  ...guideDocuments,
]

export const supportKinds = ['faq', 'readyPlans', 'methods', 'diagrams', 'tips'] as const
export function mergeDocuments(extra: RegulatoryDocument[] = []) {
  const catalog = new Map(regulatoryDocuments.map(document => [document.id, document]))
  for (const document of extra) catalog.set(document.id, document)
  return [...catalog.values()]
}

const trusted = new Set(['adilet.zan.kz', 'old.adilet.zan.kz', 'zan.gov.kz', 'law.gov.kz', 'uba.edu.kz', 'online.zakon.kz'])
export function officialLink(value?: string) {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && trusted.has(url.hostname)) return url.href
  } catch { /* The catalog can omit an invalid external reference. */ }
  return undefined
}
