# LawAssist Kenya - Platform Design Document

## Vision
A chat-first AI-powered legal assistance platform where clients interact primarily through conversational AI to build cases, create legal documents, and understand legal matters. Lawyer consultations are integrated seamlessly when professional assistance is needed.

## Core Philosophy
**"Chat First, Consult When Needed"**
- Primary interface: AI Chat
- Dashboard: Consultation management only
- Everything happens in the chat until professional assistance is required

---

## Platform Architecture

### 1. AI Chat Interface (Primary Interface)

#### Purpose
The chat is the central hub where users:
- Build complete legal cases through conversation
- Create and edit legal documents
- Upload and analyze documents
- Get legal guidance and explanations
- Prepare for lawyer consultations

#### Key Features

##### A. Intelligent Case Building
- **Conversational Case Creation**: AI asks relevant questions to build a complete case
- **Context-Aware Questioning**: AI adapts questions based on case type and user responses
- **Document Generation**: Automatically creates legal documents from chat conversation
- **Multi-Document Support**: Users can upload various document types (PDF, DOCX, images, etc.)

##### B. Document Understanding
- **Document Analysis**: AI extracts key information from uploaded documents
- **Legal Interpretation**: Explains legal terms and implications
- **Document Comparison**: Compares multiple documents and highlights differences
- **Evidence Organization**: Categorizes and organizes uploaded evidence

##### C. Case Management in Chat
- **Case History**: Each chat represents a complete case with full history
- **Document Library**: All uploaded documents accessible within the chat
- **Progress Tracking**: AI tracks case completion status
- **Revision Control**: Users can revise documents through conversation

---

### 2. Consultation System (Secondary Interface)

#### When Users Need Consultation
Users access consultation when:
- AI cannot provide certified legal advice
- Complex legal matters require professional review
- Court representation is needed
- User wants human verification of AI-generated documents

#### Consultation Flow

##### Step 1: Trigger Consultation
```
User clicks "Consult with Lawyer" button in chat
↓
System presents consultation options
```

##### Step 2: Service Selection
User chooses from:
- **Document Review**: Lawyer reviews AI-generated documents
- **Legal Advice**: Professional consultation on case strategy
- **Court Representation**: Full legal representation
- **Case Review**: Comprehensive case analysis
- **Custom Service**: User-defined consultation needs

##### Step 3: Lawyer Selection
- **Browse Lawyers**: View lawyer profiles with specializations
- **Filter Options**: By specialization, rating, availability, price
- **Lawyer Details**: Experience, success rate, reviews, hourly rate
- **Instant Booking**: Select date/time for consultation

##### Step 4: Access Control
User decides what to share:
- **Full Chat Access**: Lawyer sees entire conversation history
- **Specific Documents**: Share selected documents only
- **AI-Generated Documents**: Share final documents created by AI
- **Custom Selection**: Mix of chat history and documents

---

### 3. Dashboard (Management Interface)

#### Purpose
Minimal dashboard focused solely on consultation management

#### Features
- **Active Consultations**: List of ongoing lawyer consultations
- **Scheduled Consultations**: Upcoming appointments
- **Consultation History**: Past consultations with outcomes
- **Payment Status**: Billing and payment tracking
- **Lawyer Communications**: Messages from lawyers

**Note**: No case creation or document editing in dashboard - everything stays in chat

---

## User Flows

### Flow 1: New User - Building First Case

```
1. User lands on platform → Greeted by AI chat
2. AI: "Hi! I'm here to help with your legal matter. What brings you here today?"
3. User describes their issue
4. AI asks targeted questions based on case type
5. User uploads relevant documents (contracts, evidence, etc.)
6. AI analyzes documents and asks clarifying questions
7. AI generates draft legal documents
8. User reviews and requests revisions through chat
9. AI refines documents based on feedback
10. Case is complete OR User needs lawyer consultation
```

### Flow 2: Requesting Lawyer Consultation

```
1. User clicks "Consult with Lawyer" in chat
2. System shows consultation service options
3. User selects service type (e.g., "Document Review")
4. System displays available lawyers with filters
5. User selects lawyer and books time slot
6. User chooses what to share:
   - Option A: Full chat history + all documents
   - Option B: Only AI-generated final documents
   - Option C: Selected documents + partial chat
7. Lawyer receives access to shared materials
8. Consultation happens (video call/in-person)
9. Lawyer provides feedback/revisions
10. User returns to chat to continue with AI
```

### Flow 3: Document Upload and Analysis

```
1. User in active chat session
2. User uploads document (PDF, DOCX, image, etc.)
3. AI: "I've received your [document type]. Let me analyze it..."
4. AI extracts key information and presents summary
5. AI: "I found these important points... Do you have questions?"
6. User asks questions about specific clauses/terms
7. AI explains in simple language
8. AI: "Would you like me to use this in your case document?"
9. User confirms, AI integrates into case
```

### Flow 4: Iterative Document Creation

```
1. AI generates initial document based on chat
2. User: "Can you add a section about..."
3. AI updates document and shows changes
4. User: "Change the wording in paragraph 3"
5. AI revises specific section
6. User: "This looks good, but I want a lawyer to review it"
7. User initiates consultation
8. Lawyer reviews and suggests changes
9. User returns to chat: "The lawyer suggested..."
10. AI implements lawyer's feedback
```

---

## Technical Requirements

### Chat System Features

#### 1. Intelligent Questioning Engine
- **Case Type Detection**: Automatically identifies legal matter type
- **Dynamic Question Flow**: Adapts questions based on responses
- **Completeness Checking**: Ensures all necessary information is collected
- **Legal Knowledge Base**: Access to Kenyan legal statutes and precedents

#### 2. Document Processing
- **Multi-Format Support**: PDF, DOCX, DOC, TXT, images (JPG, PNG)
- **OCR Capability**: Extract text from scanned documents and images
- **Metadata Extraction**: Pull dates, parties, key terms automatically
- **Document Classification**: Categorize documents by type (contract, evidence, etc.)

#### 3. AI Document Generation
- **Template Library**: Pre-built templates for common legal documents
- **Custom Generation**: Create documents from scratch based on conversation
- **Legal Compliance**: Ensure documents meet Kenyan legal standards
- **Version Control**: Track all document revisions

#### 4. Context Management
- **Session Persistence**: Save entire chat history
- **Case Continuity**: Users can return to cases anytime
- **Multi-Case Support**: Users can have multiple active cases
- **Search Functionality**: Search within chat history and documents

### Consultation Integration

#### 1. Lawyer Matching
- **Specialization Matching**: Match users with relevant lawyers
- **Availability Calendar**: Real-time lawyer availability
- **Rating System**: User reviews and ratings
- **Pricing Transparency**: Clear hourly rates and service costs

#### 2. Access Control System
- **Granular Permissions**: Control what lawyers can see
- **Temporary Access**: Time-limited access to materials
- **Audit Trail**: Track what lawyers accessed
- **Revocation**: Users can revoke access anytime

#### 3. Communication Bridge
- **In-Chat Notifications**: Lawyer messages appear in chat
- **Document Sharing**: Lawyers can share documents back to chat
- **Feedback Integration**: Lawyer comments integrated into AI conversation
- **Video Call Integration**: Seamless video consultation from chat

---

## Data Structure

### Case Object
```json
{
  "caseId": "uuid",
  "userId": "uuid",
  "createdAt": "timestamp",
  "status": "active|completed|consulting",
  "caseType": "contract|criminal|civil|family|etc",
  "chatHistory": [
    {
      "messageId": "uuid",
      "sender": "user|ai",
      "content": "text",
      "timestamp": "timestamp",
      "attachments": ["documentIds"]
    }
  ],
  "documents": [
    {
      "documentId": "uuid",
      "type": "uploaded|ai-generated",
      "format": "pdf|docx|image",
      "name": "string",
      "uploadedAt": "timestamp",
      "extractedData": {},
      "versions": []
    }
  ],
  "aiGeneratedDocuments": [
    {
      "documentId": "uuid",
      "type": "petition|contract|affidavit|etc",
      "status": "draft|final|lawyer-reviewed",
      "versions": [],
      "lawyerFeedback": []
    }
  ],
  "consultations": [
    {
      "consultationId": "uuid",
      "lawyerId": "uuid",
      "serviceType": "string",
      "sharedAccess": {
        "fullChat": boolean,
        "documents": ["documentIds"],
        "chatRange": {"from": "timestamp", "to": "timestamp"}
      },
      "status": "scheduled|completed|cancelled",
      "scheduledAt": "timestamp"
    }
  ]
}
```

---

## User Interface Design

### Split-Screen Interface Layout

**Primary Design: Chat on Left, Context on Right**

The interface uses a split-screen design where:
- **Left Panel (50%)**: AI Chat - always visible, continuous conversation
- **Right Panel (50%)**: Dynamic context - shows case documents, lawyer selection, or document viewer
- **No Separate Dashboard**: Everything happens in one unified view
- **Seamless Transitions**: Right panel changes based on user actions while chat remains active

```
┌─────────────────────────────────────────────────────────────────────────┐
│  LawAssist Kenya                    [Profile] [Settings] [Logout]       │
├──────────────────────────┬──────────────────────────────────────────────┤
│                          │                                              │
│   AI CHAT (Left 50%)     │   CONTEXT PANEL (Right 50%)                 │
│                          │                                              │
│  AI: Hi! I'm here to     │  📊 Case Building View                      │
│  help with your legal    │  ┌────────────────────────────────────────┐ │
│  matter. What brings     │  │ 📄 Documents (3)                       │ │
│  you here today?         │  │ • Employment Contract.pdf              │ │
│                          │  │ • Email Evidence.pdf                   │ │
│  You: I need help with   │  │ • Draft Response (AI Generated)        │ │
│  a contract dispute      │  │                                        │ │
│                          │  │ 📝 Case Summary                        │ │
│  AI: I understand.       │  │ Type: Employment Dispute               │ │
│  Let me help you build   │  │ Status: Building Case                  │ │
│  your case.              │  │ Progress: 65% ━━━━━━━━━━━━━━━━━━━━━━ │ │
│                          │  │                                        │ │
│  Suggestions:            │  │ 🎯 Next Steps                          │ │
│  • Upload contract       │  │ ✓ Contract uploaded                    │ │
│  • Connect with lawyer 👨‍⚖️│  │ ✓ Evidence collected                   │ │
│                          │  │ ⏳ Draft response in progress          │ │
│  [📎] [🎤] Type here...  │  └────────────────────────────────────────┘ │
│                          │                                              │
└──────────────────────────┴──────────────────────────────────────────────┘
```

**When "Connect with Lawyer" is clicked, the right panel transitions to show available lawyers:**

```
┌──────────────────────────┬──────────────────────────────────────────────┐
│   AI CHAT (Left 50%)     │   LAWYERS (Right 50%)                        │
│                          │                                              │
│  AI: Great! I see you're │  👨‍⚖️ Available Lawyers                        │
│  looking for a lawyer.   │  ┌──────────────────────────────────────┐   │
│  I can help you choose   │  │ 👨‍⚖️ John Kamau                        │   │
│  the right one.          │  │ Employment Law Specialist             │   │
│                          │  │ ⭐ 4.9 (127 reviews)                  │   │
│  What's most important   │  │ 💰 KES 5,000/hour                     │   │
│  to you?                 │  │ 📅 Available: Today 2PM, 4:30PM       │   │
│  • Experience            │  │ [View Profile] [Book Now]             │   │
│  • Availability          │  ├──────────────────────────────────────┤   │
│  • Price                 │  │ 👩‍⚖️ Mary Wanjiku                      │   │
│                          │  │ Contract & Employment Law             │   │
│  You: I need someone     │  │ ⭐ 4.8 (94 reviews)                   │   │
│  available today         │  │ 💰 KES 4,500/hour                     │   │
│                          │  │ 📅 Available: Tomorrow 9AM, 2PM       │   │
│  AI: Perfect! John Kamau │  │ [View Profile] [Book Now]             │   │
│  is available at 2 PM    │  └──────────────────────────────────────┘   │
│  today. He specializes   │                                              │
│  in employment cases.    │                                              │
│                          │                                              │
└──────────────────────────┴──────────────────────────────────────────────┘
```

For detailed UI specifications, see `UI_DESIGN_SPLIT_SCREEN.md`.

### Consultation Button States

**Normal State**: 
```
[Consult with Lawyer 👨‍⚖️]
```

**When Clicked**:
```
┌─────────────────────────────────────┐
│  Choose Consultation Service        │
├─────────────────────────────────────┤
│  ○ Document Review                  │
│  ○ Legal Advice                     │
│  ○ Court Representation             │
│  ○ Case Review                      │
│  ○ Custom Service                   │
│                                     │
│  [Continue →]                       │
└─────────────────────────────────────┘
```

---

## Key Differentiators

### 1. Chat-First Approach
- Unlike traditional legal platforms with forms and dashboards
- Natural conversation feels less intimidating
- AI guides users through complex legal processes

### 2. Seamless AI-to-Human Transition
- No context loss when moving to lawyer consultation
- Lawyers see full conversation history (if shared)
- Continuity between AI and human assistance

### 3. Document Intelligence
- AI doesn't just store documents - it understands them
- Extracts relevant information automatically
- Connects document content to case building

### 4. Granular Access Control
- Users control exactly what lawyers see
- Can share full case or specific elements
- Maintains user privacy and control

### 5. Continuous Case Building
- Cases evolve through conversation
- No rigid forms or workflows
- Flexible and adaptive to user needs

---

## Success Metrics

### User Engagement
- Average chat session duration
- Number of messages per case
- Document upload rate
- Case completion rate

### AI Performance
- Question relevance score
- Document generation accuracy
- User satisfaction with AI responses
- Revision requests per document

### Consultation Conversion
- Percentage of users requesting consultations
- Average time from case start to consultation
- Consultation completion rate
- User satisfaction with lawyer match

### Platform Efficiency
- Time to complete case (AI-only vs with lawyer)
- Cost savings vs traditional legal services
- Document accuracy rate
- User retention rate

---

## Implementation Phases

### Phase 1: Core Chat & AI (MVP)
- Basic chat interface
- AI question engine for common case types
- Document upload and basic analysis
- Simple document generation

### Phase 2: Enhanced AI Capabilities
- Advanced document understanding (OCR, extraction)
- Multiple case type support
- Revision and iteration system
- Context-aware questioning

### Phase 3: Consultation Integration
- Lawyer profiles and matching
- Booking system
- Access control implementation
- Communication bridge

### Phase 4: Advanced Features
- Video consultation integration
- Real-time collaboration with lawyers
- Advanced analytics and insights
- Mobile app

---

## Conclusion

This platform reimagines legal assistance by putting AI conversation at the center. Users build their cases naturally through chat, with the option to seamlessly connect with lawyers when needed. The system maintains context throughout, ensuring nothing is lost in the transition from AI to human assistance.

The key innovation is treating the chat not just as a communication tool, but as the primary workspace where cases are built, documents are created, and legal understanding is developed.
