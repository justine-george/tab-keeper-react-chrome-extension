import { describe, expect, test } from 'vitest';

// KAN-1037. The store ranks a listing on whole phrases in its name and
// summary, so each locale carries the words people type in that market,
// unbroken: "Session & Tab Manager" matched "tab manager" but split
// "session manager". Phrases come from that market's own store results
// (docs ledger 2026-12-06-kan-1037-store-name), not from translating English.

type Messages = Record<string, { message: string }>;

const files = import.meta.glob('/public/_locales/*/messages.json', {
  import: 'default',
  eager: true,
}) as Record<string, Messages>;

const listing = (locale: string): { name: string; summary: string } => {
  const messages = files[`/public/_locales/${locale}/messages.json`];
  return {
    name: messages.appName.message,
    summary: messages.appDesc.message,
  };
};

const PHRASES: Record<string, { name: string[]; summary: string[] }> = {
  en: {
    name: ['Tab Manager', 'Session Manager'],
    summary: ['tab saver', 'session manager', 'save tabs'],
  },
  de: { name: ['Tab-Manager', 'Sitzungsmanager'], summary: ['Tabs speichern'] },
  es: { name: ['Gestor de pestañas'], summary: ['Guardar pestañas'] },
  fr: {
    name: ["Gestionnaire d'onglets", 'gestionnaire de sessions'],
    summary: ['Sauvegarder ses onglets'],
  },
  hi: { name: ['टैब मैनेजर'], summary: ['टैब सेव'] },
  it: { name: ['Gestore di schede'], summary: ['Salva schede'] },
  ja: { name: ['タブ管理', 'セッション管理'], summary: ['タブ保存'] },
  ko: { name: ['탭 관리자', '세션 관리자'], summary: ['탭 저장'] },
  pt_BR: { name: ['Gerenciador de abas'], summary: ['Salvar abas'] },
  ru: { name: ['менеджер вкладок'], summary: ['Сохранить вкладки'] },
  sv: {
    name: ['flikhanterare', 'sessionshanterare'],
    summary: ['Spara flikar'],
  },
  zh_CN: { name: ['标签页管理器'], summary: ['保存标签页'] },
  zh_TW: { name: ['分頁管理工具'], summary: ['儲存分頁'] },
};

describe('every store listing carries its market’s search phrases whole (KAN-1037)', () => {
  test('a phrase list for every locale, and a locale for every list', () => {
    const locales = Object.keys(files)
      .map((path) => path.split('/')[3])
      .sort();
    expect(Object.keys(PHRASES).sort()).toEqual(locales);
  });

  test.each(Object.entries(PHRASES))('%s', (locale, { name, summary }) => {
    const shown = listing(locale);
    for (const phrase of name) expect(shown.name).toContain(phrase);
    for (const phrase of summary) expect(shown.summary).toContain(phrase);
  });
});
