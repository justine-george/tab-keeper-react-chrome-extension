// KAN-864. The Share feedback email draft. Worker-safe (KAN-1026): common.ts reads window.screen at load.
import type { Language } from './languages';

export const DEV_EMAIL = 'justinegeo96@gmail.com';

export const feedbackMailLink = (language: Language, version: string) =>
  `mailto:${DEV_EMAIL}?subject=Feedback: Tab Keeper v${version} (${language})`;
