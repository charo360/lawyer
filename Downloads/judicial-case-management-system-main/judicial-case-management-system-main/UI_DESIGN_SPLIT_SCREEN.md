# LawAssist Kenya - Split-Screen UI Design

## Overview
This document describes the improved split-screen interface where users interact with AI chat on one side while viewing case documents and lawyer consultations on the other side.

---

## Core UI Philosophy

**"Chat on the Left, Context on the Right"**
- Left Panel: AI Chat (always visible)
- Right Panel: Dynamic content (Documents, Case Building, Lawyer Selection)
- No separate dashboard - everything happens in one unified interface
- Seamless transitions between chat, documents, and consultations

---

## Main Interface Layout

### Full Screen Split View

```
┌─────────────────────────────────────────────────────────────────────────┐
│  LawAssist Kenya                    [Profile] [Settings] [Logout]       │
├──────────────────────────┬──────────────────────────────────────────────┤
│                          │                                              │
│   AI CHAT (Left 50%)     │   CONTEXT PANEL (Right 50%)                 │
│                          │                                              │
│  ┌────────────────────┐  │  ┌────────────────────────────────────────┐ │
│  │                    │  │  │                                        │ │
│  │  AI: Hi! I'm here │  │  │   [Case Documents] [Lawyers] [Case]   │ │
│  │  to help with your│  │  │                                        │ │
│  │  legal matter.    │  │  │   📄 Current Case: Contract Dispute   │ │
│  │  What brings you  │  │  │                                        │ │
│  │  here today?      │  │  │   Documents (3):                       │ │
│  │                    │  │  │   • Employment Contract.pdf            │ │
│  │  You: I need help │  │  │   • Email Evidence.pdf                 │ │
│  │  with a contract  │  │  │   • Draft Response (AI Generated)      │ │
│  │  dispute          │  │  │                                        │ │
│  │                    │  │  │   Case Summary:                        │ │
│  │  AI: I understand.│  │  │   Employment contract signed Jan 2024  │ │
│  │  Let me help you  │  │  │   Dispute over termination clause      │ │
│  │  build your case. │  │  │   Evidence: 2 documents uploaded       │ │
│  │                    │  │  │                                        │ │
│  │  Suggestions:     │  │  │   Next Steps:                          │ │
│  │  • Upload contract│  │  │   ✓ Contract uploaded                  │ │
│  │  • Connect with   │  │  │   ✓ Evidence collected                 │ │
│  │    lawyer 👨‍⚖️      │  │  │   ⏳ Draft response in progress       │ │
│  │                    │  │  │                                        │ │
│  └────────────────────┘  │  └────────────────────────────────────────┘ │
│                          │                                              │
│  [📎] [🎤] Type here...  │                                              │
│                          │                                              │
└──────────────────────────┴──────────────────────────────────────────────┘
```

---

## Right Panel States

### State 1: Case Building View (Default)

```
┌──────────────────────────────────────────────┐
│  [Case Documents] [Lawyers] [Case Summary]   │
├──────────────────────────────────────────────┤
│                                              │
│  📊 Case Progress: 65%                       │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  │
│                                              │
│  📄 Documents (3)                            │
│  ┌──────────────────────────────────────┐   │
│  │ 📑 Employment Contract.pdf           │   │
│  │    Uploaded: Jan 15, 2024            │   │
│  │    [View] [Analyze] [Share]          │   │
│  ├──────────────────────────────────────┤   │
│  │ 📧 Email Evidence.pdf                │   │
│  │    Uploaded: Jan 16, 2024            │   │
│  │    [View] [Analyze] [Share]          │   │
│  ├──────────────────────────────────────┤   │
│  │ ✨ Draft Response Letter (AI)        │   │
│  │    Generated: Just now               │   │
│  │    [View] [Edit] [Download]          │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  📝 Case Summary                             │
│  ┌──────────────────────────────────────┐   │
│  │ Type: Employment Dispute             │   │
│  │ Status: Building Case                │   │
│  │                                      │   │
│  │ Key Points:                          │   │
│  │ • Contract signed Jan 15, 2024       │   │
│  │ • Termination clause disputed        │   │
│  │ • Notice period: 30 days             │   │
│  │ • Seeking compensation               │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  🎯 Suggested Actions                        │
│  • Upload termination letter                │
│  • Review AI-generated response              │
│  • Connect with employment lawyer            │
│                                              │
└──────────────────────────────────────────────┘
```

### State 2: Lawyer Selection View (When "Connect with Lawyer" clicked)

```
┌──────────────────────────────────────────────┐
│  [← Back to Case] [Lawyers] [Availability]   │
├──────────────────────────────────────────────┤
│                                              │
│  👨‍⚖️ Available Lawyers                        │
│                                              │
│  Filters: [All] [Employment Law] [Rating]    │
│  Sort by: [Availability ▼]                   │
│                                              │
│  ┌──────────────────────────────────────┐   │
│  │ 👨‍⚖️ John Kamau                        │   │
│  │    Employment Law Specialist         │   │
│  │    ⭐ 4.9 (127 reviews)               │   │
│  │    💰 KES 5,000/hour                  │   │
│  │                                      │   │
│  │    📅 Next Available:                │   │
│  │    • Today, 2:00 PM                  │   │
│  │    • Today, 4:30 PM                  │   │
│  │    • Tomorrow, 10:00 AM              │   │
│  │                                      │   │
│  │    [View Profile] [Book Now]         │   │
│  ├──────────────────────────────────────┤   │
│  │ 👩‍⚖️ Mary Wanjiku                      │   │
│  │    Contract & Employment Law         │   │
│  │    ⭐ 4.8 (94 reviews)                │   │
│  │    💰 KES 4,500/hour                  │   │
│  │                                      │   │
│  │    📅 Next Available:                │   │
│  │    • Tomorrow, 9:00 AM               │   │
│  │    • Tomorrow, 2:00 PM               │   │
│  │                                      │   │
│  │    [View Profile] [Book Now]         │   │
│  ├──────────────────────────────────────┤   │
│  │ 👨‍⚖️ David Omondi                      │   │
│  │    Employment Disputes Expert        │   │
│  │    ⭐ 4.7 (156 reviews)               │   │
│  │    💰 KES 6,000/hour                  │   │
│  │                                      │   │
│  │    📅 Next Available:                │   │
│  │    • Friday, 11:00 AM                │   │
│  │    • Friday, 3:00 PM                 │   │
│  │                                      │   │
│  │    [View Profile] [Book Now]         │   │
│  └──────────────────────────────────────┘   │
│                                              │
└──────────────────────────────────────────────┘
```

### State 3: Lawyer Profile View (When "View Profile" clicked)

```
┌──────────────────────────────────────────────┐
│  [← Back to Lawyers]                         │
├──────────────────────────────────────────────┤
│                                              │
│  👨‍⚖️ John Kamau                              │
│  Employment Law Specialist                   │
│  ⭐ 4.9 (127 reviews) • 8 years experience   │
│                                              │
│  📍 Nairobi, Kenya                           │
│  📧 j.kamau@lawfirm.co.ke                    │
│  📞 +254 712 345 678                         │
│                                              │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  │
│                                              │
│  🎓 Qualifications                           │
│  • LLB, University of Nairobi (2015)        │
│  • Admitted to Kenya Bar (2016)             │
│  • Employment Law Certification (2018)      │
│                                              │
│  💼 Specializations                          │
│  • Employment Contracts                     │
│  • Wrongful Termination                     │
│  • Labor Disputes                           │
│  • Workplace Discrimination                 │
│                                              │
│  📊 Success Rate: 87%                        │
│  📈 Cases Handled: 340+                      │
│                                              │
│  💬 Recent Reviews                           │
│  ⭐⭐⭐⭐⭐ "Excellent lawyer, very helpful"   │
│  ⭐⭐⭐⭐⭐ "Won my employment case"           │
│  ⭐⭐⭐⭐☆ "Professional and knowledgeable"   │
│                                              │
│  💰 Rates                                    │
│  • Consultation: KES 5,000/hour             │
│  • Document Review: KES 3,000               │
│  • Court Representation: Custom quote       │
│                                              │
│  📅 Availability This Week                   │
│  Mon: 2:00 PM, 4:30 PM                      │
│  Tue: 10:00 AM, 3:00 PM                     │
│  Wed: Full day available                    │
│                                              │
│  [Book Consultation]                         │
│                                              │
└──────────────────────────────────────────────┘
```

### State 4: Booking Consultation (When "Book Now" clicked)

```
┌──────────────────────────────────────────────┐
│  [← Back] Book Consultation with John Kamau  │
├──────────────────────────────────────────────┤
│                                              │
│  Step 1: Select Service                      │
│  ┌──────────────────────────────────────┐   │
│  │ ○ Document Review (KES 3,000)        │   │
│  │ ● Legal Consultation (KES 5,000/hr)  │   │
│  │ ○ Court Representation (Custom)      │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  Step 2: Choose Date & Time                  │
│  ┌──────────────────────────────────────┐   │
│  │  📅 January 2024                     │   │
│  │  ┌─┬─┬─┬─┬─┬─┬─┐                     │   │
│  │  │M│T│W│T│F│S│S│                     │   │
│  │  ├─┼─┼─┼─┼─┼─┼─┤                     │   │
│  │  │15│16│17│18│19│20│21│              │   │
│  │  └─┴─┴─┴─┴─┴─┴─┘                     │   │
│  │                                      │   │
│  │  Selected: Jan 16, 2024              │   │
│  │                                      │   │
│  │  Available Times:                    │   │
│  │  ○ 10:00 AM - 11:00 AM               │   │
│  │  ● 2:00 PM - 3:00 PM  ✓              │   │
│  │  ○ 4:00 PM - 5:00 PM                 │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  Step 3: What to Share                       │
│  ┌──────────────────────────────────────┐   │
│  │ ☑ Full chat history                  │   │
│  │ ☑ All documents (3)                  │   │
│  │ ☐ Only AI-generated documents        │   │
│  │ ☐ Custom selection                   │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  📝 Additional Notes (Optional)              │
│  ┌──────────────────────────────────────┐   │
│  │ Please focus on the termination      │   │
│  │ clause in the contract...            │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  💰 Total: KES 5,000                         │
│                                              │
│  [Cancel] [Confirm Booking]                  │
│                                              │
└──────────────────────────────────────────────┘
```

### State 5: Document Viewer (When document clicked)

```
┌──────────────────────────────────────────────┐
│  [← Back to Case] Employment Contract.pdf    │
├──────────────────────────────────────────────┤
│                                              │
│  [Original] [AI Analysis] [Ask Questions]    │
│                                              │
│  ┌──────────────────────────────────────┐   │
│  │                                      │   │
│  │  EMPLOYMENT CONTRACT                 │   │
│  │                                      │   │
│  │  This agreement made on 15th         │   │
│  │  January 2024 between...             │   │
│  │                                      │   │
│  │  TERMS OF EMPLOYMENT                 │   │
│  │  1. Position: Senior Developer       │   │
│  │  2. Salary: KES 200,000/month        │   │
│  │  3. Notice Period: 30 days ← 🔍     │   │
│  │                                      │   │
│  │  TERMINATION CLAUSE                  │   │
│  │  Either party may terminate this     │   │
│  │  agreement by giving 30 days         │   │
│  │  written notice...                   │   │
│  │                                      │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  💡 AI Insights                              │
│  • Notice period is standard (30 days)      │
│  • Termination clause is enforceable        │
│  • No severance pay mentioned               │
│  • Consider negotiating exit terms          │
│                                              │
│  [Download] [Share with Lawyer] [Edit]       │
│                                              │
└──────────────────────────────────────────────┘
```

---

## Chat Panel Features

### AI Suggestions in Chat

The AI chat includes contextual suggestions that appear as interactive buttons:

```
┌────────────────────────────────────┐
│ AI: I've analyzed your contract.   │
│     Here's what I found...         │
│                                    │
│ Suggestions:                       │
│ ┌────────────────────────────────┐ │
│ │ 📄 View Contract Analysis      │ │
│ ├────────────────────────────────┤ │
│ │ ✍️ Generate Response Letter    │ │
│ ├────────────────────────────────┤ │
│ │ 👨‍⚖️ Connect with Lawyer        │ │
│ ├────────────────────────────────┤ │
│ │ 📤 Upload More Documents       │ │
│ └────────────────────────────────┘ │
└────────────────────────────────────┘
```

When user clicks "Connect with Lawyer", the right panel smoothly transitions to show available lawyers.

### Continuous Chat During Consultation Booking

The chat remains active on the left while booking consultation on the right:

```
┌──────────────────────┬──────────────────────────┐
│ AI: Great! I see     │  Booking with John Kamau │
│ you're booking with  │                          │
│ John Kamau. He's an  │  [Service Selection]     │
│ excellent choice for │  ● Legal Consultation    │
│ employment cases.    │                          │
│                      │  [Date & Time]           │
│ While you're         │  Jan 16, 2:00 PM         │
│ booking, would you   │                          │
│ like me to prepare   │  [What to Share]         │
│ a case summary for   │  ☑ Full chat history     │
│ the lawyer?          │  ☑ All documents         │
│                      │                          │
│ You: Yes, please     │  [Confirm Booking]       │
│                      │                          │
│ AI: I'll prepare a   │                          │
│ comprehensive        │                          │
│ summary now...       │                          │
└──────────────────────┴──────────────────────────┘
```

---

## Interaction Flows

### Flow 1: Login → Chat → Case Building

```
1. User logs in
   ↓
2. Immediately sees split screen:
   - Left: AI greeting in chat
   - Right: Empty case panel with "Start New Case" prompt
   ↓
3. User types in chat: "I need help with a contract"
   ↓
4. AI responds and asks questions
   Right panel updates: Shows "New Case: Contract" with progress
   ↓
5. User uploads document in chat
   ↓
6. Right panel updates: Shows uploaded document
   AI analyzes and responds in chat
   ↓
7. Case builds progressively as conversation continues
```

### Flow 2: Chat → Lawyer Connection

```
1. User chatting with AI about case
   ↓
2. AI suggests: "Would you like to connect with a lawyer?"
   OR User clicks suggestion button
   ↓
3. Right panel transitions to lawyer list
   Chat continues on left
   ↓
4. User browses lawyers on right
   Can still chat with AI on left
   ↓
5. User clicks "View Profile" on a lawyer
   Right panel shows lawyer details
   ↓
6. User clicks "Book Now"
   Right panel shows booking form
   ↓
7. AI assists in chat: "I can prepare a summary for the lawyer"
   ↓
8. User completes booking
   Right panel confirms booking
   Chat updates: "Your consultation is scheduled!"
```

### Flow 3: Document Review in Split Screen

```
1. User uploads document in chat
   ↓
2. AI: "I've received your document. Analyzing..."
   Right panel shows document preview
   ↓
3. User can:
   - Continue chatting on left
   - View document on right
   - Click "AI Analysis" tab to see insights
   ↓
4. User asks in chat: "What does clause 3 mean?"
   ↓
5. AI responds in chat with explanation
   Right panel highlights clause 3 in document
   ↓
6. User: "Can you draft a response?"
   ↓
7. AI generates document
   Right panel shows new AI-generated document
```

---

## Responsive Behavior

### Desktop (Wide Screen)
- 50/50 split between chat and context panel
- Both panels always visible
- Smooth transitions in right panel

### Tablet (Medium Screen)
- 40/60 split (chat smaller)
- Can collapse chat to focus on documents
- Swipe to switch between panels

### Mobile (Small Screen)
- Single panel view
- Bottom navigation to switch between:
  - Chat
  - Documents
  - Lawyers
- Chat icon shows unread AI messages
- Floating action button for quick lawyer access

---

## Visual Design Elements

### Color Coding

```
Chat Panel (Left):
- Background: Light gray (#F5F5F5)
- User messages: Blue (#2196F3)
- AI messages: White with subtle shadow
- Suggestions: Purple accent (#9C27B0)

Context Panel (Right):
- Background: White
- Headers: Dark gray (#333333)
- Active elements: Blue (#2196F3)
- Success states: Green (#4CAF50)
- Lawyer cards: White with border
```

### Typography

```
Chat:
- User messages: 14px, regular
- AI messages: 14px, regular
- Suggestions: 13px, medium

Context Panel:
- Headers: 18px, bold
- Body text: 14px, regular
- Lawyer names: 16px, semibold
- Metadata: 12px, regular
```

### Animations

```
Panel Transitions:
- Slide in from right (300ms ease-out)
- Fade between states (200ms)

Chat Messages:
- Fade in (150ms)
- Typing indicator: Pulse animation

Document Upload:
- Progress bar (linear)
- Success checkmark (bounce)
```

---

## Component Architecture

### Main Layout Component

```typescript
<SplitScreenLayout>
  <LeftPanel>
    <ChatInterface />
  </LeftPanel>
  
  <RightPanel>
    {rightPanelState === 'case' && <CaseBuildingView />}
    {rightPanelState === 'lawyers' && <LawyerListView />}
    {rightPanelState === 'profile' && <LawyerProfileView />}
    {rightPanelState === 'booking' && <BookingView />}
    {rightPanelState === 'document' && <DocumentViewer />}
  </RightPanel>
</SplitScreenLayout>
```

### State Management

```typescript
interface AppState {
  // Chat state
  currentCaseId: string;
  messages: Message[];
  isAiTyping: boolean;
  
  // Right panel state
  rightPanelState: 'case' | 'lawyers' | 'profile' | 'booking' | 'document';
  selectedLawyer: Lawyer | null;
  selectedDocument: Document | null;
  
  // Case state
  caseDocuments: Document[];
  caseProgress: number;
  caseSummary: CaseSummary;
}
```

---

## Key Advantages of This Design

### 1. Continuous Context
- Chat never disappears
- User can always ask AI questions
- No context switching between pages

### 2. Visual Case Building
- Users see their case build in real-time
- Documents appear as they're uploaded
- Progress is visible and motivating

### 3. Seamless Lawyer Integration
- No jarring transition to "consultation page"
- Lawyers appear in context panel
- Can continue chatting while browsing lawyers

### 4. Efficient Workflow
- Everything in one view
- No back-and-forth navigation
- Reduced cognitive load

### 5. AI Assistance Throughout
- AI helps during lawyer selection
- AI prepares materials for consultation
- AI remains available even after booking

---

## Implementation Priority

### Phase 1: Core Split Screen
1. Basic split layout
2. Chat on left
3. Case building on right
4. Document upload and display

### Phase 2: Lawyer Integration
1. Lawyer list in right panel
2. Profile view
3. Booking flow
4. Availability calendar

### Phase 3: Enhanced Features
1. Document viewer with AI analysis
2. Real-time case progress
3. Smart suggestions
4. Smooth animations

### Phase 4: Polish
1. Responsive design
2. Mobile optimization
3. Accessibility
4. Performance optimization

---

## Success Metrics

### User Engagement
- Time spent in chat
- Documents uploaded per session
- Lawyer consultations booked
- Case completion rate

### UX Metrics
- Time to first lawyer booking
- Number of panel switches
- User satisfaction scores
- Task completion rate

### Technical Metrics
- Page load time
- Chat response time
- Panel transition smoothness
- Mobile performance

---

## Conclusion

This split-screen design creates a unified, efficient workspace where users can:
- Chat with AI continuously
- Build their case visually
- Connect with lawyers seamlessly
- Never lose context

The design eliminates the traditional dashboard and replaces it with a dynamic, context-aware interface that adapts to user needs while keeping the AI chat always accessible.
