import { db as defaultDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { UserRepositoryPort } from "../ports/UserRepositoryPort";
import type {
  User,
  Session,
  PasskeyCredential,
  UserAuthenticationRecord,
  UpsertUserAuthenticationInput,
} from "../models/User";

export class PrismaUserAdapter implements UserRepositoryPort {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  async getUserById(id: string): Promise<User | null> {
    return this.db.getUserById(id);
  }

  async getUserByEmail(email: string): Promise<User | null> {
    return this.db.getUserByEmail(email);
  }

  async upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User> {
    return this.db.upsertUser(user);
  }

  async getUserAuthentication(userId: string, provider: string): Promise<UserAuthenticationRecord | null> {
    return this.db.getUserAuthentication(userId, provider);
  }

  async getUserAuthenticationByProviderId(
    provider: string,
    providerUserId: string
  ): Promise<(UserAuthenticationRecord & { user: User }) | null> {
    return this.db.getUserAuthenticationByProviderId(provider, providerUserId);
  }

  async upsertUserAuthentication(auth: UpsertUserAuthenticationInput): Promise<UserAuthenticationRecord> {
    return this.db.upsertUserAuthentication(auth);
  }

  async createUserWithAuthentication(input: {
    email: string;
    name?: string | null;
    image?: string | null;
    provider: string;
    providerUserId?: string | null;
    passwordHash?: string | null;
    passwordSalt?: string | null;
  }): Promise<{ user: User; authentication: UserAuthenticationRecord }> {
    return this.db.createUserWithAuthentication(input);
  }

  async deleteUserAuthentication(userId: string, provider: string): Promise<void> {
    return this.db.deleteUserAuthentication(userId, provider);
  }

  async getPasskeysByUserId(userId: string): Promise<PasskeyCredential[]> {
    return this.db.getPasskeysByUserId(userId);
  }

  async getPasskeyById(id: string): Promise<PasskeyCredential | null> {
    return this.db.getPasskeyById(id);
  }

  async savePasskey(passkey: Omit<PasskeyCredential, "created_at" | "last_used_at"> & { created_at?: string; last_used_at?: string }): Promise<void> {
    return this.db.savePasskey(passkey);
  }

  async updatePasskeyCounter(id: string, counter: number): Promise<void> {
    return this.db.updatePasskeyCounter(id, counter);
  }

  async deletePasskey(id: string, userId: string): Promise<void> {
    return this.db.deletePasskey(id, userId);
  }

  async createSession(session: { id?: string; userId: string; token: string; expiresAt: Date | string; userAgent?: string | null }): Promise<Session> {
    return this.db.createSession(session);
  }

  async getSessionByToken(token: string): Promise<(Session & { user: User }) | null> {
    return this.db.getSessionByToken(token);
  }

  async deleteSession(token: string): Promise<void> {
    return this.db.deleteSession(token);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    return this.db.deleteUserSessions(userId);
  }
}
