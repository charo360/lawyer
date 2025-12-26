# ⚡ LawAssist Kenya - Quick Start Guide

## 🚀 **Get Running in 5 Minutes**

### **Prerequisites**
- Node.js 18+ installed
- PostgreSQL installed
- Yarn installed (`npm install -g yarn`)
- Git installed

---

## 📦 **Step 1: Backend Setup (2 minutes)**

```bash
# Navigate to project root
cd c:\Users\sarch\Downloads\judicial-case-management-system-main\judicial-case-management-system-main

# Install dependencies (if not done)
yarn install

# Generate Prisma client
npx prisma generate

# Run database migration
npx prisma migrate dev --name add_public_portal

# Add environment variable
# Open .env and add:
# PUBLIC_JWT_SECRET=your_secure_secret_here_at_least_32_characters_long

# Update app.module.ts
# Add this line to imports array:
# PublicPortalModule,
```

**Edit `src/app.module.ts`:**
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
    PublicPortalModule, // ADD THIS LINE
  ],
  // ... rest of the module
})
```

```bash
# Start backend
yarn start:dev
```

Backend will run at `http://localhost:3001`

---

## 🎨 **Step 2: Frontend Setup (2 minutes)**

```bash
# Navigate to frontend folder
cd frontend

# Install dependencies
npm install

# Create environment file
copy .env.example .env

# .env should contain:
# REACT_APP_API_URL=http://localhost:3001/api/v1
# REACT_APP_WS_URL=http://localhost:3001

# Start frontend
npm start
```

Frontend will open at `http://localhost:3000`

---

## ✅ **Step 3: Test (1 minute)**

### **Register & Login**

1. Open `http://localhost:3000/register`
2. Fill in:
   - First Name: John
   - Last Name: Doe
   - Email: john@example.com
   - Password: Test123!
3. Click "Create Account"
4. You'll be auto-logged in and redirected to dashboard

### **Create Consultation**

1. Click "Start New Consultation"
2. Select "Landlord/Tenant"
3. Enter:
   - Title: "Landlord not returning deposit"
   - Description: "My landlord is refusing to return my security deposit after I moved out. What can I do?"
4. Click "Start Consultation"

### **Chat with AI**

1. Type: "My landlord owes me KSh 30,000"
2. Press Enter
3. Watch AI typing indicator
4. Receive AI response with legal advice

### **Browse Lawyers**

1. Click "Connect Lawyer" button
2. Browse available lawyers (may be empty initially)
3. Test booking flow

---

## 🎯 **Common Commands**

### **Backend**
```bash
# Start development
yarn start:dev

# Build for production
yarn build

# Run production
yarn start:prod

# View logs
yarn start:dev | grep "Public"

# Database commands
npx prisma studio        # Open database GUI
npx prisma generate      # Regenerate Prisma client
npx prisma migrate dev   # Create new migration
```

### **Frontend**
```bash
# Start development
npm start

# Build for production
npm run build

# Run tests
npm test

# Check for errors
npm run type-check
```

---

## 🐛 **Troubleshooting**

### **Backend won't start**

**Error**: "Cannot find module '@nestjs/common'"
```bash
yarn install
```

**Error**: "Prisma Client not generated"
```bash
npx prisma generate
```

**Error**: "Database connection failed"
```bash
# Check PostgreSQL is running
# Verify DATABASE_URL in .env
```

### **Frontend won't start**

**Error**: "Cannot find module 'react'"
```bash
cd frontend
npm install
```

**Error**: "Port 3000 already in use"
```bash
npx kill-port 3000
# Or set PORT=3001 && npm start
```

**Error**: "Cannot connect to backend"
```bash
# Make sure backend is running on port 3001
# Check .env has correct REACT_APP_API_URL
```

### **WebSocket not connecting**

1. Check backend is running
2. Verify `REACT_APP_WS_URL` in frontend `.env`
3. Check browser console for errors
4. Try refreshing the page

---

## 📊 **Verify Everything Works**

### **Backend Health Check**
```bash
curl http://localhost:3001/api/v1/health
# Should return: OK
```

### **API Test**
```bash
# Register user
curl -X POST http://localhost:3001/api/v1/public/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.com","password":"Test123!","firstName":"Test","lastName":"User"}'

# Should return user object with token
```

### **Frontend Test**
1. Open `http://localhost:3000`
2. Should see login page
3. Register and login should work
4. Dashboard should load
5. Create consultation should work
6. Chat should send and receive messages

---

## 🎓 **Next Steps**

### **Explore the Code**
- Backend: `src/public-portal/`
- Frontend: `frontend/src/pages/`
- Database: `prisma/schema.prisma`

### **Read Documentation**
- `PROJECT_COMPLETE.md` - Complete overview
- `DEPLOYMENT_GUIDE.md` - Production deployment
- `UNIFIED_FRONTEND_SPEC.md` - Frontend design
- `FINAL_IMPLEMENTATION_GUIDE.md` - Technical details

### **Customize**
- Update branding and colors
- Add your logo
- Customize AI prompts
- Add more legal issue types
- Configure email service

---

## 📞 **Quick Reference**

### **URLs**
- Backend API: `http://localhost:3001/api/v1`
- Frontend: `http://localhost:3000`
- Database GUI: `npx prisma studio` → `http://localhost:5555`

### **Credentials**
- Use any email/password for testing
- Email verification is optional in development

### **Important Files**
- Backend config: `.env`
- Frontend config: `frontend/.env`
- Database schema: `prisma/schema.prisma`
- App module: `src/app.module.ts`

---

## ✨ **You're All Set!**

**Backend**: ✅ Running on port 3001  
**Frontend**: ✅ Running on port 3000  
**Database**: ✅ Connected and migrated  
**WebSocket**: ✅ Real-time chat working  

**Start building amazing legal tech! 🚀**

---

## 🆘 **Need Help?**

1. Check error logs in terminal
2. Read documentation files
3. Check browser console (F12)
4. Verify all environment variables
5. Restart both servers

**Most common fix**: Restart backend and frontend servers!
