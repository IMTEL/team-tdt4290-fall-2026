import { expect, type Page } from '@playwright/test';

import { underBasePath } from './test';

/**
 * Logs in through the login page, the way a user does. The mock Keycloak has no password form and
 * makes a new user on every login, so the user starts with no agents, templates or profiles.
 * Returns once the app shows the user's name in the navbar.
 */
export async function logIn(page: Page, path = '/'): Promise<void> {
  // The app's route protection sends the full path, base path included, as callbackUrl.
  await page.goto(`/login?callbackUrl=${encodeURIComponent(underBasePath(path))}`);
  await page.getByRole('button', { name: 'Logg inn', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Logg ut', exact: true })).toBeVisible();
}
