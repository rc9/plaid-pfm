# Architecture Guide: Hexagonal Domain-Driven Design (DDD)

This repository follows standard **Hexagonal Architecture (Ports and Adapters)** combined with **Domain-Driven Design (DDD)** principles to maximize separation of concerns, testability, and maintainability across both client and server layers.

---

## Directory Organization

```text
/
├── app/                        # Next.js App Router (pages, layouts, API route handlers)
│   ├── layout.tsx
│   ├── page.tsx
│   ├── globals.css
│   ├── api/                    # Thin API route handlers delegating to domain services
│   │   ├── accounts/
│   │   ├── auth/
│   │   ├── benefits/
│   │   ├── bills/
│   │   ├── breakdown/
│   │   ├── plaid/
│   │   ├── seed/
│   │   ├── stats/
│   │   └── transactions/
│   ├── benefits/
│   ├── bills/
│   └── manifest.ts
├── app-services/               # Frontend API client services encapsulating BE endpoints
│   ├── accounts/
│   │   ├── AccountsService.ts
│   │   └── AccountsService.test.ts
│   ├── benefits/
│   │   ├── BenefitsService.ts
│   │   └── BenefitsService.test.ts
│   ├── bills/
│   │   ├── BillsService.ts
│   │   └── BillsService.test.ts
│   ├── plaid/
│   │   ├── PlaidService.ts
│   │   └── PlaidService.test.ts
│   ├── transactions/
│   │   ├── TransactionsService.ts
│   │   └── TransactionsService.test.ts
│   └── users/
│       ├── UserService.ts
│       └── UserService.test.ts
├── components/                 # Shared React components
│   ├── ui/                     # UI primitives
│   ├── bills/                  # Bills domain UI sub-components
│   └── *.tsx                   # Dashboard, charts, dialogs, views
├── hooks/                      # Shared React hooks (single function per hook)
│   ├── useDashboardData.ts
│   ├── useOnlineStatus.ts
│   ├── usePlaidSync.ts
│   ├── useSeedDemo.ts
│   ├── useTransactionFilters.ts
│   └── index.ts
├── styles/                     # Global/shared stylesheets (styles/globals.css)
├── public/                     # Static assets served at /
├── scripts/                    # CLI/build/seed/test scripts
├── lib/                        # Cross-domain universal helpers only
│   ├── auth/                   # Passkey, JWT, session, HTTP auth helpers
│   ├── benefits/               # Benefit rules config & heuristic evaluator
│   ├── db/                     # Prisma PostgreSQL database adapter & schema
│   ├── cashflow.ts             # Cashflow calculation engine
│   ├── format.ts               # Currency, number & date formatters
│   ├── pwa.ts                  # PWA runtime detection
│   └── sankey.ts               # SVG Sankey layout algorithm
├── domains/                    # Domain modules (Hexagonal Architecture)
│   ├── accounts/
│   │   ├── models/             # Entities & Value Objects (Account.ts)
│   │   ├── ports/              # Repository & boundary interfaces (AccountRepositoryPort.ts)
│   │   ├── adapters/           # Persistence & gateway adapters (PrismaAccountAdapter.ts)
│   │   └── services/           # Domain business logic (AccountsService.ts)
│   ├── benefits/
│   │   ├── models/             # Benefit models & summary records
│   │   ├── ports/              # Benefit repository port
│   │   ├── adapters/           # PrismaBenefitAdapter
│   │   └── services/           # BenefitsService
│   ├── bills/
│   │   ├── models/             # Bill models, calendars, and notification settings
│   │   ├── ports/              # Bill repository port
│   │   ├── adapters/           # PrismaBillAdapter
│   │   └── services/           # BillsService
│   ├── plaid/
│   │   ├── models/             # Plaid link models & sync results
│   │   ├── ports/              # Plaid repository port
│   │   ├── adapters/           # PrismaPlaidAdapter
│   │   └── services/           # PlaidService
│   ├── transactions/
│   │   ├── models/             # Transaction, filters, financial stats & breakdown models
│   │   ├── ports/              # Transaction repository port
│   │   ├── adapters/           # PrismaTransactionAdapter
│   │   └── services/           # TransactionsService
│   ├── seed/
│   │   ├── data/               # Static seed schemas & sample overrides
│   │   ├── models/             # Seed models
│   │   ├── ports/              # Seed repository port
│   │   ├── adapters/           # PrismaSeedAdapter
│   │   └── services/           # SeedService
│   ├── users/
│   │   ├── models/             # User, Session & Passkey models
│   │   ├── ports/              # User repository port
│   │   ├── adapters/           # PrismaUserAdapter
│   │   └── services/           # UserService
│   ├── container.ts            # Dependency injection container
│   └── index.ts                # Domain barrel export
├── services/                   # Service export gateway maintaining backwards compatibility
├── docs/                       # Project documentation
├── tsconfig.json               # Path alias configured to root ("@/*": ["./*"])
└── README.md                   # Project overview & architecture documentation
```

---

## Architectural Principles

1. **Hexagonal Architecture (Ports and Adapters)**:
   - **Models**: Plain TypeScript types representing domain concepts without framework dependencies.
   - **Ports**: Clean interface contracts defining what operations domain services require from external dependencies (persistence, third-party APIs).
   - **Adapters**: Concrete implementations of ports (e.g. `PrismaPostgresAdapter`, `PrismaAccountAdapter`) translating domain requests to infrastructure.
   - **Services**: Pure domain orchestration containing core business logic, decoupled from HTTP frameworks.

2. **Thin API Route Handlers**:
   - Next.js route handlers (`app/api/*/route.ts`) act strictly as HTTP transport controllers.
   - They handle request authentication (`requireAuth`), validate input params, delegate directly to domain services (`domains/<domain>/services`), and return structured JSON responses.

3. **Frontend Separation (`app-services/`)**:
   - UI components and hooks do not construct raw HTTP requests or URL query strings inline.
   - Client-side services in `app-services/` encapsulate API endpoints, query parameter serializing, and response mapping.

4. **Single-Responsibility Hooks**:
   - Each hook file in `hooks/` exports exactly one hook function.
   - Non-hook formatting and helper functions reside in universal utility libraries (e.g. `lib/format.ts`).
