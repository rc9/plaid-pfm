import { describe, it, expect, vi, beforeEach } from "vitest";
import { UserService } from "./UserService";
import { LocalPasswordIdentityProvider } from "../adapters/LocalPasswordIdentityProvider";
import { IdentityAuthError, type IdentityProviderPort } from "../ports/IdentityProviderPort";
import type { UserRepositoryPort } from "../ports/UserRepositoryPort";
import type { User, UserAuthenticationRecord } from "../models/User";

function createMockRepository() {
  const users = new Map<string, User>();
  const auths = new Map<string, UserAuthenticationRecord>();
  let seq = 1;

  const repo: UserRepositoryPort = {
    getUserById: vi.fn(async (id) => users.get(id) ?? null),
    getUserByEmail: vi.fn(async (email) => {
      for (const user of users.values()) {
        if (user.email === email) return user;
      }
      return null;
    }),
    upsertUser: vi.fn(async (input) => {
      for (const existing of users.values()) {
        if (existing.email === input.email) {
          const updated = {
            ...existing,
            name: input.name !== undefined ? input.name : existing.name,
            image: input.image !== undefined ? input.image : existing.image,
          };
          users.set(existing.id, updated);
          return updated;
        }
      }
      const user: User = {
        id: input.id ?? `usr_${seq++}`,
        email: input.email,
        name: input.name ?? null,
        image: input.image ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      users.set(user.id, user);
      return user;
    }),
    getUserAuthentication: vi.fn(async (userId, provider) => {
      return auths.get(`${userId}:${provider}`) ?? null;
    }),
    getUserAuthenticationByProviderId: vi.fn(async (provider, providerUserId) => {
      for (const auth of auths.values()) {
        if (auth.provider === provider && auth.provider_user_id === providerUserId) {
          const user = users.get(auth.user_id);
          if (user) return { ...auth, user };
        }
      }
      return null;
    }),
    upsertUserAuthentication: vi.fn(async (input) => {
      const key = `${input.userId}:${input.provider}`;
      const record: UserAuthenticationRecord = {
        id: auths.get(key)?.id ?? `auth_${seq++}`,
        user_id: input.userId,
        provider: input.provider,
        provider_user_id: input.providerUserId ?? null,
        password_hash: input.passwordHash ?? null,
        password_salt: input.passwordSalt ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      auths.set(key, record);
      return record;
    }),
    createUserWithAuthentication: vi.fn(async (input) => {
      const user: User = {
        id: `usr_${seq++}`,
        email: input.email,
        name: input.name ?? null,
        image: input.image ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      users.set(user.id, user);
      const auth: UserAuthenticationRecord = {
        id: `auth_${seq++}`,
        user_id: user.id,
        provider: input.provider,
        provider_user_id: input.providerUserId ?? null,
        password_hash: input.passwordHash ?? null,
        password_salt: input.passwordSalt ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      auths.set(`${user.id}:${input.provider}`, auth);
      return { user, authentication: auth };
    }),
    deleteUserAuthentication: vi.fn(async (userId, provider) => {
      auths.delete(`${userId}:${provider}`);
    }),
    getPasskeysByUserId: vi.fn(async () => []),
    getPasskeyById: vi.fn(async () => null),
    savePasskey: vi.fn(async () => {}),
    updatePasskeyCounter: vi.fn(async () => {}),
    deletePasskey: vi.fn(async () => {}),
    createSession: vi.fn(),
    getSessionByToken: vi.fn(async () => null),
    deleteSession: vi.fn(async () => {}),
    deleteUserSessions: vi.fn(async () => {}),
  };

  return { repo, users, auths };
}

describe("UserService with IdentityProviderPort", () => {
  let repo: UserRepositoryPort;
  let auths: Map<string, UserAuthenticationRecord>;
  let service: UserService;

  beforeEach(() => {
    const mock = createMockRepository();
    repo = mock.repo;
    auths = mock.auths;
    service = new UserService(repo, new LocalPasswordIdentityProvider(repo));
  });

  it("registers a new user with salted credentials in user_authentication and signs in", async () => {
    const created = await service.signUpWithEmailPassword({
      email: "  Alice@Example.com ",
      password: "super-secret-password",
      name: "Alice",
    });

    expect(created.email).toBe("alice@example.com");
    expect(created.name).toBe("Alice");
    const authRecord = auths.get(`${created.id}:password`);
    expect(authRecord).toBeDefined();
    expect(authRecord?.password_salt).toBeTruthy();
    expect(authRecord?.password_hash).toBeTruthy();
    expect(authRecord?.password_hash).not.toBe("super-secret-password");

    const signedIn = await service.signInWithEmailPassword({
      email: "alice@example.com",
      password: "super-secret-password",
    });
    expect(signedIn.id).toBe(created.id);
  });

  it("rejects duplicate email registration with 409 and invalid password with 401", async () => {
    await service.signUpWithEmailPassword({
      email: "bob@example.com",
      password: "password-1234",
    });

    await expect(
      service.signUpWithEmailPassword({
        email: "bob@example.com",
        password: "password-5678",
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    await expect(
      service.signInWithEmailPassword({
        email: "bob@example.com",
        password: "wrong-password",
      })
    ).rejects.toBeInstanceOf(IdentityAuthError);

    await expect(
      service.signInWithEmailPassword({
        email: "bob@example.com",
        password: "wrong-password",
      })
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("supports swapping to an external IDP (e.g. Firebase) via IdentityProviderPort", async () => {
    const firebaseProvider: IdentityProviderPort = {
      providerName: "firebase",
      signUpWithEmailPassword: vi.fn(async ({ email, name }) => ({
        provider: "firebase",
        providerUserId: "fb_uid_123",
        email,
        name: name ?? null,
      })),
      signInWithEmailPassword: vi.fn(async ({ email }) => ({
        provider: "firebase",
        providerUserId: "fb_uid_123",
        email,
        name: "Firebase User",
      })),
    };

    const firebaseService = new UserService(repo, firebaseProvider);
    const created = await firebaseService.signUpWithEmailPassword({
      email: "fb@example.com",
      password: "unused-by-mock",
      name: "Firebase User",
    });

    const authRecord = auths.get(`${created.id}:firebase`);
    expect(authRecord?.provider).toBe("firebase");
    expect(authRecord?.provider_user_id).toBe("fb_uid_123");
    expect(authRecord?.password_hash).toBeNull();

    const signedIn = await firebaseService.signInWithEmailPassword({
      email: "fb@example.com",
      password: "unused-by-mock",
    });
    expect(signedIn.id).toBe(created.id);
  });
});
