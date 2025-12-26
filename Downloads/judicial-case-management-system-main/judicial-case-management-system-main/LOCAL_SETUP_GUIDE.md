# Local Development Setup with Supabase

## What We're Setting Up

You'll have a **complete local Supabase instance** running on your machine with:
- ✅ PostgreSQL database (localhost)
- ✅ Supabase Auth
- ✅ Supabase Storage
- ✅ Supabase Studio (GUI)
- ✅ All features work offline

## Prerequisites

1. **Docker Desktop must be running**
   - Open Docker Desktop application
   - Wait for it to fully start (green icon in system tray)

## Setup Steps

### 1. Start Local Supabase

Once Docker Desktop is running:

```bash
npx supabase start
```

This will:
- Pull Docker images (first time only, ~5 minutes)
- Start PostgreSQL, Auth, Storage, etc.
- Give you connection details

### 2. You'll See Output Like This:

```
Started supabase local development setup.

         API URL: http://localhost:54321
          DB URL: postgresql://postgres:postgres@localhost:54322/postgres
      Studio URL: http://localhost:54323
    Inbucket URL: http://localhost:54324
      JWT secret: super-secret-jwt-token-with-at-least-32-characters-long
        anon key: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
service_role key: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### 3. Update Your .env File

Copy the DB URL from the output and update `.env`:

```env
# Local Supabase Database
DATABASE_URL="postgresql://postgres:postgres@localhost:54322/postgres"
DIRECT_URL="postgresql://postgres:postgres@localhost:54322/postgres"

# Local Supabase API
SUPABASE_URL="http://localhost:54321"
SUPABASE_ANON_KEY="[copy anon key from output]"
SUPABASE_SERVICE_ROLE_KEY="[copy service_role key from output]"
```

### 4. Apply Your Database Schema

```bash
npx prisma db push
```

This creates all your tables in the local database.

### 5. Start Your Backend

```bash
npm run start:dev
```

Your backend will now connect to the local Supabase!

### 6. Start Your Frontend

```bash
cd frontend
npm start
```

## Access Local Supabase Studio

Open http://localhost:54323 in your browser to:
- View/edit database tables
- Manage users
- Test queries
- Monitor logs

## Benefits of Local Development

✅ **No network issues** - everything runs on your machine
✅ **Fast** - no internet latency
✅ **Offline development** - work without internet
✅ **Full features** - Auth, Storage, Real-time all work
✅ **Easy testing** - reset database anytime
✅ **Free** - no cloud costs during development

## Switching Between Local and Cloud

### For Local Development:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:54322/postgres"
SUPABASE_URL="http://localhost:54321"
```

### For Production (Cloud Supabase):
```env
DATABASE_URL="postgresql://postgres.gaofmaltbysukzkfrccn:XX2CxkrFDBgLKurp@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
SUPABASE_URL="https://gaofmaltbysukzkfrccn.supabase.co"
```

## Common Commands

```bash
# Start local Supabase
npx supabase start

# Stop local Supabase
npx supabase stop

# Reset local database (fresh start)
npx supabase db reset

# View local Supabase status
npx supabase status

# Push schema changes to local database
npx prisma db push

# Generate Prisma client
npx prisma generate
```

## Troubleshooting

### Docker Desktop not running
- Open Docker Desktop application
- Wait for green icon in system tray
- Then run `npx supabase start`

### Port already in use
```bash
npx supabase stop
npx supabase start
```

### Need to reset everything
```bash
npx supabase stop
npx supabase start
npx prisma db push
```

## Next Steps

1. Wait for Docker Desktop to fully start
2. Run `npx supabase start`
3. Copy connection details to `.env`
4. Run `npx prisma db push`
5. Run `npm run start:dev`
6. Start developing!

Your cloud Supabase database is still there and ready for production deployment when you're done testing locally.
