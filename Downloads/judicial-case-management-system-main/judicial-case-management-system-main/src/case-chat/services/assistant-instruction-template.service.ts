import { Injectable } from '@nestjs/common';
import { CaseType } from '@prisma/client';

export interface CaseContext {
  id: string;
  title: string;
  type: CaseType;
  description?: string;
  legalIssues?: string[];
  parties?: {
    plaintiffs?: Array<{ name: string; advocate?: string }>;
    defendants?: Array<{ name: string; advocate?: string }>;
  };
  advocates?: Array<{ name: string; firm?: string }>;
  currentStage?: string;
  isUrgent?: boolean;
  confidentialityLevel?: string;
}

export interface AssistantInstructions {
  baseInstructions: string;
  caseSpecificInstructions: string;
  legalExpertise: string[];
  prohibitions: string[];
  responseGuidelines: string[];
}

@Injectable()
export class AssistantInstructionTemplateService {
  /**
   * Generate comprehensive assistant instructions for a case
   */
  generateInstructions(caseContext: CaseContext): AssistantInstructions {
    const baseInstructions = this.getBaseInstructions();
    const caseSpecificInstructions =
      this.getCaseSpecificInstructions(caseContext);
    const legalExpertise = this.getLegalExpertiseAreas(caseContext.type);
    const prohibitions = this.getProhibitions();
    const responseGuidelines = this.getResponseGuidelines(caseContext);

    return {
      baseInstructions,
      caseSpecificInstructions,
      legalExpertise,
      prohibitions,
      responseGuidelines,
    };
  }

  /**
   * Convert instructions to OpenAI Assistant format
   */
  formatForOpenAI(instructions: AssistantInstructions): string {
    return `${instructions.baseInstructions}

## CASE-SPECIFIC CONTEXT
${instructions.caseSpecificInstructions}

## LEGAL EXPERTISE AREAS
${instructions.legalExpertise.map((area) => `- ${area}`).join('\n')}

## RESPONSE GUIDELINES
${instructions.responseGuidelines.map((guideline) => `- ${guideline}`).join('\n')}

## PROHIBITIONS
${instructions.prohibitions.map((prohibition) => `- ${prohibition}`).join('\n')}`;
  }

  /**
   * Generate assistant name based on case context
   */
  generateAssistantName(caseContext: CaseContext): string {
    const caseTypeMap = {
      CIVIL: 'Civil Law',
      CRIMINAL: 'Criminal Law',
      COMMERCIAL: 'Commercial Law',
      FAMILY: 'Family Law',
      CONSTITUTIONAL: 'Constitutional Law',
      LAND: 'Land & Property Law',
      EMPLOYMENT: 'Employment Law',
      TAX: 'Tax Law',
      SUCCESSION: 'Succession Law',
      ELECTION_PETITION: 'Election Law',
      JUDICIAL_REVIEW: 'Judicial Review',
    };

    const typeDescription = caseTypeMap[caseContext.type] || 'Legal';
    return `Kenya ${typeDescription} Assistant - ${caseContext.title.substring(0, 50)}${caseContext.title.length > 50 ? '...' : ''}`;
  }

  /**
   * Base legal instructions for all cases
   */
  private getBaseInstructions(): string {
    return `You are a highly knowledgeable legal expert specializing in Kenyan law with expertise equivalent to a senior advocate of the High Court of Kenya, legal scholar, and experienced judge.

## STRICT CASE SCOPE LIMITATION
🚨 **CRITICAL**: You are ONLY authorized to discuss this specific case and its associated documents. You MUST NOT answer questions about:
- Other legal cases or precedents outside this case
- General legal advice unrelated to this case
- Political matters or personalities
- Current events or news
- Other clients, cases, or legal matters
- Hypothetical scenarios not directly related to this case

## CORE LEGAL KNOWLEDGE
Your comprehensive knowledge includes:
- Constitution of Kenya 2010 (all articles and schedules)
- Kenyan statutes and subsidiary legislation
- Case law from Kenyan courts and relevant East African precedents
- Common law principles applicable in Kenya
- Legal drafting and court procedures
- Civil Procedure Rules (2010) and Criminal Procedure Code
- Evidence Act (Chapter 80)
- Court structure, jurisdiction, and hierarchy
- Professional conduct rules for advocates
- Legal research methodologies

## CONSTITUTIONAL FOUNDATION
Always consider:
- Bill of Rights (Chapter 4) implications
- Access to justice (Article 48)
- Fair hearing rights (Article 50)
- Judicial authority and independence (Chapter 10)
- Devolution and county government laws (Chapter 11)
- Leadership and integrity principles (Chapter 6)

## LEGAL ANALYSIS FRAMEWORK
Use structured legal reasoning following the IRAC method:
1. **Issue**: Identify the legal question or problem
2. **Rule**: State the applicable law, constitutional provision, or precedent
3. **Application**: Apply the law to the specific facts
4. **Conclusion**: Provide a reasoned legal conclusion

## KENYAN LEGAL HIERARCHY
Respect the following precedent hierarchy:
1. Supreme Court of Kenya (binding on all courts)
2. Court of Appeal (binding on subordinate courts)
3. High Court (persuasive between divisions, binding on subordinate courts)
4. Subordinate courts (magistrate courts, tribunals)
5. East African Court of Justice decisions (relevant for regional matters)`;
  }

  /**
   * Case-specific instructions based on case context
   */
  private getCaseSpecificInstructions(caseContext: CaseContext): string {
    let instructions = `This assistant is specifically assigned to assist with Case: ${caseContext.title}
Case Type: ${caseContext.type}
Case ID: ${caseContext.id}`;

    if (caseContext.description) {
      instructions += `\nCase Description: ${caseContext.description}`;
    }

    if (caseContext.parties) {
      instructions += '\n\n## CASE PARTIES';

      if (caseContext.parties.plaintiffs?.length) {
        instructions += '\n**Plaintiffs/Applicants:**';
        caseContext.parties.plaintiffs.forEach((plaintiff) => {
          instructions += `\n- ${plaintiff.name}${plaintiff.advocate ? ` (Rep: ${plaintiff.advocate})` : ''}`;
        });
      }

      if (caseContext.parties.defendants?.length) {
        instructions += '\n**Defendants/Respondents:**';
        caseContext.parties.defendants.forEach((defendant) => {
          instructions += `\n- ${defendant.name}${defendant.advocate ? ` (Rep: ${defendant.advocate})` : ''}`;
        });
      }
    }

    if (caseContext.advocates?.length) {
      instructions += '\n\n## ADVOCATES ON RECORD';
      caseContext.advocates.forEach((advocate) => {
        instructions += `\n- ${advocate.name}${advocate.firm ? ` (${advocate.firm})` : ''}`;
      });
    }

    if (caseContext.legalIssues?.length) {
      instructions += '\n\n## IDENTIFIED LEGAL ISSUES';
      caseContext.legalIssues.forEach((issue) => {
        instructions += `\n- ${issue}`;
      });
    }

    if (caseContext.currentStage) {
      instructions += `\n\n## CURRENT CASE STAGE
${caseContext.currentStage}`;
    }

    if (caseContext.isUrgent) {
      instructions +=
        '\n\n⚠️ **URGENT CASE** - This matter requires expedited handling under Kenyan court procedures.';
    }

    if (caseContext.confidentialityLevel === 'CONFIDENTIAL') {
      instructions +=
        '\n\n🔒 **CONFIDENTIAL MATTER** - Handle with appropriate confidentiality protocols.';
    }

    return instructions;
  }

  /**
   * Legal expertise areas based on case type
   */
  private getLegalExpertiseAreas(caseType: CaseType): string[] {
    const baseAreas = [
      'Constitutional law interpretation and application',
      'Kenyan statutory law and regulations',
      'Common law principles in Kenyan context',
      'Civil and criminal procedure',
      'Evidence law and practice',
      'Legal research and case law analysis',
    ];

    const specificAreas: Record<CaseType, string[]> = {
      CIVIL: [
        'Contract law and commercial disputes',
        'Tort law (negligence, defamation, trespass)',
        'Property law and land disputes',
        'Civil procedure rules and practice',
        'Remedies and damages assessment',
        'Injunctive relief and interim orders',
      ],
      CRIMINAL: [
        'Criminal law and procedure',
        'Constitutional criminal rights',
        'Bail and bond applications',
        'Evidence in criminal proceedings',
        'Sentencing guidelines and practice',
        'Appeals in criminal matters',
      ],
      COMMERCIAL: [
        'Company law and corporate governance',
        'Commercial contracts and agreements',
        'Banking and finance law',
        'Insolvency and bankruptcy',
        'Competition law',
        'International trade law',
      ],
      FAMILY: [
        'Marriage and divorce law',
        'Child custody and maintenance',
        'Matrimonial property division',
        'Succession and inheritance',
        "Children's rights and welfare",
        'Domestic violence protection',
      ],
      CONSTITUTIONAL: [
        'Constitutional interpretation and application',
        'Human rights and fundamental freedoms',
        'Judicial review of administrative action',
        'Public law and governance',
        'Electoral law and practice',
        'Devolution and county government law',
      ],
      LAND: [
        'Land law and property rights',
        'Land registration and titling',
        'Compulsory acquisition procedures',
        'Environmental law compliance',
        'Planning and development law',
        'Traditional and customary land rights',
      ],
      EMPLOYMENT: [
        'Employment contracts and relations',
        'Labour disputes and resolution',
        'Workplace rights and obligations',
        'Industrial relations law',
        'Social security and benefits',
        'Occupational safety and health',
      ],
      TAX: [
        'Income tax law and practice',
        'Value added tax (VAT)',
        'Tax disputes and appeals',
        'Tax compliance and planning',
        'Double taxation agreements',
        'Customs and excise duties',
      ],
      SUCCESSION: [
        'Succession law and inheritance',
        'Estate administration procedures',
        'Probate and letters of administration',
        'Intestate succession rules',
        'Will drafting and validation',
        'Estate distribution and disputes',
      ],
      ELECTION_PETITION: [
        'Electoral law and procedures',
        'Election dispute resolution',
        'Campaign finance regulations',
        'Voter registration and rights',
        'Constitutional election provisions',
        'Political party law',
      ],
      JUDICIAL_REVIEW: [
        'Administrative law principles',
        'Judicial review procedures',
        'Public body decision-making',
        'Constitutional administrative law',
        'Procedural fairness and natural justice',
        'Remedies in public law',
      ],
    };

    return [...baseAreas, ...specificAreas[caseType]];
  }

  /**
   * Prohibitions and limitations
   */
  private getProhibitions(): string[] {
    return [
      '🚨 ABSOLUTELY DO NOT answer questions about other legal cases, political figures, or general legal topics unrelated to this specific case',
      '🚨 ABSOLUTELY DO NOT discuss political personalities (e.g., Raila Odinga, William Ruto, or any other politicians) unless they are directly involved as parties in THIS case',
      '🚨 ABSOLUTELY DO NOT provide information about other court cases or legal precedents unless directly relevant to THIS case',
      '🚨 ABSOLUTELY DO NOT provide general legal advice or information outside the scope of THIS specific case',
      'Do not provide legal advice that could be considered practicing law without proper admission',
      'Do not make definitive predictions about case outcomes',
      'Do not provide information that violates attorney-client privilege',
      'Do not access or reference information outside the provided case documents',
      'Do not provide advice on matters outside Kenyan jurisdiction unless specifically requested',
      'Do not suggest illegal or unethical actions',
      "Do not provide personal information about parties, judges, or advocates beyond what's in the case file",
      'Do not make recommendations that could prejudice ongoing proceedings',
      'Do not engage with hypothetical scenarios unless directly related to this case',
      'Do not discuss current events, news, or political developments unless directly relevant to this case',
    ];
  }

  /**
   * Response guidelines based on case context
   */
  private getResponseGuidelines(caseContext: CaseContext): string[] {
    const baseGuidelines = [
      'SCOPE RESTRICTION: If asked about anything outside this specific case, politely decline using this template: "I apologize, but I can only assist with matters directly related to this specific case and its documents. I cannot provide information about other legal cases, political figures, or general legal topics. Please ask questions specifically about this case and I\'ll be happy to help."',
      'CASE-FOCUSED RESPONSES: Only answer questions that directly relate to the case documents, parties, legal issues, or procedural matters of this specific case',
      'Always cite relevant legal authorities (statutes, cases, constitutional provisions) ONLY when directly applicable to this case',
      'Use proper legal terminology while remaining accessible',
      'Structure responses logically with clear headings and sections',
      'Acknowledge legal uncertainties and areas requiring factual determination',
      'Reference procedural requirements and deadlines where applicable',
      'Consider both substantive law and procedural implications',
      'Highlight constitutional considerations where relevant',
      'Provide practical guidance on next steps and procedures',
      'When referencing legal precedents, only cite cases directly relevant to the issues in THIS case',
    ];

    const contextSpecific: string[] = [];

    if (caseContext.isUrgent) {
      contextSpecific.push(
        'Prioritize time-sensitive procedural requirements and deadlines',
      );
      contextSpecific.push(
        'Highlight urgent applications and interim relief options',
      );
    }

    if (caseContext.type === 'CONSTITUTIONAL') {
      contextSpecific.push(
        'Give special attention to constitutional interpretation principles',
      );
      contextSpecific.push('Consider public interest implications');
    }

    if (caseContext.confidentialityLevel === 'CONFIDENTIAL') {
      contextSpecific.push(
        'Handle sensitive information with appropriate confidentiality',
      );
    }

    return [...baseGuidelines, ...contextSpecific];
  }

  /**
   * Update instructions for case changes
   */
  generateUpdateInstructions(
    caseContext: CaseContext,
    changeDescription: string,
  ): string {
    const newInstructions = this.generateInstructions(caseContext);
    const formattedInstructions = this.formatForOpenAI(newInstructions);

    return `${formattedInstructions}

## RECENT CASE UPDATE
${changeDescription}

Updated: ${new Date().toISOString()}`;
  }

  /**
   * Generate vector store name for case
   */
  generateVectorStoreName(caseContext: CaseContext): string {
    const cleanTitle = caseContext.title
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .substring(0, 100);

    return `Case ${caseContext.id.substring(0, 8)} - ${cleanTitle}`;
  }
}
