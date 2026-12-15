'use client';

import { signIn, signOut } from 'next-auth/react';
import { withBasePath } from '@/lib/basePath';

export const keycloakSignIn = (callbackUrl = withBasePath('/')) =>
  signIn('keycloak', { callbackUrl });

/** Opens Keycloak's registration form instead of its login form. */
export const keycloakRegister = (callbackUrl = withBasePath('/')) =>
  signIn('keycloak', { callbackUrl }, { prompt: 'create' });

export async function handleSignOut() {
  let keycloakLogoutUrl: string | null = null;
  try {
    // Gives us the URL that ends the Keycloak session.
    const res = await fetch(withBasePath('/api/logout'), { method: 'POST' });
    if (res.ok) ({ keycloakLogoutUrl } = await res.json());
  } catch (error) {
    console.warn('Logout request failed; clearing the frontend session anyway', error);
  }
  await signOut({ redirect: false });
  window.location.href = keycloakLogoutUrl ?? withBasePath('/login');
}
