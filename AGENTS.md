<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Database Migrations
- Never modify or delete existing Prisma migrations once they have been pushed to a remote branch.
- Any DB schema changes must always stack on top as a new migration file.

## Code Quality & Conventions
- Never check whether a method or function on internal interfaces, ports, or services exists before calling it (e.g. `if (obj.someMethod) obj.someMethod()`). If a method is part of our codebase or port contract, call it directly. Keep interfaces and implementations in sync rather than defensively branching on method existence.

