# Supabase Setup Guide

## Your Supabase Project Details

**Project URL**: https://gaofmaltbysukzkfrccn.supabase.co

## Step 1: Get Your Database Password

1. Go to your Supabase dashboard: https://supabase.com/dashboard/project/gaofmaltbysukzkfrccn
2. Navigate to **Settings** → **Database**
3. Find the **Connection String** section
4. Copy your database password
5. Update the `DATABASE_URL` in `.env.development` file with your password:
   ```
   DATABASE_URL=postgresql://postgres.gaofmaltbysukzkfrccn:YOUR_PASSWORD_HERE@aws-0-us-east-1.pooler.supabase.com:6543/postgres
   ```

## Step 2: Update Environment Variables

The `.env.development` file has been created with your Supabase credentials. You need to:

1. Replace `YOUR_DATABASE_PASSWORD` with your actual database password from Supabase
2. Add your OpenAI API key if you have one
3. Update JWT_SECRET with a secure random string

## Step 3: Run Database Migration

Once you have the database password set up, run:

```bash
# Generate Prisma client
npx prisma generate

# Push the schema to Supabase
npx prisma db push

# Or create a migration
npx prisma migrate dev --name init
```

## Step 4: Verify Connection

Test the database connection:

```bash
# Start the backend server
npm run start:dev
```

## Important Notes

- Your Supabase project is now configured
- The database schema will be created automatically when you run migrations
- All data will be stored in Supabase, completely separate from the original project
- You can access your database directly from the Supabase dashboard

## Supabase Features Available

1. **Database**: PostgreSQL database (already configured)
2. **Authentication**: Supabase Auth (can be integrated later)
3. **Storage**: File storage for documents (configured in env)
4. **Real-time**: Real-time subscriptions (available for use)
5. **Edge Functions**: Serverless functions (optional)

## Next Steps

1. Get your database password from Supabase dashboard
2. Update `.env.development` with the password
3. Run `npx prisma db push` to create the database schema
4. Start the backend server
5. Test the application

## Troubleshooting

If you encounter connection issues:
- Verify your database password is correct
- Check that your IP is allowed in Supabase (Settings → Database → Connection pooling)
- Ensure the DATABASE_URL format is correct
