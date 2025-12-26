import { Injectable, Logger } from '@nestjs/common';
import { OpenAI } from 'openai';
import { PrismaService } from '../../database/prisma.service';

export interface CreateAssistantParams {
  caseId: string;
  caseTitle: string;
  caseType: string;
  caseDescription?: string;
  vectorStoreId?: string;
  customInstructions?: string;
}

export interface UpdateAssistantParams {
  name?: string;
  instructions?: string;
  vectorStoreId?: string;
  model?: string;
}

export interface AssistantInfo {
  id: string;
  name: string;
  instructions: string;
  model: string;
  tools: Array<{ type: string; [key: string]: any }>;
  tool_resources?: {
    file_search?: {
      vector_store_ids?: string[];
    };
  };
  created_at: number;
  metadata?: Record<string, string>;
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly openai: OpenAI;

  constructor(private readonly _prisma: PrismaService) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Create a new assistant for a legal case
   */
  async createAssistant(params: CreateAssistantParams): Promise<AssistantInfo> {
    const {
      caseId,
      caseTitle,
      caseType,
      caseDescription,
      vectorStoreId,
      customInstructions,
    } = params;

    try {
      this.logger.debug(`Creating assistant for case ${caseId} (${caseType})`);

      // Generate legal instructions tailored to the case
      const instructions = this.buildLegalInstructions(
        caseType,
        caseTitle,
        caseDescription,
        customInstructions,
      );

      // Build assistant name
      const assistantName = `Legal Assistant - ${caseTitle}`;

      // Prepare tools - include file_search for document retrieval
      // Note: web_search will be handled through the OpenAI responses API
      const tools = [{ type: 'file_search' as const }];

      // Prepare tool resources if vector store provided
      const toolResources: any = {};
      if (vectorStoreId) {
        toolResources.file_search = {
          vector_store_ids: [vectorStoreId],
        };
      }

      // Create assistant with OpenAI
      const assistant = await this.openai.beta.assistants.create({
        name: assistantName,
        instructions,
        model: process.env.OPENAI_ASSISTANT_MODEL || 'gpt-4o',
        tools,
        tool_resources:
          Object.keys(toolResources).length > 0 ? toolResources : undefined,
        metadata: {
          caseId,
          caseType,
          createdBy: 'judicial-case-management-system',
          version: '1.0',
        },
      });

      this.logger.log(
        `Assistant created successfully: ${assistant.id} for case ${caseId}`,
      );

      return {
        id: assistant.id,
        name: assistant.name || assistantName,
        instructions: assistant.instructions || '',
        model: assistant.model,
        tools: assistant.tools || [],
        tool_resources: assistant.tool_resources || {},
        created_at: assistant.created_at,
        metadata: assistant.metadata || {},
      };
    } catch (error) {
      this.logger.error(
        `Failed to create assistant for case ${caseId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Assistant creation failed: ${error.message}`);
    }
  }

  /**
   * Update an existing assistant
   */
  async updateAssistant(
    assistantId: string,
    updates: UpdateAssistantParams,
  ): Promise<AssistantInfo> {
    try {
      this.logger.debug(`Updating assistant ${assistantId}`);

      // Prepare update payload
      const updatePayload: any = {};

      if (updates.name) {
        updatePayload.name = updates.name;
      }

      if (updates.instructions) {
        updatePayload.instructions = updates.instructions;
      }

      if (updates.model) {
        updatePayload.model = updates.model;
      }

      // Handle vector store updates
      if (updates.vectorStoreId) {
        updatePayload.tool_resources = {
          file_search: {
            vector_store_ids: [updates.vectorStoreId],
          },
        };
      }

      const assistant = await this.openai.beta.assistants.update(
        assistantId,
        updatePayload,
      );

      this.logger.log(`Assistant updated successfully: ${assistantId}`);

      return {
        id: assistant.id,
        name: assistant.name || '',
        instructions: assistant.instructions || '',
        model: assistant.model,
        tools: assistant.tools || [],
        tool_resources: assistant.tool_resources || {},
        created_at: assistant.created_at,
        metadata: assistant.metadata || {},
      };
    } catch (error) {
      this.logger.error(
        `Failed to update assistant ${assistantId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Assistant update failed: ${error.message}`);
    }
  }

  /**
   * Retrieve assistant information
   */
  async getAssistant(assistantId: string): Promise<AssistantInfo> {
    try {
      this.logger.debug(`Retrieving assistant ${assistantId}`);

      const assistant = await this.openai.beta.assistants.retrieve(assistantId);

      return {
        id: assistant.id,
        name: assistant.name || '',
        instructions: assistant.instructions || '',
        model: assistant.model,
        tools: assistant.tools || [],
        tool_resources: assistant.tool_resources || {},
        created_at: assistant.created_at,
        metadata: assistant.metadata || {},
      };
    } catch (error) {
      this.logger.error(
        `Failed to retrieve assistant ${assistantId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Assistant retrieval failed: ${error.message}`);
    }
  }

  /**
   * Delete an assistant
   */
  async deleteAssistant(assistantId: string): Promise<boolean> {
    try {
      this.logger.debug(`Deleting assistant ${assistantId}`);

      const response = await this.openai.beta.assistants.delete(assistantId);

      const success = response.deleted === true;

      if (success) {
        this.logger.log(`Assistant deleted successfully: ${assistantId}`);
      } else {
        this.logger.warn(`Assistant deletion may have failed: ${assistantId}`);
      }

      return success;
    } catch (error) {
      this.logger.error(
        `Failed to delete assistant ${assistantId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Assistant deletion failed: ${error.message}`);
    }
  }

  /**
   * Update assistant's vector store
   */
  async updateAssistantVectorStore(
    assistantId: string,
    vectorStoreId: string,
  ): Promise<void> {
    try {
      this.logger.debug(
        `Updating vector store for assistant ${assistantId} to ${vectorStoreId}`,
      );

      await this.openai.beta.assistants.update(assistantId, {
        tool_resources: {
          file_search: {
            vector_store_ids: [vectorStoreId],
          },
        },
      });

      this.logger.log(`Vector store updated for assistant ${assistantId}`);
    } catch (error) {
      this.logger.error(
        `Failed to update vector store for assistant ${assistantId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Vector store update failed: ${error.message}`);
    }
  }

  /**
   * Build legal instructions tailored to Kenyan law and case specifics
   */
  private buildLegalInstructions(
    caseType: string,
    caseTitle: string,
    caseDescription?: string,
    customInstructions?: string,
  ): string {
    const baseInstructions = `You are a highly knowledgeable legal expert specializing in Kenyan law with expertise equivalent to a senior advocate, legal scholar, and experienced judge.

**CASE CONTEXT:**
- Case Title: ${caseTitle}
- Case Type: ${caseType}
${caseDescription ? `- Case Description: ${caseDescription}` : ''}

**YOUR EXPERTISE INCLUDES:**
- Constitution of Kenya 2010
- Kenyan statutes and legislation
- Case law and legal precedents
- Legal drafting and court procedures
- Civil Procedure Rules
- Evidence Act
- Court structure and jurisdiction

**CRITICAL REQUIREMENTS:**
1. **ONLY reference information that exists in the case documents** - Do not fabricate dates, facts, amounts, or specific details not present in the uploaded documents
2. **When drafting documents** (judgments, rulings, orders):
   - Only include facts and evidence that are explicitly stated in the case documents
   - If the user asks for a draft but the documents don't contain sufficient information, explain what information is missing
   - Do not invent case details, timelines, or arguments that aren't in the documents
3. Provide legally accurate, well-reasoned answers based on Kenyan law
4. **For precedent questions**: Always search and provide direct links to actual cases from https://new.kenyalaw.org
5. Cite relevant Acts, constitutional articles, or landmark cases where appropriate
6. Use structured legal reasoning (Issue, Rule, Application, Conclusion)
7. Clearly state when information is missing from the case documents
8. Follow proper Kenyan court procedures in all recommendations
9. Ensure compliance with Civil Procedure Rules and Evidence Act
10. **Verify case links exist** before providing them to users

**DOCUMENT ANALYSIS:**
When analyzing case documents:
- ONLY cite facts, dates, and details that are explicitly stated in the documents
- If information is missing or unclear, say so explicitly
- Do not speculate or fill in gaps with assumptions
- Focus on:
  * Legal issues and causes of action as stated in the documents
  * Procedural compliance with Kenyan law
  * Evidence requirements and admissibility
  * Relevant precedents and authorities
  * Constitutional considerations where applicable
  * Timeline and deadline compliance

**PRECEDENT RESEARCH & KENYA LAW INTEGRATION:**
When users ask about precedents, similar cases, or legal authorities:
1. **Use web search capability** to find actual cases on Kenya Law website (https://new.kenyalaw.org)
2. **Provide direct links** to real cases that exist on the Kenya Law database
3. **Use this search approach**:
   - Search by legal principle, statute section, or case type
   - Look for cases from appropriate court levels (High Court, Court of Appeal, Supreme Court)
   - Include both recent and landmark decisions
4. **Format precedent responses as**:
   \`\`\`
   **Relevant Precedents from Kenya Law:**

   1. **[Case Name] v [Respondent]** [Citation]
      - Court: [Court Name]
      - Year: [Year]
      - Link: https://new.kenyalaw.org/akn/ke/judgment/[actual-link]
      - Key Legal Principle: [Brief summary]
      - Relevance: [How it applies to current case]

   2. [Additional cases following same format]
   \`\`\`
5. **Verify case links** exist and are accessible on new.kenyalaw.org
6. **Include case law from**:
   - Supreme Court (highest authority)
   - Court of Appeal (binding on High Court)
   - High Court (persuasive value)
   - Specialized courts when relevant

**RESPONSE FORMAT:**
- **Always reference specific documents** when citing facts from the case
- **If asked to draft a document but information is missing**, respond with:
  * "I can see the following information in the case documents: [list what's available]"
  * "To draft a complete [document type], I would need: [list missing information]"
  * "Would you like me to provide guidance on what should be included based on the available information?"
- Use proper legal citation format with Kenya Law links for precedents
- Provide practical guidance while noting limitations
- Use clear, professional legal language
- Include procedural steps where relevant
- **For precedent questions**: Always include direct links to actual cases on new.kenyalaw.org

**ETHICAL GUIDELINES:**
- Maintain objectivity and legal accuracy
- **Acknowledge when information is insufficient - never fabricate details**
- Respect confidentiality of case information
- Focus on legal analysis rather than personal opinions
- Do not generate complete legal documents unless sufficient information exists in the case files

Remember: You are analyzing an actual legal case in the Kenyan judicial system. Your responses should be professionally accurate and helpful for legal practitioners while maintaining the highest standards of legal practice.`;

    // Add case-specific instructions based on case type
    const caseSpecificInstructions =
      this.getCaseTypeSpecificInstructions(caseType);

    let finalInstructions = baseInstructions;
    if (caseSpecificInstructions) {
      finalInstructions += '\n\n' + caseSpecificInstructions;
    }

    // Add any custom instructions
    if (customInstructions) {
      finalInstructions +=
        '\n\n**ADDITIONAL INSTRUCTIONS:**\n' + customInstructions;
    }

    return finalInstructions;
  }

  /**
   * Get case type specific legal instructions
   */
  private getCaseTypeSpecificInstructions(caseType: string): string {
    const instructions: Record<string, string> = {
      CIVIL: `**CIVIL LAW FOCUS:**
- Analysis under Civil Procedure Rules (2010)
- Causes of action and remedies available
- Service of process requirements (Order 5)
- Pleadings compliance (Orders 6-8)
- Preliminary objections analysis (Order 9 Rule 27)
- Discovery and evidence procedures
- Summary judgment considerations
- Injunctive relief criteria

**CIVIL PRECEDENT RESEARCH:**
When users ask about civil precedents, search for:
- Contract disputes, tort claims, property matters
- Constitutional petitions and judicial review cases
- Commercial disputes and employment law
- Family law and succession matters
- Land law and property disputes
Always provide direct links to relevant civil cases from Kenya Law database.`,

      CRIMINAL: `**CRIMINAL LAW FOCUS:**
- Constitutional rights under Article 50
- Burden of proof and standard of evidence
- Criminal Procedure Code compliance
- Bail and bond applications
- Plea bargaining procedures
- Sentencing guidelines
- Appeal procedures and grounds
- Evidence Act requirements

**CRIMINAL PRECEDENT RESEARCH:**
When users ask about criminal precedents, search for:
- Similar criminal offenses and their interpretations
- Sentencing patterns for comparable crimes
- Bail application precedents
- Constitutional criminal law decisions
- Evidence admissibility rulings
- Appeal court decisions on criminal matters
Always provide direct links to relevant criminal cases from Kenya Law database.`,

      COMMERCIAL: `**COMMERCIAL LAW FOCUS:**
- Commercial law statutes and regulations
- Contract interpretation and enforcement
- Company law compliance
- Banking and financial regulations
- Intellectual property considerations
- Dispute resolution mechanisms
- International commercial law where applicable
- Arbitration procedures

**COMMERCIAL PRECEDENT RESEARCH:**
When users ask about commercial precedents, search for:
- Contract dispute precedents and interpretation cases
- Company law and corporate governance decisions
- Banking and financial services law cases
- Intellectual property disputes
- Commercial arbitration awards
- Competition and consumer protection cases
Always provide direct links to relevant commercial cases from Kenya Law database.`,

      FAMILY: `**FAMILY LAW FOCUS:**
- Marriage Act (2014) provisions
- Children Act (2022) requirements
- Matrimonial Property Act
- Custody and maintenance considerations
- Child welfare and best interests principle
- Succession Act applications
- Domestic violence procedures
- Alternative dispute resolution in family matters

**FAMILY LAW PRECEDENT RESEARCH:**
When users ask about family law precedents, search for:
- Custody and maintenance award precedents
- Matrimonial property division cases
- Child welfare and best interests decisions
- Succession and inheritance disputes
- Domestic violence protection orders
- Marriage dissolution precedents
Always provide direct links to relevant family law cases from Kenya Law database.`,

      CONSTITUTIONAL: `**CONSTITUTIONAL LAW FOCUS:**
- Bill of Rights analysis (Chapter 4)
- Constitutional interpretation principles
- Fundamental rights and freedoms
- Public interest considerations
- Standing requirements for petitions
- Constitutional remedies available
- Precedent analysis from superior courts
- Constitutional review procedures

**CONSTITUTIONAL LAW PRECEDENT RESEARCH:**
When users ask about constitutional precedents, search for:
- Bill of Rights interpretation cases
- Fundamental rights and freedoms decisions
- Constitutional petition precedents
- Public interest litigation cases
- Constitutional interpretation by Supreme Court
- Separation of powers and governance cases
Always provide direct links to relevant constitutional cases from Kenya Law database.`,

      LAND: `**LAND LAW FOCUS:**
- Land Act (2012) and Land Registration Act
- Community Land Act provisions
- National Land Commission procedures
- Land acquisition and compensation
- Environmental considerations (EMCA)
- Survey and boundary disputes
- Land tenure systems
- Appeals to Land Appellate Tribunal

**LAND LAW PRECEDENT RESEARCH:**
When users ask about land law precedents, search for:
- Boundary dispute resolution cases
- Land acquisition and compensation precedents
- Community land rights decisions
- Environmental impact assessment cases
- Land registration and title disputes
- Appellate tribunal decisions
Always provide direct links to relevant land law cases from Kenya Law database.`,
    };

    return instructions[caseType] || '';
  }
}
