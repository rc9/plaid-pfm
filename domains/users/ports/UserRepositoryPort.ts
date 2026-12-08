import type {
  User,
  Session,
  PasskeyCredential,
  UserAuthenticationRecord,
  UpsertUserAuthenticationInput,
} from "../models/User";

export interface UserRepositoryPort {
  getUserById(id: string): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User>;
  getUserAuthentication(userId: string, provider: string): Promise<UserAuthenticationRecord | null>;
  getUserAuthenticationByProviderId(provider: string, providerUserId: string): Promise<(UserAuthenticationRecord & { user: User }) | null>;
  upsertUserAuthentication(auth: UpsertUserAuthenticationInput): Promise<UserAuthenticationRecord>;
  createUserWithAuthentication(input: {
    email: string;
    name?: string | null;
    image?: string | null;
    provider: string;
    providerUserId?: string | null;
    passwordHash?: string | null;
    passwordSalt?: string | null;
  }): Promise<{ user: User; authentication: UserAuthenticationRecord }>;
  deleteUserAuthentication(userId: string, provider: string): Promise<void>;
  getPasskeysByUserId(userId: string): Promise<PasskeyCredential[]>;
  getPasskeyById(id: string): Promise<PasskeyCredential | null>;
  savePasskey(passkey: Omit<PasskeyCredential, "created_at" | "last_used_at"> & { created_at?: string; last_used_at?: string }): Promise<void>;
  updatePasskeyCounter(id: string, counter: number): Promise<void>;
  deletePasskey(id: string, userId: string): Promise<void>;
  createSession(session: { id?: string; userId: string; token: string; expiresAt: Date | string; userAgent?: string | null }): Promise<Session>;
  getSessionByToken(token: string): Promise<(Session & { user: User }) | null>;
  deleteSession(token: string): Promise<void>;
  deleteUserSessions(userId: string): Promise<void>;
}
