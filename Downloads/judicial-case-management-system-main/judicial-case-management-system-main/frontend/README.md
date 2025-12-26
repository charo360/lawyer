# LawAssist Kenya - Frontend

React + TypeScript frontend for the LawAssist Kenya legal assistant platform.

## 🚀 Quick Start

### 1. Install Dependencies

```bash
cd frontend
npm install
```

### 2. Configure Environment

Create a `.env` file:

```bash
cp .env.example .env
```

Edit `.env` and set your backend URL:
```
REACT_APP_API_URL=http://localhost:3001/api/v1
REACT_APP_WS_URL=http://localhost:3001
```

### 3. Start Development Server

```bash
npm start
```

The app will open at `http://localhost:3000`

## 📁 Project Structure

```
frontend/
├── public/              # Static files
├── src/
│   ├── components/      # Reusable components (TO BE ADDED)
│   ├── contexts/        # React contexts (Auth)
│   ├── hooks/           # Custom hooks
│   ├── lib/             # Utilities (API, WebSocket)
│   ├── pages/           # Page components
│   │   ├── LoginPage.tsx
│   │   ├── RegisterPage.tsx
│   │   ├── DashboardPage.tsx
│   │   ├── ConsultationPage.tsx (TO BE ADDED)
│   │   └── LawyersPage.tsx (TO BE ADDED)
│   ├── App.tsx          # Main app component
│   ├── index.tsx        # Entry point
│   └── index.css        # Global styles
└── package.json
```

## ✅ What's Implemented

### Core Infrastructure
- ✅ React 18 + TypeScript
- ✅ React Router for navigation
- ✅ TailwindCSS for styling
- ✅ Axios for API calls
- ✅ Socket.IO for WebSocket
- ✅ Zustand for state management

### Pages
- ✅ Login Page - User authentication
- ✅ Register Page - New user signup
- ✅ Dashboard Page - Consultation list & creation
- ⏳ Consultation Page - Chat interface (NEXT)
- ⏳ Lawyers Page - Browse and book lawyers (NEXT)

### Features
- ✅ Authentication flow
- ✅ Protected routes
- ✅ API integration
- ✅ WebSocket setup
- ✅ Responsive design
- ✅ Form validation

## 🔨 Next Steps

### 1. Create Consultation Page (Chat Interface)

This is the main page where users interact with the AI. It needs:
- Chat message display
- Message input with voice support
- Document upload
- Case information display
- Lawyer connection button
- Split-screen document preview

### 2. Create Lawyers Page

Browse and book lawyers:
- Lawyer cards with ratings
- Filter by specialization
- Booking modal
- Lawyer profiles

### 3. Add Missing Components

Create reusable components in `src/components/`:
- `ChatMessage.tsx` - Individual message bubble
- `DocumentPreview.tsx` - Document viewer
- `VoiceRecorder.tsx` - Voice recording
- `LawyerCard.tsx` - Lawyer display card
- `CaseHeader.tsx` - Case information header

## 🎨 Design System

### Colors
- **Primary**: Blue (#2563eb)
- **Success**: Green (#10B981)
- **Warning**: Amber (#F59E0B)
- **Danger**: Red (#EF4444)

### Typography
- **Headings**: Bold, 24-32px
- **Body**: Regular, 16px
- **Small**: Regular, 14px

## 📡 API Integration

### Authentication
```typescript
import api from './lib/api';

// Login
const response = await api.post('/public/auth/login', { email, password });

// Register
const response = await api.post('/public/auth/register', userData);
```

### Consultations
```typescript
// Create consultation
const response = await api.post('/public/consultations', {
  legalIssueType: 'LANDLORD_TENANT',
  title: 'Issue title',
  initialMessage: 'Description...'
});

// Get consultations
const response = await api.get('/public/consultations');
```

### WebSocket
```typescript
import wsService from './lib/websocket';

// Connect
const socket = wsService.connect(consultationId, userId);

// Listen for messages
wsService.onNewMessage((data) => {
  console.log('New message:', data);
});

// Send message
wsService.sendMessage(consultationId, userId, 'Hello!');
```

## 🧪 Testing

```bash
npm test
```

## 🏗️ Build for Production

```bash
npm run build
```

This creates an optimized build in the `build/` folder.

## 📦 Dependencies

### Core
- `react` - UI library
- `react-dom` - React DOM renderer
- `react-router-dom` - Routing
- `typescript` - Type safety

### UI
- `tailwindcss` - Utility-first CSS
- `lucide-react` - Icons
- `@radix-ui/*` - Accessible components

### Data & State
- `axios` - HTTP client
- `socket.io-client` - WebSocket
- `zustand` - State management
- `react-hook-form` - Form handling
- `zod` - Schema validation

### Utilities
- `date-fns` - Date formatting
- `clsx` - Class name utility
- `react-dropzone` - File upload

## 🔧 Configuration Files

- `package.json` - Dependencies and scripts
- `tsconfig.json` - TypeScript configuration
- `tailwind.config.js` - TailwindCSS configuration
- `postcss.config.js` - PostCSS configuration

## 🚨 Troubleshooting

### Port Already in Use
```bash
# Kill process on port 3000
npx kill-port 3000
```

### Module Not Found
```bash
# Clear cache and reinstall
rm -rf node_modules package-lock.json
npm install
```

### TypeScript Errors
```bash
# Restart TypeScript server in VS Code
Ctrl+Shift+P -> "TypeScript: Restart TS Server"
```

## 📝 Development Workflow

1. **Start backend**: `cd .. && yarn start:dev`
2. **Start frontend**: `cd frontend && npm start`
3. **Make changes**: Edit files in `src/`
4. **Test**: Open `http://localhost:3000`
5. **Build**: `npm run build` when ready

## 🎯 Current Status

- **Backend**: ✅ 100% Complete
- **Frontend Core**: ✅ 70% Complete
- **Consultation Page**: ⏳ Next priority
- **Lawyers Page**: ⏳ After consultation
- **Testing**: ⏳ Final phase

## 📞 Support

For issues or questions, check:
- Backend API: `http://localhost:3001/api/v1`
- Frontend: `http://localhost:3000`
- WebSocket: `ws://localhost:3001/public/consultations`
