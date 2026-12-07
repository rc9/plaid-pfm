import {
  hashPassword,
  isValidEmail,
  normalizeEmail,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/auth/password";
import type { UserRepositoryPort } from "../ports/UserRepositoryPort";
import {
  IdentityAuthError,
  type AuthenticatedIdentity,
  type IdentityProviderPort,
} from "../ports/IdentityProviderPort";

export class LocalPasswordIdentityProvider implements IdentityProviderPort {
  public readonly providerName = "password";

  constructor(private readonly repository: UserRepositoryPort) {}

  async signUpWithEmailPassword(input: {
    email: string;
    password: string;
    name?: string | null;
  }): Promise<AuthenticatedIdentity> {
    const email = normalizeEmail(input.email || "");
    if (!isValidEmail(email)) {
      throw new IdentityAuthError("Please enter a valid email address", 400);
    }

    const passwordError = validatePasswordStrength(input.password);
    if (passwordError) {
      throw new IdentityAuthError(passwordError, 400);
    }

    const existingUser = await this.repository.getUserByEmail(email);
    if (existingUser) {
      throw new IdentityAuthError(
        "An account with this email already exists. Please sign in instead.",
        409
      );
    }

    const { hash, salt } = await hashPassword(input.password);
    const trimmedName = input.name?.trim() || null;

    const { user } = await this.repository.createUserWithAuthentication({
      email,
      name: trimmedName,
      image: null,
      provider: this.providerName,
      providerUserId: email,
      passwordHash: hash,
      passwordSalt: salt,
    });

    return {
      provider: this.providerName,
      providerUserId: email,
      email: user.email,
      name: user.name,
      image: user.image,
      userId: user.id,
    };
  }

  async signInWithEmailPassword(input: {
    email: string;
    password: string;
  }): Promise<AuthenticatedIdentity> {
    const email = normalizeEmail(input.email || "");
    if (!isValidEmail(email) || !input.password) {
      throw new IdentityAuthError("Email and password are required", 400);
    }

    const user = await this.repository.getUserByEmail(email);
    if (!user) {
      throw new IdentityAuthError("Invalid email or password", 401);
    }

    const auth = await this.repository.getUserAuthentication(user.id, this.providerName);
    if (!auth || !auth.password_hash || !auth.password_salt) {
      throw new IdentityAuthError("Invalid email or password", 401);
    }

    const valid = await verifyPassword(input.password, auth.password_hash, auth.password_salt);
    if (!valid) {
      throw new IdentityAuthError("Invalid email or password", 401);
    }

    return {
      provider: this.providerName,
      providerUserId: auth.provider_user_id || email,
      email: user.email,
      name: user.name,
      image: user.image,
      userId: user.id,
    };
  }
}
