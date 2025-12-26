# LawAssist Kenya - Frontend Interface Specification

## 🎨 Design Philosophy: Doctronic-Style Interface

Clean, modern, chat-first interface with seamless transitions between AI consultation, document generation, and lawyer connection.

---

## 📱 Main Interface Layout

### **Primary View: Chat Interface (Full Screen)**

```
┌─────────────────────────────────────────────────────────────┐
│  [Logo] LawAssist Kenya              [Profile] [Notifications]│
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │                   CHAT AREA                          │   │
│  │                                                       │   │
│  │  AI: Hello! I'm your legal assistant. How can I     │   │
│  │      help you today?                                 │   │
│  │                                                       │   │
│  │  You: I need help with a landlord dispute...        │   │
│  │                                                       │   │
│  │  AI: I understand. Let me ask you a few questions   │   │
│  │      to better understand your situation...          │   │
│  │                                                       │   │
│  │      [Suggested Questions]                           │   │
│  │      • When did the dispute start?                   │   │
│  │      • Do you have a written lease agreement?        │   │
│  │      • Have you tried to resolve this directly?      │   │
│  │                                                       │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ Type your message...                    [🎤] [📎]    │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  [📄 Generate Document] [👨‍⚖️ Connect with Lawyer] [📊 Analysis]│
└─────────────────────────────────────────────────────────────┘
```

---

## 🔄 Split-Screen View (Document Generated)

When a document is generated, the screen automatically splits:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  [Logo] LawAssist Kenya                          [Profile] [Notifications]  │
├─────────────────────────────────┬───────────────────────────────────────────┤
│                                 │                                           │
│     CHAT AREA (50%)            │      DOCUMENT PREVIEW (50%)              │
│                                 │                                           │
│  AI: I've generated a demand   │  ┌─────────────────────────────────┐    │
│      letter for you. Review    │  │ DEMAND LETTER                    │    │
│      it on the right.          │  │                                  │    │
│                                 │  │ TO: [Landlord Name]              │    │
│  You: This looks good!         │  │ FROM: [Your Name]                │    │
│                                 │  │                                  │    │
│  AI: Would you like to:        │  │ RE: Breach of Lease Agreement    │    │
│      • Send to lawyer review   │  │                                  │    │
│      • Download PDF            │  │ Dear Sir/Madam,                  │    │
│      • Make changes            │  │                                  │    │
│                                 │  │ This letter serves as formal...  │    │
│  [Type message...]  [🎤] [📎]  │  │                                  │    │
│                                 │  └─────────────────────────────────┘    │
│                                 │                                           │
│                                 │  [✏️ Edit] [📥 Download] [👨‍⚖️ Send to Lawyer]│
└─────────────────────────────────┴───────────────────────────────────────────┘
```

---

## 👨‍⚖️ Lawyer Connection Panel (Slide-in)

When user clicks "Connect with Lawyer":

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  [Logo] LawAssist Kenya                          [Profile] [Notifications]  │
├─────────────────────────────────┬───────────────────────────────────────────┤
│                                 │                                           │
│     CHAT AREA (50%)            │      AVAILABLE LAWYERS (50%)             │
│                                 │                                           │
│  AI: I can connect you with    │  🔍 Search: [Family Law ▼] [Location ▼]  │
│      a qualified lawyer.       │                                           │
│      Browse available lawyers  │  ┌─────────────────────────────────┐    │
│      on the right.             │  │ 👨‍⚖️ Adv. Jane Mwangi           │    │
│                                 │  │ ⭐⭐⭐⭐⭐ 4.9 (127 reviews)      │    │
│  [Type message...]  [🎤] [📎]  │  │ 📍 Nairobi | 💼 15 years exp    │    │
│                                 │  │ 💰 KSh 5,000/hr                 │    │
│                                 │  │ Specialization: Family Law,     │    │
│                                 │  │ Property Disputes               │    │
│                                 │  │ ⏱️ Responds in ~2 hours         │    │
│                                 │  │                                  │    │
│                                 │  │ [View Profile] [Book Now]       │    │
│                                 │  └─────────────────────────────────┘    │
│                                 │                                           │
│                                 │  ┌─────────────────────────────────┐    │
│                                 │  │ 👨‍⚖️ Adv. Peter Ochieng         │    │
│                                 │  │ ⭐⭐⭐⭐ 4.7 (89 reviews)        │    │
│                                 │  │ 📍 Mombasa | 💼 10 years exp    │    │
│                                 │  │ 💰 KSh 4,000/hr                 │    │
│                                 │  │ [View Profile] [Book Now]       │    │
│                                 │  └─────────────────────────────────┘    │
└─────────────────────────────────┴───────────────────────────────────────────┘
```

---

## 💬 Lawyer Chat Interface

After booking a lawyer, direct messaging:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  [Logo] LawAssist Kenya                          [Profile] [Notifications]  │
├─────────────────────────────────────────────────────────────────────────────┤
│  ← Back to Consultations                                                    │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  Chat with Adv. Jane Mwangi                                    [Video Call] │
│  ⚫ Online                                                                   │
│                                                                              │
│  ┌────────────────────────────────────────────────────────────────────┐   │
│  │                                                                      │   │
│  │  Adv. Jane: I've reviewed your demand letter. It looks good but    │   │
│  │             I suggest adding a specific deadline for response.      │   │
│  │                                                          3:45 PM     │   │
│  │                                                                      │   │
│  │                                          You: Thank you! How long   │   │
│  │                                               should I give them?   │   │
│  │                                                          3:47 PM     │   │
│  │                                                                      │   │
│  │  Adv. Jane: 14 days is standard for this type of notice.           │   │
│  │                                                          3:48 PM     │   │
│  │                                                                      │   │
│  │             [📄 Revised_Demand_Letter.pdf]                          │   │
│  │             I've updated the document for you.                      │   │
│  │                                                          3:50 PM     │   │
│  │                                                                      │   │
│  └────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│  ┌────────────────────────────────────────────────────────────────────┐   │
│  │ Type your message...                              [📎] [Send]       │   │
│  └────────────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 🎯 Key Features & Interactions

### **1. Chat Interface**
- **Real-time typing indicators** (AI is typing...)
- **Voice input button** (🎤) - Click to record, transcribes automatically
- **File attachment** (📎) - Upload documents for AI analysis
- **Suggested questions** - AI suggests follow-up questions
- **Message history** - Scroll to see full conversation
- **Auto-scroll** - Scrolls to latest message

### **2. Document Generation**
- **Automatic split-screen** when document generated
- **Live preview** with proper formatting
- **Edit mode** - Click to edit document inline
- **Download options** - PDF, DOCX, TXT
- **Send to lawyer** - One-click to request review
- **Version history** - Track document revisions

### **3. Lawyer Connection**
- **Smart filtering** - By specialization, location, price, rating
- **Lawyer profiles** - Full bio, experience, reviews, availability
- **Real-time availability** - See who's online now
- **Booking system** - Schedule consultations or instant chat
- **Rating system** - User reviews and ratings
- **Price transparency** - Clear hourly rates

### **4. Voice Features**
- **Voice recording** - Click and hold to record
- **Auto-transcription** - Converts speech to text instantly
- **Playback** - Listen to your recordings
- **Voice messages** - Send voice notes to lawyers

### **5. Notifications**
- **Real-time alerts** - New messages, lawyer responses
- **Document ready** - When AI finishes generating
- **Lawyer assigned** - When lawyer accepts your case
- **Booking confirmations** - Scheduled consultations

---

## 📊 Additional Screens

### **Dashboard (Home)**
```
┌─────────────────────────────────────────────────────────────┐
│  Welcome back, John!                                         │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  Your Consultations                                          │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ 🟢 Active: Landlord Dispute                         │   │
│  │    Last message: 2 hours ago                        │   │
│  │    [Continue Chat]                                  │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ 🟡 Awaiting Lawyer: Employment Issue                │   │
│  │    Waiting for lawyer assignment                    │   │
│  │    [View Details]                                   │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  Your Documents                                              │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ 📄 Demand Letter - Reviewed by Adv. Mwangi         │   │
│  │ 📄 Employment Contract Review - Draft               │   │
│  │ 📄 Court Petition - In Progress                     │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  [➕ Start New Consultation]                                 │
└─────────────────────────────────────────────────────────────┘
```

### **New Consultation Flow**
```
Step 1: What's your legal issue?
┌─────────────────────────────────────────────────────────────┐
│  Select the type of legal issue:                            │
│                                                               │
│  [🏠 Landlord/Tenant]  [👨‍👩‍👧 Family Law]  [💼 Employment]     │
│  [🏢 Business]         [⚖️ Criminal]      [📜 Contracts]     │
│  [🏛️ Property]         [💰 Debt]          [Other]            │
└─────────────────────────────────────────────────────────────┘

Step 2: Describe your situation
┌─────────────────────────────────────────────────────────────┐
│  Tell us about your legal issue:                            │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ Type here or use voice...                           │   │
│  │                                                       │   │
│  │                                                       │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  [🎤 Use Voice] [📎 Upload Documents]                       │
│                                                               │
│  [Start Consultation]                                        │
└─────────────────────────────────────────────────────────────┘
```

---

## 🎨 Design System

### **Colors**
- **Primary**: #2563EB (Blue) - Actions, links
- **Success**: #10B981 (Green) - Completed, online status
- **Warning**: #F59E0B (Amber) - Pending, awaiting
- **Danger**: #EF4444 (Red) - Urgent, errors
- **Neutral**: #6B7280 (Gray) - Text, borders
- **Background**: #F9FAFB (Light gray)
- **Surface**: #FFFFFF (White)

### **Typography**
- **Headings**: Inter, Bold, 24-32px
- **Body**: Inter, Regular, 16px
- **Small**: Inter, Regular, 14px
- **Lawyer names**: Inter, Semibold, 18px

### **Components**
- **Buttons**: Rounded (8px), Shadow on hover
- **Cards**: Rounded (12px), Subtle shadow
- **Inputs**: Rounded (8px), Border on focus
- **Chat bubbles**: Rounded (16px), Different colors for user/AI

### **Spacing**
- **Section padding**: 24px
- **Card padding**: 16px
- **Button padding**: 12px 24px
- **Gap between elements**: 16px

---

## 📱 Responsive Design

### **Desktop (1200px+)**
- Full split-screen for chat + document/lawyers
- Sidebar for navigation
- 3-column layout for lawyer browsing

### **Tablet (768px - 1199px)**
- Stacked layout (chat above, document/lawyers below)
- Collapsible sidebar
- 2-column layout for lawyer browsing

### **Mobile (< 768px)**
- Single column layout
- Bottom navigation bar
- Full-screen chat
- Swipe to switch between chat/document/lawyers
- Floating action button for new consultation

---

## 🔔 Real-time Features (WebSocket)

### **Events to Handle**
1. **new_message** - New message in chat
2. **ai_typing** - AI is generating response
3. **user_typing** - User is typing (for lawyer chat)
4. **document_generated** - Document ready
5. **lawyer_assigned** - Lawyer accepted case
6. **lawyer_online** - Lawyer came online
7. **lawyer_offline** - Lawyer went offline
8. **analysis_complete** - Case analysis ready

### **Connection Flow**
```javascript
// Connect to WebSocket
const socket = io('http://localhost:3001/public/consultations');

// Join consultation room
socket.emit('join_consultation', {
  consultationId: 'xxx',
  userId: 'yyy'
});

// Listen for AI responses
socket.on('new_message', (data) => {
  // Update chat UI
});

// Send message
socket.emit('send_message', {
  consultationId: 'xxx',
  userId: 'yyy',
  content: 'My message'
});
```

---

## 🎬 User Flow Examples

### **Flow 1: New User - Complete Journey**
1. **Landing page** → Click "Get Legal Help"
2. **Sign up** → Email, password, name
3. **Select issue type** → "Landlord/Tenant"
4. **Describe issue** → Type or voice
5. **Chat with AI** → Answer questions, get guidance
6. **Request document** → "Generate demand letter"
7. **Review document** → Split-screen view
8. **Request lawyer review** → Click "Send to Lawyer"
9. **Browse lawyers** → Filter by specialization
10. **Book lawyer** → Select and book
11. **Chat with lawyer** → Direct messaging
12. **Receive reviewed document** → Download final version

### **Flow 2: Returning User - Quick Consultation**
1. **Dashboard** → See active consultations
2. **Continue chat** → Resume conversation
3. **Upload new document** → Attach file
4. **AI analyzes** → Get instant feedback
5. **Generate updated document** → One click
6. **Download** → PDF ready

### **Flow 3: Voice-First User**
1. **Start consultation** → Click voice button
2. **Speak issue** → AI transcribes in real-time
3. **AI responds** → Text response
4. **Continue with voice** → Entire conversation via voice
5. **Document generated** → Review on screen
6. **Send to lawyer** → Voice command or click

---

## 🛠️ Technical Implementation

### **Frontend Stack Recommendation**
- **Framework**: React 18+ with TypeScript
- **Styling**: TailwindCSS
- **UI Components**: shadcn/ui or Radix UI
- **State Management**: Zustand or Redux Toolkit
- **WebSocket**: Socket.IO Client
- **HTTP Client**: Axios
- **Forms**: React Hook Form + Zod validation
- **Document Viewer**: react-pdf or PDF.js
- **Voice Recording**: react-media-recorder
- **Rich Text Editor**: Tiptap or Lexical

### **Key Libraries**
```json
{
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "typescript": "^5.0.0",
    "tailwindcss": "^3.3.0",
    "@radix-ui/react-*": "latest",
    "socket.io-client": "^4.6.0",
    "axios": "^1.6.0",
    "react-hook-form": "^7.49.0",
    "zod": "^3.22.0",
    "zustand": "^4.4.0",
    "react-pdf": "^7.5.0",
    "react-media-recorder": "^1.6.0",
    "@tiptap/react": "^2.1.0",
    "lucide-react": "^0.300.0"
  }
}
```

### **Folder Structure**
```
src/
├── components/
│   ├── chat/
│   │   ├── ChatInterface.tsx
│   │   ├── MessageBubble.tsx
│   │   ├── VoiceRecorder.tsx
│   │   └── SuggestedQuestions.tsx
│   ├── document/
│   │   ├── DocumentPreview.tsx
│   │   ├── DocumentEditor.tsx
│   │   └── DocumentActions.tsx
│   ├── lawyer/
│   │   ├── LawyerList.tsx
│   │   ├── LawyerCard.tsx
│   │   ├── LawyerProfile.tsx
│   │   └── BookingForm.tsx
│   └── layout/
│       ├── Header.tsx
│       ├── Sidebar.tsx
│       └── SplitView.tsx
├── pages/
│   ├── Dashboard.tsx
│   ├── Consultation.tsx
│   ├── LawyerChat.tsx
│   └── Profile.tsx
├── hooks/
│   ├── useWebSocket.ts
│   ├── useConsultation.ts
│   └── useVoiceRecorder.ts
├── services/
│   ├── api.ts
│   ├── websocket.ts
│   └── auth.ts
└── store/
    ├── consultationStore.ts
    └── authStore.ts
```

---

## 🎯 Success Metrics

### **User Experience**
- Time to first AI response: < 2 seconds
- Document generation time: < 10 seconds
- Lawyer response time: < 2 hours average
- User satisfaction: > 4.5/5 stars

### **Technical Performance**
- Page load time: < 1.5 seconds
- WebSocket latency: < 100ms
- Mobile responsiveness: 100% score
- Accessibility: WCAG 2.1 AA compliant

---

## 🚀 Implementation Phases

### **Phase 1: Core Chat (Week 1-2)**
- Basic chat interface
- AI message integration
- Voice recording
- File upload

### **Phase 2: Document Features (Week 3-4)**
- Split-screen layout
- Document preview
- Edit functionality
- Download options

### **Phase 3: Lawyer Integration (Week 5-6)**
- Lawyer listing
- Profile pages
- Booking system
- Lawyer chat

### **Phase 4: Polish & Testing (Week 7-8)**
- Responsive design
- Performance optimization
- User testing
- Bug fixes

---

**This interface will provide a seamless, modern experience similar to Doctronic, tailored specifically for Kenyan legal services!**
