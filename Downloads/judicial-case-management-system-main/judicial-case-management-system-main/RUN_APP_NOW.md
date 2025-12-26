# 🚀 Run LawAssist Kenya - Step by Step

## ⚠️ Current Status

**Node.js Version Issue**: Your Node.js version (20.17.0) is slightly older than required (20.18.1+)

**Solution**: We're using `npm install --legacy-peer-deps` to bypass this.

---

## 📋 Steps to Run the App

### **Step 1: Install Backend Dependencies** (Currently Running)

```bash
cd c:\Users\sarch\Downloads\judicial-case-management-system-main\judicial-case-management-system-main
npm install --legacy-peer-deps
```

This is installing now and will take 3-5 minutes.

### **Step 2: Generate Prisma Client**

After dependencies install:
```bash
npx prisma generate
```

### **Step 3: Update app.module.ts**

Open `src/app.module.ts` and add `PublicPortalModule` to imports:

```typescript
import { PublicPortalModule } from './public-portal/public-portal.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 10,
      },
    ]),
    WinstonModule.forRoot(winstonConfig),
    DatabaseModule,
    AuthModule,
    UsersModule,
    CasesModule,
    DocumentsModule,
    QueueModule,
    LegalResearchModule,
    AiModule,
    CaseChatModule,
    MeetingTranscriptionModule,
    PublicPortalModule, // <-- ADD THIS LINE
  ],
  // ... rest of module
})
```

### **Step 4: Add Environment Variable**

Open `.env` file and add:
```
PUBLIC_JWT_SECRET=lawassist_kenya_public_portal_secret_key_2024_very_secure
```

### **Step 5: Start Backend**

```bash
npm run start:dev
```

Backend will run at: `http://localhost:3001`

### **Step 6: Install Frontend Dependencies**

Open a NEW terminal:
```bash
cd frontend
npm install
```

### **Step 7: Create Frontend .env**

```bash
cd frontend
copy .env.example .env
```

The `.env` should contain:
```
REACT_APP_API_URL=http://localhost:3001/api/v1
REACT_APP_WS_URL=http://localhost:3001
```

### **Step 8: Start Frontend**

```bash
npm start
```

Frontend will open at: `http://localhost:3000`

---

## ✅ What You'll See

### **1. Login/Register Page**
- Beautiful gradient background
- Email and password fields
- Link to register

### **2. Register New Account**
- First Name, Last Name
- Email, Phone (optional)
- Password
- Auto-login after registration

### **3. Dashboard**
- "Start New Consultation" button
- List of consultations (empty at first)
- User greeting in header

### **4. Create Consultation**
- Select legal issue type
- Enter title and description
- Creates consultation and opens chat

### **5. Chat Interface**
- Real-time AI responses
- Message bubbles (user & AI)
- Typing indicators
- "Connect Lawyer" button
- Quick actions (Upload, Generate, Meeting)

### **6. Lawyers Page**
- Browse available lawyers
- See ratings and specializations
- Book consultations

---

## 🐛 If Something Goes Wrong

### **Backend won't start**
```bash
# Check if dependencies installed
dir node_modules

# If empty, run:
npm install --legacy-peer-deps

# Generate Prisma client
npx prisma generate
```

### **Frontend won't start**
```bash
cd frontend
npm install
```

### **Port already in use**
```bash
# Kill process on port 3001 (backend)
npx kill-port 3001

# Kill process on port 3000 (frontend)
npx kill-port 3000
```

### **Database connection error**
- Check PostgreSQL is running
- Verify DATABASE_URL in .env

---

## 📊 Quick Test

Once both servers are running:

1. Open `http://localhost:3000`
2. Click "Sign up"
3. Register with any email/password
4. Click "Start New Consultation"
5. Select "Landlord/Tenant"
6. Enter: "My landlord won't return my deposit"
7. Watch AI respond in real-time!

---

## 🎯 Current Progress

✅ Backend code complete (48 files)  
✅ Frontend code complete (25 files)  
✅ Prisma schema fixed  
⏳ Installing dependencies (in progress)  
⏳ Need to start servers  
⏳ Need to test in browser  

---

**Once npm install finishes, follow the steps above to run the app!**
