import type { UserRepositoryPort } from "../ports/UserRepositoryPort";
import type { IdentityProviderPort, AuthenticatedIdentity } from "../ports/IdentityProviderPort";
import type { User, Session, PasskeyCredential } from "../models/User";
import { PrismaUserAdapter } from "../adapters/PrismaUserAdapter";
import { LocalPasswordIdentityProvider } from "../adapters/LocalPasswordIdentityProvider";

export class UserService {
  private readonly identityProvider: IdentityProviderPort;

  constructor(
    private readonly repository: UserRepositoryPort = new PrismaUserAdapter(),
    identityProvider?: IdentityProviderPort
  ) {
    this.identityProvider = identityProvider ?? new LocalPasswordIdentityProvider(this.repository);
  }

  async getUserById(id: string): Promise<User | null> {
    return this.repository.getUserById(id);
  }

  async getUserByEmail(email: string): Promise<User | null> {
    return this.repository.getUserByEmail(email);
  }

  async upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User> {
    return this.repository.upsertUser(user);
  }

  async signUpWithEmailPassword(input: {
    email: string;
    password: string;
    name?: string | null;
  }): Promise<User> {
    const identity = await this.identityProvider.signUpWithEmailPassword(input);
    return this.resolveUserFromIdentity(identity);
  }

  async signInWithEmailPassword(input: {
    email: string;
    password: string;
  }): Promise<User> {
    const identity = await this.identityProvider.signInWithEmailPassword(input);
    return this.resolveUserFromIdentity(identity);
  }

  private async resolveUserFromIdentity(identity: AuthenticatedIdentity): Promise<User> {
    if (identity.userId) {
      const existing = await this.repository.getUserById(identity.userId);
      if (existing) return existing;
    }

    // External IDP path (e.g., Firebase): look up by provider link or upsert user + link
    const linked = await this.repository.getUserAuthenticationByProviderId(
      identity.provider,
      identity.providerUserId
    );
    if (linked) {
      return linked.user;
    }

    const user = await this.repository.upsertUser({
      email: identity.email,
      name: identity.name ?? null,
      image: identity.image ?? null,
    });

    await this.repository.upsertUserAuthentication({
      userId: user.id,
      provider: identity.provider,
      providerUserId: identity.providerUserId,
    });

    return user;
  }

  async getPasskeys(userId: string): Promise<PasskeyCredential[]> {
    return this.repository.getPasskeysByUserId(userId);
  }

  async deletePasskey(id: string, userId: string): Promise<void> {
    return this.repository.deletePasskey(id, userId);
  }

  async getSessionByToken(token: string): Promise<(Session & { user: User }) | null> {
    return this.repository.getSessionByToken(token);
  }

  async deleteSession(token: string): Promise<void> {
    return this.repository.deleteSession(token);
  }
}

export const userService = new UserService();
