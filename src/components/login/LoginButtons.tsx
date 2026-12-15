'use client';

import Button from '@mui/material/Button';
import { keycloakRegister, keycloakSignIn } from '@/lib/auth';
import { withBasePath } from '@/lib/basePath';

/** `callbackUrl` is where the user lands after logging in. NextAuth only allows our own origin. */
export function LoginButtons({ callbackUrl = withBasePath('/') }: { callbackUrl?: string }) {
  return (
    <>
      <Button variant="contained" fullWidth onClick={() => keycloakSignIn(callbackUrl)}>
        Logg inn
      </Button>
      <Button variant="outlined" fullWidth onClick={() => keycloakRegister(callbackUrl)}>
        Opprett konto
      </Button>
    </>
  );
}
