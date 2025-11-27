# Ender - AI Coding Agent

Ender is a comprehensive AI-powered coding assistant built with TypeScript. It uses Claude AI to help developers with code generation, review, and project management.

## Features

- **Intelligent Model Routing**: Automatically selects between Claude Sonnet and Opus based on task complexity
- **Multi-phase Implementation Plans**: Break down complex features into manageable phases
- **Self-Review Pipeline**: 5 validators (syntax, best practices, security, plan compliance, breaking changes)
- **Persistent Memory**: Project-specific memory with vector search capabilities
- **Real-time Updates**: WebSocket-based live updates for task progress
- **Team Collaboration**: Role-based permissions (owner, admin, editor, viewer)
- **Usage Tracking**: Budget controls with warnings and limits

## Tech Stack

- **Monorepo**: Turborepo + pnpm workspaces
- **Frontend**: React 18 + Vite + Tailwind CSS
- **Backend**: Node.js + Hono
- **Database**: Supabase (PostgreSQL + pgvector)
- **AI**: Anthropic Claude API

## Project Structure

```
ender/
├── apps/
│   ├── api/          # Hono API server
│   ├── web/          # React web application
│   └── vscode/       # VS Code extension (planned)
├── packages/
│   ├── types/        # Shared TypeScript types
│   ├── db/           # Database client & repositories
│   ├── core/         # Agent, review, context assembly
│   ├── events/       # Event system & handlers
│   └── ui/           # Shared UI components (planned)
└── ...config files
```

## Getting Started

### Prerequisites

- Node.js 18+
- pnpm 8+
- Supabase account

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   pnpm install
   ```

3. Copy environment file:
   ```bash
   cp .env.example .env.local
   ```

4. Configure environment variables:
   ```
   SUPABASE_URL=your-supabase-url
   SUPABASE_ANON_KEY=your-anon-key
   ANTHROPIC_API_KEY=your-anthropic-key
   ```

5. Run database migrations in Supabase SQL Editor:
   - Execute `packages/db/src/migrations/001_initial_schema.sql`
   - Execute `packages/db/src/migrations/002_rls_policies.sql`

6. Start development servers:
   ```bash
   pnpm dev
   ```

## Development

- `pnpm dev` - Start all apps in development mode
- `pnpm build` - Build all packages and apps
- `pnpm lint` - Run linting
- `pnpm typecheck` - Run TypeScript type checking

## Architecture

### Agent Flow

1. User sends request via chat or task
2. Model Router selects appropriate model (Sonnet/Opus)
3. Context Assembler gathers relevant files and memory
4. Claude generates response/code
5. Review Pipeline validates output
6. Results stored and emitted via events

### Event System

Events flow through handlers for:
- Notifications
- Usage tracking
- WebSocket broadcasts
- Logging

## License

MIT
