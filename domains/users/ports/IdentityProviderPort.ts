export class IdentityAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
    this.name = "IdentityAuthError";
  }
}

export interface AuthenticatedIdentity {
  provider: string;
  providerUserId: string;
  email: string;
  name?: string | null;
  image?: string | null;
  userId?: string;
}

/**
 * Provider boundary for email/password authentication.
 * Swap LocalPasswordIdentityProvider for an external IDP (e.g. Firebase Auth)
 * without changing API routes or session handling.
 */
export interface IdentityProviderPort {
  readonly providerName: string;

  signUpWithEmailPassword(input: {
    email: string;
    password: string;
    name?: string | null;
  }): Promise<AuthenticatedIdentity>;

  signInWithEmailPassword(input: {
    email: string;
    password: string;
  }): Promise<AuthenticatedIdentity>;
}
