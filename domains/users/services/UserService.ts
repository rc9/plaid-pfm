import type { UserRepositoryPort } from "../ports/UserRepositoryPort";
import type { User, Session, PasskeyCredential } from "../models/User";
import { PrismaUserAdapter } from "../adapters/PrismaUserAdapter";

export class UserService {
  constructor(private readonly repository: UserRepositoryPort = new PrismaUserAdapter()) {}

  async getUserById(id: string): Promise<User | null> {
    return this.repository.getUserById(id);
  }

  async getUserByEmail(email: string): Promise<User | null> {
    return this.repository.getUserByEmail(email);
  }

  async upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User> {
    return this.repository.upsertUser(user);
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
