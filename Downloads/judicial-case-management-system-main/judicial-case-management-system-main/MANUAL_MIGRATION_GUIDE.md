# Manual Supabase Migration Guide

## Issue: Connection Timeout

The automated migration is experiencing connection timeouts to Supabase. This could be due to:
- Firewall blocking the connection
- Network restrictions
- Supabase project settings

## Solution: Manual Migration via Supabase Dashboard

### Option 1: Use Supabase SQL Editor (Recommended)

1. **Go to Supabase SQL Editor**
   - Visit: https://supabase.com/dashboard/project/gaofmaltbysukzkfrccn/sql/new
   
2. **Generate SQL from Prisma**
   ```bash
   npx prisma migrate dev --create-only --name init
   ```
   This creates a migration file in `prisma/migrations/` folder without applying it.

3. **Copy the SQL**
   - Open the generated migration file in `prisma/migrations/[timestamp]_init/migration.sql`
   - Copy all the SQL content

4. **Run in Supabase**
   - Paste the SQL into the Supabase SQL Editor
   - Click "Run" to execute

### Option 2: Alternative Connection Strings

Try these different connection formats in your `.env.development`:

**Direct Connection (Port 5432):**
```env
DATABASE_URL="postgresql://postgres:XX2CxkrFDBgLKurp@db.gaofmaltbysukzkfrccn.supabase.co:5432/postgres"
```

**Transaction Pooler (Port 6543):**
```env
DATABASE_URL="postgresql://postgres.gaofmaltbysukzkfrccn:XX2CxkrFDBgLKurp@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
```

**Session Pooler (Port 5432):**
```env
DATABASE_URL="postgresql://postgres.gaofmaltbysukzkfrccn:XX2CxkrFDBgLKurp@aws-0-us-east-1.pooler.supabase.com:5432/postgres"
```

### Option 3: Check Supabase Network Settings

1. Go to: https://supabase.com/dashboard/project/gaofmaltbysukzkfrccn/settings/database
2. Check if "Connection pooling" is enabled
3. Verify your IP is not blocked
4. Try disabling any VPN or proxy

### Option 4: Use Supabase Studio (GUI)

1. Go to: https://supabase.com/dashboard/project/gaofmaltbysukzkfrccn/editor
2. Click "New Table" for each model
3. Manually create tables based on the schema

## Quick Test Connection

Try this simple connection test:

```bash
# Test with psql (if installed)
psql "postgresql://postgres:XX2CxkrFDBgLKurp@db.gaofmaltbysukzkfrccn.supabase.co:5432/postgres"

# Or test with Node.js
node -e "const { Client } = require('pg'); const client = new Client('postgresql://postgres:XX2CxkrFDBgLKurp@db.gaofmaltbysukzkfrccn.supabase.co:5432/postgres'); client.connect().then(() => console.log('Connected!')).catch(e => console.error(e));"
```

## What's Already Done

✅ Prisma schema is ready and validated
✅ Prisma client is generated
✅ Environment variables are configured
✅ All relation errors are fixed

## What You Need to Do

1. **Get the migration SQL:**
   ```bash
   npx prisma migrate dev --create-only --name init
   ```

2. **Apply it in Supabase SQL Editor:**
   - Copy the SQL from `prisma/migrations/[timestamp]_init/migration.sql`
   - Run it in: https://supabase.com/dashboard/project/gaofmaltbysukzkfrccn/sql/new

3. **Verify tables created:**
   - Check: https://supabase.com/dashboard/project/gaofmaltbysukzkfrccn/editor
   - You should see all 40+ tables

4. **Test the backend:**
   ```bash
   npm run start:dev
   ```

## Troubleshooting Connection Issues

### Check if port 5432 is blocked:
```bash
Test-NetConnection -ComputerName db.gaofmaltbysukzkfrccn.supabase.co -Port 5432
```

### Check if port 6543 is blocked:
```bash
Test-NetConnection -ComputerName aws-0-us-east-1.pooler.supabase.com -Port 6543
```

### If ports are blocked:
- Disable firewall temporarily
- Check corporate network restrictions
- Try from a different network
- Use mobile hotspot

## Alternative: Use Supabase CLI

Install Supabase CLI:
```bash
npm install -g supabase
```

Link your project:
```bash
supabase link --project-ref gaofmaltbysukzkfrccn
```

Push schema:
```bash
supabase db push
```

## Need Help?

If you're still having issues:
1. Check Supabase status: https://status.supabase.com/
2. Verify your project is active in the dashboard
3. Try creating a test table manually in Supabase Studio
4. Contact Supabase support if the project is inaccessible

---

**Your database password:** XX2CxkrFDBgLKurp
**Project URL:** https://gaofmaltbysukzkfrccn.supabase.co
