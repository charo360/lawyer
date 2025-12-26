# 🔧 PostgreSQL Setup Guide

Your Prisma schema is too complex for SQLite (uses Decimal types, arrays, @db.Text, etc.). You need PostgreSQL.

## ✅ PostgreSQL is Already Running!

I can see PostgreSQL 17 is running on your system.

---

## 🔑 Find Your PostgreSQL Password

### **Option 1: Try Common Passwords**

Try these in order:
1. `postgres` (most common)
2. `admin`
3. `root`
4. Empty password (just press Enter)
5. The password you set during PostgreSQL installation

### **Option 2: Reset PostgreSQL Password**

If you don't remember the password, reset it:

**Steps:**

1. **Open Command Prompt as Administrator**

2. **Stop PostgreSQL service:**
```bash
net stop postgresql-x64-17
```

3. **Edit pg_hba.conf file:**
   - Location: `C:\Program Files\PostgreSQL\17\data\pg_hba.conf`
   - Find this line:
     ```
     host    all             all             127.0.0.1/32            scram-sha-256
     ```
   - Change to:
     ```
     host    all             all             127.0.0.1/32            trust
     ```
   - Save the file

4. **Start PostgreSQL service:**
```bash
net start postgresql-x64-17
```

5. **Connect and reset password:**
```bash
psql -U postgres
```

6. **In psql, run:**
```sql
ALTER USER postgres WITH PASSWORD 'newpassword';
\q
```

7. **Revert pg_hba.conf back to `scram-sha-256`**

8. **Restart PostgreSQL:**
```bash
net stop postgresql-x64-17
net start postgresql-x64-17
```

---

## 📝 Update .env File

Once you know your password, update the `.env` file:

```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/kesi_track"
```

Replace `YOUR_PASSWORD` with your actual PostgreSQL password.

---

## 🗄️ Create Database

After setting the password, create the database:

```bash
# Connect to PostgreSQL
psql -U postgres

# Create database
CREATE DATABASE kesi_track;

# Exit
\q
```

---

## 🚀 Run Migrations

```bash
npx prisma migrate dev --name init
```

---

## ✅ Start Backend

```bash
npm run start:dev
```

---

## 🆘 Quick Test

Test if your password works:

```bash
psql -U postgres -h localhost -d postgres
```

If it asks for a password and connects successfully, that's your password!

---

**Tell me your PostgreSQL password and I'll update the .env file for you!**

Or if you want to reset it, I can guide you through the steps above.
