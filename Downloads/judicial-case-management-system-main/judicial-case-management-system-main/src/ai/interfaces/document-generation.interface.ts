import {
  DocumentGenerationType,
  DocumentGenerationStatus,
  TemplateType,
  GenerationTriggerType,
  UserRole,
  CaseStatus,
  CaseType,
} from '@prisma/client';

// =====================================
// DOCUMENT GENERATION INTERFACES
// =====================================

export interface DocumentGenerationContext {
  caseId: string;
  caseNumber: string;
  caseTitle: string;
  caseType: CaseType;
  caseStatus: CaseStatus;
  currentStage: string;

  // Parties information
  plaintiffs: Party[];
  defendants: Party[];
  advocates: Advocate[];

  // Case details
  filingDate: Date;
  claimAmount?: number;
  currency: string;
  facts?: string | null;
  legalIssues: string[];

  // Legal context
  jurisdiction: string;
  courtLevel: string;
  judgeId?: string | null;
  judgeName?: string | null;

  // Related documents
  documents: CaseDocument[];
  precedingDocuments: GeneratedDocumentSummary[];

  // Urgency and deadlines
  isUrgent: boolean;
  nextHearingDate?: Date;
  rulingDeadline?: Date;
}

export interface Party {
  name: string;
  address?: string;
  nationalId?: string;
  role: 'PLAINTIFF' | 'DEFENDANT' | 'PETITIONER' | 'RESPONDENT';
  advocate?: string;
  isCompany?: boolean;
  contactDetails?: {
    phone?: string;
    email?: string;
  };
}

export interface Advocate {
  name: string;
  firm?: string;
  lsn?: string; // Law Society Number
  email?: string;
  phone?: string;
  role: string;
  representing: string[]; // Party names they represent
}

export interface CaseDocument {
  id: string;
  originalName: string;
  documentType: string;
  extractedText?: string | null;
  summary?: string | null;
  keyPoints?: string[];
  uploadedAt: Date;
  isEvidence: boolean;
}

export interface GeneratedDocumentSummary {
  id: string;
  documentType: DocumentGenerationType;
  title: string;
  status: DocumentGenerationStatus;
  createdAt: Date;
  summary: string;
  keyDecisions?: string[];
}

export interface DocumentGenerationResult {
  success: boolean;
  documentId?: string;
  title: string;
  content: string;
  confidence: number;
  generationTime: number;
  citationsIncluded: LegalCitation[];
  precedentsUsed: PrecedentReference[];
  legalIssues: string[];
  warnings?: string[];
  errors?: string[];
  metadata: GenerationMetadata;
}

export interface LegalCitation {
  type: 'CONSTITUTION' | 'STATUTE' | 'CASE_LAW' | 'REGULATION' | 'RULE';
  citation: string;
  title: string;
  source: string;
  relevantSections?: string[];
  context: string;
  confidence: number;
}

export interface PrecedentReference {
  citation: string;
  caseName: string;
  court: string;
  year: number;
  url?: string;
  keyPrinciples: string[];
  relevanceScore: number;
  matchedConcepts: string[];
  summary: string;
}

export interface GenerationMetadata {
  aiModel: string;
  prompt: string;
  templateUsed?: string;
  documentType?: DocumentGenerationType;
  templateId?: string | null;
  generationParams: any;
  processingSteps: ProcessingStep[];
  validationResults?: ValidationResult[];
}

export interface ProcessingStep {
  step: string;
  description: string;
  startTime: Date;
  endTime: Date;
  duration: number;
  success: boolean;
  data?: any;
  errors?: string[];
}

export interface ValidationResult {
  validator: string;
  passed: boolean;
  score?: number;
  issues?: ValidationIssue[];
  suggestions?: string[];
}

export interface ValidationIssue {
  type: 'ERROR' | 'WARNING' | 'INFO';
  code: string;
  message: string;
  location?: string;
  suggestion?: string;
}

// =====================================
// TEMPLATE INTERFACES
// =====================================

export interface TemplateVariable {
  name: string;
  type: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'ARRAY' | 'OBJECT';
  required: boolean;
  description: string;
  defaultValue?: any;
  validation?: VariableValidation;
  source: 'CASE' | 'USER_INPUT' | 'COMPUTED' | 'SYSTEM';
  computeFunction?: string;
}

export interface VariableValidation {
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  enum?: string[];
  min?: number;
  max?: number;
}

export interface TemplateFormatting {
  pageSize: string;
  margins: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  font: {
    family: string;
    size: number;
    lineHeight: number;
  };
  styles: {
    [key: string]: any;
  };
  headers: {
    enabled: boolean;
    content?: string;
  };
  footers: {
    enabled: boolean;
    content?: string;
  };
}

export interface TemplateValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  missingVariables: string[];
  unusedVariables: string[];
  syntaxErrors: SyntaxError[];
}

export interface SyntaxError {
  line: number;
  column: number;
  message: string;
  severity: 'ERROR' | 'WARNING';
}

// =====================================
// WORKFLOW INTERFACES
// =====================================

export interface WorkflowStageDetection {
  currentStage: string;
  confidence: number;
  indicators: string[];
  nextPossibleStages: string[];
  documentsRequired: DocumentGenerationType[];
  deadlines: WorkflowDeadline[];
  autoTriggers: string[];
}

export interface WorkflowDeadline {
  type: string;
  description: string;
  dueDate: Date;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  documentTypes: DocumentGenerationType[];
  reminderDays: number[];
}

export interface TriggerEvaluation {
  triggerId: string;
  name: string;
  shouldTrigger: boolean;
  confidence: number;
  reasons: string[];
  conditions: TriggerCondition[];
  estimatedGenerationTime: number;
  priority: string;
}

export interface TriggerCondition {
  condition: string;
  met: boolean;
  value: any;
  expected: any;
  description: string;
}

export interface WorkflowContext {
  documentUploaded?: {
    documentType: string;
    caseStage: string;
    uploadedAt: Date;
  };
  statusChanged?: {
    fromStatus: CaseStatus;
    toStatus: CaseStatus;
    changedAt: Date;
    changedBy: string;
  };
  deadlineApproaching?: {
    deadlineType: string;
    dueDate: Date;
    daysRemaining: number;
  };
  stageCompleted?: {
    stage: string;
    completedAt: Date;
    nextStage: string;
  };
  [key: string]: any; // Allow additional properties for JSON storage
}

// =====================================
// LEGAL STANDARDS INTERFACES
// =====================================

export interface LegalStandard {
  name: string;
  description: string;
  applicableCaseTypes: CaseType[];
  applicableDocumentTypes: DocumentGenerationType[];
  requirements: LegalRequirement[];
  validationRules: ValidationRule[];
}

export interface LegalRequirement {
  requirement: string;
  mandatory: boolean;
  description: string;
  examples?: string[];
  references: string[];
}

export interface ValidationRule {
  rule: string;
  description: string;
  validator: (
    content: string,
    context: DocumentGenerationContext,
  ) => ValidationResult;
  weight: number;
}

export interface KenyanLegalContext {
  courtHierarchy: CourtLevel[];
  jurisdiction: JurisdictionInfo;
  applicableLaws: ApplicableLaw[];
  proceduralRules: ProceduralRule[];
  citationFormats: CitationFormat[];
}

export interface CourtLevel {
  level: string;
  name: string;
  jurisdiction: string[];
  appealFrom?: string[];
  finalCourt: boolean;
  documentFormats: DocumentFormatRequirement[];
}

export interface JurisdictionInfo {
  name: string;
  code: string;
  courts: string[];
  languages: string[];
  specialRules?: string[];
}

export interface ApplicableLaw {
  type: 'CONSTITUTION' | 'ACT' | 'REGULATION' | 'RULE';
  name: string;
  citation: string;
  url?: string;
  applicableDocuments: DocumentGenerationType[];
  keyProvisions: string[];
}

export interface ProceduralRule {
  ruleSet: string;
  rule: string;
  description: string;
  applicableStages: string[];
  applicableDocuments: DocumentGenerationType[];
  mandatory: boolean;
}

export interface CitationFormat {
  type: 'CONSTITUTION' | 'STATUTE' | 'CASE_LAW' | 'REGULATION' | 'RULE';
  format: string;
  example: string;
  description: string;
}

export interface DocumentFormatRequirement {
  documentType: DocumentGenerationType;
  formatting: TemplateFormatting;
  requiredSections: string[];
  optionalSections: string[];
  signatureRequirements: SignatureRequirement[];
}

export interface SignatureRequirement {
  role: UserRole;
  required: boolean;
  position: string;
  format: string;
}

// =====================================
// QUEUE INTERFACES
// =====================================

export interface QueueJobData {
  caseId: string;
  documentType: DocumentGenerationType;
  triggerType: GenerationTriggerType;
  triggerId?: string;
  templateId?: string;
  priority: string;
  triggerContext?: WorkflowContext;
  generationPrompt?: string;
  customParams?: any;
  scheduledFor?: Date;
  createdBy: string;
}

export interface QueueJobResult {
  success: boolean;
  documentId?: string;
  generationTime: number;
  errors?: string[];
  warnings?: string[];
  metadata: any;
}

export interface QueueJobProgress {
  stage: string;
  progress: number;
  description: string;
  estimatedTimeRemaining?: number;
  errors?: string[];
}

// =====================================
// AI SERVICE INTERFACES
// =====================================

export interface AIPromptTemplate {
  name: string;
  description: string;
  documentType: DocumentGenerationType;
  template: string;
  variables: string[];
  systemMessage: string;
  maxTokens: number;
  temperature: number;
  examples?: PromptExample[];
}

export interface PromptExample {
  input: any;
  output: string;
  explanation: string;
}

export interface AIGenerationParams {
  model: string;
  temperature: number;
  maxTokens: number;
  topP?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  stopSequences?: string[];
}

export interface AIGenerationResponse {
  content: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  model: string;
  finishReason: string;
  confidence?: number;
}

// =====================================
// REVIEW WORKFLOW INTERFACES
// =====================================

export interface ReviewWorkflow {
  documentId: string;
  reviewStages: ReviewStage[];
  currentStage: number;
  canSkipStages: boolean;
  autoApproveConditions?: AutoApprovalCondition[];
  escalationRules: EscalationRule[];
}

export interface ReviewStage {
  stageName: string;
  requiredRole: UserRole;
  assignedReviewer?: string;
  autoAssign: boolean;
  maxDuration: number; // in hours
  actions: ReviewAction[];
  isRequired: boolean;
}

export interface ReviewAction {
  action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'ESCALATE';
  requiresComment: boolean;
  nextStage?: number;
  finalAction: boolean;
}

export interface AutoApprovalCondition {
  condition: string;
  threshold: number;
  description: string;
  validator: (document: any, context: DocumentGenerationContext) => boolean;
}

export interface EscalationRule {
  trigger: 'TIMEOUT' | 'MULTIPLE_REJECTIONS' | 'HIGH_COMPLEXITY' | 'MANUAL';
  condition: any;
  escalateTo: UserRole;
  notificationMessage: string;
  priority: string;
}
