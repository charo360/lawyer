# LawAssist Kenya - Implementation Guide

## Overview
This document provides technical implementation details for the chat-first AI legal assistance platform described in `PLATFORM_DESIGN.md`.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                     Frontend (React)                     │
│  ┌─────────────────────────────────────────────────┐   │
│  │         Chat Interface (Primary)                 │   │
│  │  - Message Display                               │   │
│  │  - File Upload                                   │   │
│  │  - Document Preview                              │   │
│  │  - Consultation Trigger                          │   │
│  └─────────────────────────────────────────────────┘   │
│  ┌─────────────────────────────────────────────────┐   │
│  │      Dashboard (Consultation Management)         │   │
│  │  - Active Consultations                          │   │
│  │  - Scheduled Appointments                        │   │
│  └─────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
                          ↕
┌─────────────────────────────────────────────────────────┐
│                  Backend (NestJS)                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │   Chat API   │  │  AI Service  │  │Document API  │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │Consultation  │  │  Lawyer API  │  │  Access      │ │
│  │    API       │  │              │  │  Control     │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
└─────────────────────────────────────────────────────────┘
                          ↕
┌─────────────────────────────────────────────────────────┐
│              External Services                           │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │   OpenAI     │  │  Anthropic   │  │   Supabase   │ │
│  │   (GPT-4)    │  │   (Claude)   │  │  (Database)  │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │   Storage    │  │    Redis     │  │   Payment    │ │
│  │  (Supabase)  │  │   (Queue)    │  │   Gateway    │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
└─────────────────────────────────────────────────────────┘
```

---

## Database Schema

### Core Tables

#### 1. Cases Table
```sql
CREATE TABLE cases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title TEXT,
  case_type VARCHAR(50), -- contract, criminal, civil, family, etc.
  status VARCHAR(20) DEFAULT 'active', -- active, completed, consulting, archived
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  metadata JSONB -- flexible storage for case-specific data
);

CREATE INDEX idx_cases_user_id ON cases(user_id);
CREATE INDEX idx_cases_status ON cases(status);
CREATE INDEX idx_cases_case_type ON cases(case_type);
```

#### 2. Chat Messages Table
```sql
CREATE TABLE chat_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
  sender VARCHAR(10) NOT NULL, -- 'user' or 'ai'
  content TEXT NOT NULL,
  message_type VARCHAR(20) DEFAULT 'text', -- text, document, system
  created_at TIMESTAMP DEFAULT NOW(),
  metadata JSONB -- attachments, AI model used, etc.
);

CREATE INDEX idx_chat_messages_case_id ON chat_messages(case_id);
CREATE INDEX idx_chat_messages_created_at ON chat_messages(created_at);
```

#### 3. Documents Table
```sql
CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  type VARCHAR(20) NOT NULL, -- uploaded, ai-generated
  format VARCHAR(10) NOT NULL, -- pdf, docx, jpg, png
  file_path TEXT NOT NULL,
  file_size INTEGER,
  status VARCHAR(20) DEFAULT 'active', -- active, deleted, archived
  uploaded_at TIMESTAMP DEFAULT NOW(),
  extracted_data JSONB, -- OCR results, metadata
  current_version INTEGER DEFAULT 1
);

CREATE INDEX idx_documents_case_id ON documents(case_id);
CREATE INDEX idx_documents_type ON documents(type);
```

#### 4. Document Versions Table
```sql
CREATE TABLE document_versions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  created_by VARCHAR(10), -- 'user', 'ai', 'lawyer'
  changes_summary TEXT,
  content_diff JSONB
);

CREATE INDEX idx_document_versions_document_id ON document_versions(document_id);
```

#### 5. Consultations Table
```sql
CREATE TABLE consultations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  lawyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  service_type VARCHAR(50) NOT NULL,
  status VARCHAR(20) DEFAULT 'scheduled', -- scheduled, in-progress, completed, cancelled
  scheduled_at TIMESTAMP,
  completed_at TIMESTAMP,
  duration_minutes INTEGER,
  cost DECIMAL(10, 2),
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_consultations_case_id ON consultations(case_id);
CREATE INDEX idx_consultations_lawyer_id ON consultations(lawyer_id);
CREATE INDEX idx_consultations_status ON consultations(status);
```

#### 6. Consultation Access Table
```sql
CREATE TABLE consultation_access (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  consultation_id UUID REFERENCES consultations(id) ON DELETE CASCADE,
  access_type VARCHAR(20) NOT NULL, -- full_chat, documents, chat_range
  full_chat_access BOOLEAN DEFAULT false,
  chat_from_timestamp TIMESTAMP,
  chat_to_timestamp TIMESTAMP,
  granted_at TIMESTAMP DEFAULT NOW(),
  revoked_at TIMESTAMP,
  is_active BOOLEAN DEFAULT true
);

CREATE INDEX idx_consultation_access_consultation_id ON consultation_access(consultation_id);
```

#### 7. Consultation Documents Table
```sql
CREATE TABLE consultation_documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  consultation_id UUID REFERENCES consultations(id) ON DELETE CASCADE,
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  shared_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_consultation_documents_consultation_id ON consultation_documents(consultation_id);
```

#### 8. AI Interactions Table (for analytics)
```sql
CREATE TABLE ai_interactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
  message_id UUID REFERENCES chat_messages(id) ON DELETE CASCADE,
  ai_model VARCHAR(50), -- gpt-4, claude-3, etc.
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  total_tokens INTEGER,
  response_time_ms INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_ai_interactions_case_id ON ai_interactions(case_id);
```

---

## API Endpoints

### Chat API

#### POST `/api/v1/chat/cases`
Create a new case (starts a new chat)
```json
Request:
{
  "initialMessage": "I need help with a contract dispute"
}

Response:
{
  "caseId": "uuid",
  "message": {
    "id": "uuid",
    "sender": "ai",
    "content": "I understand. Can you tell me more about the contract?",
    "timestamp": "2024-01-01T10:00:00Z"
  }
}
```

#### POST `/api/v1/chat/cases/:caseId/messages`
Send a message in a case chat
```json
Request:
{
  "content": "The contract was signed on Jan 15, 2024",
  "attachments": ["documentId1", "documentId2"]
}

Response:
{
  "userMessage": {
    "id": "uuid",
    "sender": "user",
    "content": "...",
    "timestamp": "..."
  },
  "aiResponse": {
    "id": "uuid",
    "sender": "ai",
    "content": "Thank you. I see the contract date...",
    "timestamp": "...",
    "suggestedActions": ["upload_document", "generate_response"]
  }
}
```

#### GET `/api/v1/chat/cases/:caseId/messages`
Get chat history for a case
```json
Response:
{
  "messages": [
    {
      "id": "uuid",
      "sender": "user|ai",
      "content": "...",
      "timestamp": "...",
      "attachments": []
    }
  ],
  "pagination": {
    "total": 150,
    "page": 1,
    "limit": 50
  }
}
```

### Document API

#### POST `/api/v1/documents/upload`
Upload a document to a case
```json
Request: (multipart/form-data)
{
  "caseId": "uuid",
  "file": <binary>,
  "documentType": "evidence|contract|correspondence"
}

Response:
{
  "documentId": "uuid",
  "name": "contract.pdf",
  "format": "pdf",
  "size": 1024000,
  "extractedData": {
    "text": "...",
    "metadata": {},
    "entities": []
  }
}
```

#### POST `/api/v1/documents/generate`
Generate a document from chat context
```json
Request:
{
  "caseId": "uuid",
  "documentType": "petition|affidavit|contract|letter",
  "template": "standard|custom",
  "customInstructions": "Include section about..."
}

Response:
{
  "documentId": "uuid",
  "name": "Draft Petition.docx",
  "previewUrl": "https://...",
  "downloadUrl": "https://..."
}
```

#### PUT `/api/v1/documents/:documentId/revise`
Request document revision
```json
Request:
{
  "revisionInstructions": "Change paragraph 3 to emphasize...",
  "specificChanges": {
    "section": "introduction",
    "change": "..."
  }
}

Response:
{
  "newVersion": 2,
  "documentId": "uuid",
  "changes": ["Added emphasis on...", "Modified section 3"],
  "previewUrl": "https://..."
}
```

### Consultation API

#### POST `/api/v1/consultations/initiate`
Start consultation process
```json
Request:
{
  "caseId": "uuid",
  "serviceType": "document_review|legal_advice|court_representation"
}

Response:
{
  "consultationId": "uuid",
  "availableLawyers": [
    {
      "lawyerId": "uuid",
      "name": "John Doe",
      "specialization": "Contract Law",
      "rating": 4.8,
      "hourlyRate": 5000,
      "availability": ["2024-01-15T10:00:00Z", "2024-01-15T14:00:00Z"]
    }
  ]
}
```

#### POST `/api/v1/consultations/:consultationId/book`
Book a consultation with a lawyer
```json
Request:
{
  "lawyerId": "uuid",
  "scheduledAt": "2024-01-15T10:00:00Z",
  "accessControl": {
    "fullChatAccess": true,
    "specificDocuments": ["docId1", "docId2"],
    "chatRange": {
      "from": "2024-01-01T00:00:00Z",
      "to": "2024-01-15T00:00:00Z"
    }
  }
}

Response:
{
  "consultationId": "uuid",
  "status": "scheduled",
  "scheduledAt": "2024-01-15T10:00:00Z",
  "lawyer": {
    "name": "John Doe",
    "email": "john@example.com"
  },
  "meetingLink": "https://meet.example.com/..."
}
```

#### GET `/api/v1/consultations/user/:userId`
Get user's consultations
```json
Response:
{
  "active": [],
  "scheduled": [],
  "completed": []
}
```

### AI Service API (Internal)

#### POST `/api/v1/ai/chat`
Process chat message with AI
```json
Request:
{
  "caseId": "uuid",
  "message": "...",
  "context": {
    "caseType": "contract",
    "previousMessages": [],
    "documents": []
  }
}

Response:
{
  "response": "...",
  "suggestedQuestions": [],
  "nextActions": [],
  "confidence": 0.95
}
```

#### POST `/api/v1/ai/analyze-document`
Analyze uploaded document
```json
Request:
{
  "documentId": "uuid",
  "analysisType": "full|summary|entities"
}

Response:
{
  "summary": "...",
  "keyPoints": [],
  "entities": {
    "dates": [],
    "parties": [],
    "amounts": []
  },
  "legalIssues": []
}
```

---

## Frontend Components

### 1. Chat Interface Component

```typescript
// ChatInterface.tsx
interface ChatInterfaceProps {
  caseId: string;
}

const ChatInterface: React.FC<ChatInterfaceProps> = ({ caseId }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);

  const sendMessage = async () => {
    // Upload files if any
    const documentIds = await uploadFiles(attachedFiles);
    
    // Send message with document references
    const response = await api.post(`/chat/cases/${caseId}/messages`, {
      content: inputValue,
      attachments: documentIds
    });
    
    // Update UI with user message and AI response
    setMessages([...messages, response.data.userMessage, response.data.aiResponse]);
  };

  return (
    <div className="chat-container">
      <MessageList messages={messages} />
      <FileAttachmentPreview files={attachedFiles} />
      <MessageInput 
        value={inputValue}
        onChange={setInputValue}
        onSend={sendMessage}
        onFileAttach={setAttachedFiles}
      />
      <ConsultationButton caseId={caseId} />
    </div>
  );
};
```

### 2. Consultation Modal Component

```typescript
// ConsultationModal.tsx
interface ConsultationModalProps {
  caseId: string;
  isOpen: boolean;
  onClose: () => void;
}

const ConsultationModal: React.FC<ConsultationModalProps> = ({ 
  caseId, 
  isOpen, 
  onClose 
}) => {
  const [step, setStep] = useState<'service' | 'lawyer' | 'access'>('service');
  const [selectedService, setSelectedService] = useState<string>('');
  const [selectedLawyer, setSelectedLawyer] = useState<Lawyer | null>(null);
  const [accessControl, setAccessControl] = useState<AccessControl>({});

  const handleBooking = async () => {
    await api.post(`/consultations/${consultationId}/book`, {
      lawyerId: selectedLawyer.id,
      scheduledAt: selectedTime,
      accessControl
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      {step === 'service' && <ServiceSelection onChange={setSelectedService} />}
      {step === 'lawyer' && <LawyerSelection onChange={setSelectedLawyer} />}
      {step === 'access' && <AccessControlPanel onChange={setAccessControl} />}
    </Modal>
  );
};
```

### 3. Document Viewer Component

```typescript
// DocumentViewer.tsx
interface DocumentViewerProps {
  documentId: string;
  caseId: string;
}

const DocumentViewer: React.FC<DocumentViewerProps> = ({ 
  documentId, 
  caseId 
}) => {
  const [document, setDocument] = useState<Document | null>(null);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);

  const requestRevision = async (instructions: string) => {
    const response = await api.put(`/documents/${documentId}/revise`, {
      revisionInstructions: instructions
    });
    
    // Reload document with new version
    loadDocument();
  };

  return (
    <div className="document-viewer">
      <DocumentHeader document={document} versions={versions} />
      <DocumentContent document={document} />
      <RevisionPanel onRevise={requestRevision} />
    </div>
  );
};
```

---

## AI Integration

### OpenAI Integration (Primary)

```typescript
// ai.service.ts
import { OpenAI } from 'openai';

export class AIService {
  private openai: OpenAI;

  async processChatMessage(
    message: string,
    context: ChatContext
  ): Promise<AIResponse> {
    const systemPrompt = this.buildSystemPrompt(context);
    
    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4-turbo-preview',
      messages: [
        { role: 'system', content: systemPrompt },
        ...context.previousMessages,
        { role: 'user', content: message }
      ],
      temperature: 0.7,
      max_tokens: 2000
    });

    return {
      response: completion.choices[0].message.content,
      suggestedQuestions: this.extractSuggestedQuestions(completion),
      nextActions: this.determineNextActions(completion, context)
    };
  }

  private buildSystemPrompt(context: ChatContext): string {
    return `You are a legal assistant for LawAssist Kenya, helping users build their legal cases.
    
    Case Type: ${context.caseType}
    User's Goal: ${context.userGoal}
    Documents Available: ${context.documents.length}
    
    Your role:
    1. Ask relevant questions to gather all necessary information
    2. Explain legal concepts in simple terms
    3. Help users understand their documents
    4. Guide them through case building process
    5. Suggest when they should consult with a lawyer
    
    Always be professional, empathetic, and clear. Use Kenyan legal context.`;
  }

  async analyzeDocument(
    documentContent: string,
    documentType: string
  ): Promise<DocumentAnalysis> {
    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4-turbo-preview',
      messages: [
        {
          role: 'system',
          content: 'You are a legal document analyzer. Extract key information, identify legal issues, and summarize the document.'
        },
        {
          role: 'user',
          content: `Analyze this ${documentType} document:\n\n${documentContent}`
        }
      ]
    });

    return this.parseDocumentAnalysis(completion.choices[0].message.content);
  }

  async generateDocument(
    caseContext: CaseContext,
    documentType: string,
    customInstructions?: string
  ): Promise<string> {
    const prompt = this.buildDocumentGenerationPrompt(
      caseContext,
      documentType,
      customInstructions
    );

    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4-turbo-preview',
      messages: [
        {
          role: 'system',
          content: 'You are a legal document drafter for Kenyan law. Generate professional, legally sound documents.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.5 // Lower temperature for more consistent legal documents
    });

    return completion.choices[0].message.content;
  }
}
```

### Claude Integration (For Document OCR)

```typescript
// claude-ocr.service.ts
import Anthropic from '@anthropic-ai/sdk';

export class ClaudeOCRService {
  private anthropic: Anthropic;

  async extractTextFromImage(imageBase64: string): Promise<string> {
    const message = await this.anthropic.messages.create({
      model: 'claude-3-opus-20240229',
      max_tokens: 4096,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: imageBase64
              }
            },
            {
              type: 'text',
              text: 'Extract all text from this document image. Preserve formatting and structure.'
            }
          ]
        }
      ]
    });

    return message.content[0].text;
  }
}
```

---

## Implementation Checklist

### Phase 1: Core Chat & AI (Weeks 1-4)
- [ ] Set up database schema
- [ ] Implement chat API endpoints
- [ ] Build chat interface component
- [ ] Integrate OpenAI for basic conversations
- [ ] Implement file upload functionality
- [ ] Create document storage system
- [ ] Build message persistence
- [ ] Add real-time updates (WebSocket)

### Phase 2: Document Intelligence (Weeks 5-8)
- [ ] Implement OCR for scanned documents
- [ ] Build document analysis service
- [ ] Create document generation system
- [ ] Add document versioning
- [ ] Implement revision workflow
- [ ] Build document viewer component
- [ ] Add document search functionality

### Phase 3: Consultation System (Weeks 9-12)
- [ ] Create lawyer profile system
- [ ] Build consultation booking flow
- [ ] Implement access control system
- [ ] Create consultation modal component
- [ ] Add lawyer matching algorithm
- [ ] Build consultation dashboard
- [ ] Implement payment integration
- [ ] Add video call integration

### Phase 4: Polish & Launch (Weeks 13-16)
- [ ] Performance optimization
- [ ] Security audit
- [ ] User testing
- [ ] Bug fixes
- [ ] Documentation
- [ ] Deployment
- [ ] Monitoring setup
- [ ] Launch

---

## Security Considerations

### 1. Data Privacy
- Encrypt all documents at rest
- Use HTTPS for all communications
- Implement proper access controls
- Regular security audits

### 2. Access Control
- Role-based access control (RBAC)
- Granular permissions for document sharing
- Audit logs for all access
- Time-limited access tokens

### 3. AI Safety
- Content filtering for inappropriate requests
- Rate limiting on AI API calls
- Monitoring for abuse
- Human review for sensitive cases

---

## Performance Optimization

### 1. Caching Strategy
- Cache AI responses for common questions
- Cache document analysis results
- Use Redis for session management
- CDN for static assets

### 2. Database Optimization
- Index frequently queried fields
- Partition large tables by date
- Use connection pooling
- Implement read replicas

### 3. AI Cost Optimization
- Cache similar prompts
- Use cheaper models for simple tasks
- Implement streaming responses
- Batch document processing

---

## Monitoring & Analytics

### Key Metrics to Track
- Chat session duration
- Messages per case
- Document upload rate
- AI response time
- Consultation conversion rate
- User satisfaction scores
- System uptime
- API error rates

### Tools
- Application monitoring: New Relic / DataDog
- Error tracking: Sentry
- Analytics: Mixpanel / Amplitude
- Logging: Winston + CloudWatch

---

## Conclusion

This implementation guide provides the technical foundation for building the chat-first legal assistance platform. The architecture is designed to be scalable, maintainable, and user-focused, with AI at the core of the user experience.
