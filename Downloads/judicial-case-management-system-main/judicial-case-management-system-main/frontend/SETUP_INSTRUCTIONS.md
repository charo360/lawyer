# 🚀 Frontend Setup Instructions

## Step-by-Step Setup

### 1. Navigate to Frontend Directory

```bash
cd c:\Users\sarch\Downloads\judicial-case-management-system-main\judicial-case-management-system-main\frontend
```

### 2. Install Dependencies

```bash
npm install
```

This will install all required packages:
- React, React Router, TypeScript
- TailwindCSS for styling
- Axios for API calls
- Socket.IO for real-time chat
- Lucide React for icons
- And more...

### 3. Create Environment File

```bash
copy .env.example .env
```

The `.env` file should contain:
```
REACT_APP_API_URL=http://localhost:3001/api/v1
REACT_APP_WS_URL=http://localhost:3001
```

### 4. Start Development Server

```bash
npm start
```

The app will automatically open at `http://localhost:3000`

## ✅ What You Can Do Now

### 1. Register a New Account
- Go to `http://localhost:3000/register`
- Fill in your details
- Click "Create Account"

### 2. Login
- Go to `http://localhost:3000/login`
- Enter your email and password
- Click "Sign In"

### 3. View Dashboard
- After login, you'll see the dashboard
- Click "Start New Consultation" to begin

### 4. Create Consultation
- Select legal issue type
- Enter title and description
- Click "Start Consultation"

## 🔧 Backend Must Be Running

**IMPORTANT**: Make sure your backend is running first!

In a separate terminal:
```bash
cd c:\Users\sarch\Downloads\judicial-case-management-system-main\judicial-case-management-system-main
yarn start:dev
```

Backend should be at: `http://localhost:3001`

## 📊 Current Features

### ✅ Working Now
- User registration
- User login
- Dashboard with consultation list
- Create new consultation modal
- Responsive design
- Protected routes

### ⏳ Coming Next
- **Consultation Chat Page** - Main chat interface with AI
- **Lawyers Page** - Browse and book lawyers
- **Document Upload** - Upload files in chat
- **Voice Recording** - Record voice messages
- **Document Preview** - View generated documents

## 🎨 UI Preview

### Login Page
- Clean, modern design
- Email and password fields
- Link to register

### Dashboard
- Header with user info
- "Start New Consultation" button
- List of consultations
- Status badges
- Click consultation to open chat

### New Consultation Modal
- Step 1: Select legal issue type
- Step 2: Enter title and description
- Creates consultation and opens chat

## 🐛 Troubleshooting

### Issue: "Cannot connect to backend"
**Solution**: Make sure backend is running on port 3001
```bash
cd .. && yarn start:dev
```

### Issue: "Port 3000 already in use"
**Solution**: Kill the process or use different port
```bash
npx kill-port 3000
# OR
set PORT=3001 && npm start
```

### Issue: "Module not found"
**Solution**: Reinstall dependencies
```bash
rm -rf node_modules
npm install
```

### Issue: TypeScript errors
**Solution**: These are expected until packages install. Restart VS Code TypeScript server:
- Press `Ctrl+Shift+P`
- Type "TypeScript: Restart TS Server"
- Press Enter

## 📱 Testing the Flow

### Complete User Journey

1. **Open frontend**: `http://localhost:3000`
2. **Register**: Create new account
3. **Login**: Sign in with credentials
4. **Dashboard**: See empty state
5. **New Consultation**: Click button
6. **Select Type**: Choose "Landlord/Tenant"
7. **Describe Issue**: Enter details
8. **Start**: Creates consultation
9. **Chat**: Opens chat interface (TO BE BUILT)

## 🎯 Next Development Steps

### Priority 1: Consultation Chat Page

Create `src/pages/ConsultationPage.tsx` with:
- Chat message list
- Message input
- Send button
- Voice record button
- Document upload button
- Case information header
- WebSocket integration

### Priority 2: Chat Components

Create in `src/components/chat/`:
- `ChatMessage.tsx` - Message bubble
- `ChatInput.tsx` - Input field with buttons
- `VoiceRecorder.tsx` - Voice recording
- `DocumentUpload.tsx` - File upload
- `CaseHeader.tsx` - Case info display

### Priority 3: Lawyers Page

Create `src/pages/LawyersPage.tsx` with:
- Lawyer list
- Filter options
- Lawyer cards
- Booking modal

## 📞 Quick Commands

```bash
# Install dependencies
npm install

# Start development
npm start

# Build for production
npm run build

# Run tests
npm test

# Format code
npm run format
```

## ✨ You're All Set!

The frontend is ready to run. Once you install dependencies and start the dev server, you'll have a working authentication system and dashboard.

The main chat interface (ConsultationPage) is the next priority to build!
