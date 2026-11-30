import { expect, test } from 'vitest';

import { Language } from '../../../utils/functions/languages';
import {
  DEV_EMAIL,
  feedbackMailLink,
} from '../../../utils/functions/feedbackMail';

// KAN-864, KAN-1026. One draft for Settings › About, the review card and the toolbar menu.
test('the draft names the version and language it came from', () => {
  expect(feedbackMailLink(Language.DE, '2.7.0')).toBe(
    `mailto:${DEV_EMAIL}?subject=Feedback: Tab Keeper v2.7.0 (de)`
  );
});
