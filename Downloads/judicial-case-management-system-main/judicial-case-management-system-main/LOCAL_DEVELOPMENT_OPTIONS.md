# Local Development Options

## Issue
Your network is blocking connections to Supabase (DNS/firewall restrictions). You have 3 options for local development:

## Option 1: Use Supabase Local (Recommended for Local Dev)

Run Supabase locally on your machine - no network connection needed!

### Setup:
```bash
# Install Supabase CLI
npm install -g supabase

# Initialize Supabase in your project
supabase init

# Start local Supabase (includes PostgreSQL, Auth, Storage, etc.)
supabase start
```

This will give you a local connection string like:
```
postgresql://postgres:postgres@localhost:54322/postgres
```

### Update .env:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:54322/postgres"
```

### Apply your schema:
```bash
npx prisma db push
```

### Benefits:
- ✅ No network issues
- ✅ Full Supabase features locally
- ✅ Fast development
- ✅ Can sync to cloud Supabase later

## Option 2: Use Local PostgreSQL

Install PostgreSQL locally and develop without Supabase.

### Setup:
1. Download PostgreSQL: https://www.postgresql.org/download/windows/
2. Install with default settings (port 5432)
3. Set password during installation

### Update .env:
```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/judicial_db"
```

### Create database and apply schema:
```bash
# Create database
psql -U postgres -c "CREATE DATABASE judicial_db;"

# Apply schema
npx prisma db push
```

### Benefits:
- ✅ No network dependencies
- ✅ Full control
- ✅ Fast local development

## Option 3: Fix Network Connection

Try these steps to unblock Supabase connection:

### A. Disable Windows Firewall (Temporarily)
```powershell
# Run as Administrator
Set-NetFirewallProfile -Profile Domain,Public,Private -Enabled False
```

### B. Flush DNS Cache
```powershell
ipconfig /flushdns
```

### C. Try Different DNS Servers
Change DNS to Google DNS (8.8.8.8) or Cloudflare (1.1.1.1):
1. Open Network Settings
2. Change adapter options
3. Right-click your connection → Properties
4. Select IPv4 → Properties
5. Use these DNS servers: 8.8.8.8, 8.8.4.4

### D. Disable VPN/Proxy
If you're using a VPN or proxy, try disabling it.

### E. Use Mobile Hotspot
Connect to your phone's hotspot to bypass network restrictions.

## Recommendation

**For local development:** Use **Option 1 (Supabase Local)**
- Best of both worlds
- No network issues
- Can sync to cloud Supabase when ready
- Full Supabase features

**Your cloud Supabase database is still there** and ready - you can sync to it later or use it for production!

## Quick Start with Supabase Local

```bash
# Install Supabase CLI
npm install -g supabase

# Start local Supabase
supabase start

# It will output connection details like:
# API URL: http://localhost:54321
# DB URL: postgresql://postgres:postgres@localhost:54322/postgres

# Update your .env with the local DB URL
# Then run:
npx prisma db push
npm run start:dev
```

Your backend will work perfectly with local Supabase, and you can develop without any network issues!
