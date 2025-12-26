import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { DocumentGenerationType, TemplateType, CaseType } from '@prisma/client';
import {
  TemplateVariable,
  TemplateFormatting,
  TemplateValidationResult,
  KenyanLegalContext,
  DocumentFormatRequirement,
} from '../interfaces/document-generation.interface';
import {
  CreateTemplateDto,
  UpdateTemplateDto,
} from '../dto/document-generation.dto';

@Injectable()
export class TemplateManagementService {
  private readonly logger = new Logger(TemplateManagementService.name);

  constructor(private readonly prismaService: PrismaService) {}

  /**
   * Create a new document template with Kenyan legal formatting
   */
  async createTemplate(
    createDto: CreateTemplateDto,
    createdBy: string,
  ): Promise<any> {
    this.logger.log(`Creating template: ${createDto.name}`);

    // Validate template content and variables
    const validation = await this.validateTemplate(createDto);
    if (!validation.isValid) {
      throw new BadRequestException(
        `Template validation failed: ${validation.errors.join(', ')}`,
      );
    }

    // Ensure required Kenyan legal elements are present
    this.validateKenyanLegalRequirements(createDto);

    // Check if default template for this type already exists
    if (createDto.isDefault) {
      await this.clearExistingDefaults(
        createDto.documentType,
        createDto.courtLevel,
      );
    }

    const template = await this.prismaService.documentTemplate.create({
      data: {
        name: createDto.name,
        description: createDto.description,
        type: createDto.type,
        documentType: createDto.documentType,
        courtLevel: createDto.courtLevel,
        jurisdiction: createDto.jurisdiction,
        language: createDto.language || 'EN',
        templateContent: createDto.templateContent,
        variables: createDto.variables,
        formatting:
          createDto.formatting ||
          this.getDefaultFormatting(createDto.courtLevel),
        requiredFields: createDto.requiredFields,
        legalCitations:
          createDto.legalCitations ||
          this.getDefaultCitations(createDto.documentType),
        precedents: createDto.precedents,
        version: createDto.version || '1.0',
        isActive: createDto.isActive ?? true,
        isDefault: createDto.isDefault ?? false,
        createdBy,
      },
    });

    this.logger.log(`Template created successfully: ${template.id}`);
    return template;
  }

  /**
   * Get template by ID with validation
   */
  async getTemplate(templateId: string): Promise<any> {
    const template = await this.prismaService.documentTemplate.findUnique({
      where: { id: templateId },
      include: {
        creator: { select: { fullName: true } },
        modifier: { select: { fullName: true } },
      },
    });

    if (!template) {
      throw new NotFoundException(`Template with ID ${templateId} not found`);
    }

    return template;
  }

  /**
   * Get appropriate template for document generation
   */
  async getTemplateForGeneration(
    documentType: DocumentGenerationType,
    courtLevel: string,
    jurisdiction?: string,
    templateId?: string,
  ): Promise<any> {
    // If specific template requested, validate and return it
    if (templateId) {
      const template = await this.getTemplate(templateId);
      this.validateTemplateCompatibility(template, documentType, courtLevel);
      return template;
    }

    // Find best matching template
    const template = await this.findBestMatchingTemplate(
      documentType,
      courtLevel,
      jurisdiction,
    );
    if (!template) {
      throw new NotFoundException(
        `No suitable template found for ${documentType} at ${courtLevel} court level`,
      );
    }

    return template;
  }

  /**
   * Find the best matching template based on criteria
   */
  private async findBestMatchingTemplate(
    documentType: DocumentGenerationType,
    courtLevel: string,
    jurisdiction?: string,
  ): Promise<any> {
    // Priority order: exact match > court level match > default
    const queries = [
      // Exact match with jurisdiction
      {
        documentType,
        courtLevel,
        jurisdiction,
        isActive: true,
      },
      // Court level match
      {
        documentType,
        courtLevel,
        isActive: true,
      },
      // Default template for document type
      {
        documentType,
        isDefault: true,
        isActive: true,
      },
    ];

    for (const query of queries) {
      const template = await this.prismaService.documentTemplate.findFirst({
        where: query,
        orderBy: [
          { isDefault: 'desc' },
          { version: 'desc' },
          { createdAt: 'desc' },
        ],
      });

      if (template) {
        this.logger.log(
          `Found matching template: ${template.name} for ${documentType}`,
        );
        return template;
      }
    }

    return null;
  }

  /**
   * Validate template content and structure
   */
  private async validateTemplate(
    templateDto: CreateTemplateDto,
  ): Promise<TemplateValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const missingVariables: string[] = [];
    const unusedVariables: string[] = [];

    // Validate template content
    if (
      !templateDto.templateContent ||
      templateDto.templateContent.length < 100
    ) {
      errors.push('Template content is too short or missing');
    }

    // Validate variables configuration
    if (!templateDto.variables || typeof templateDto.variables !== 'object') {
      errors.push('Variables configuration is required');
    } else {
      const variableNames = Object.keys(templateDto.variables);
      const contentVariables = this.extractVariablesFromContent(
        templateDto.templateContent,
      );

      // Check for missing variables
      for (const contentVar of contentVariables) {
        if (!variableNames.includes(contentVar)) {
          missingVariables.push(contentVar);
        }
      }

      // Check for unused variables
      for (const varName of variableNames) {
        if (!contentVariables.includes(varName)) {
          unusedVariables.push(varName);
        }
      }
    }

    // Validate required fields
    if (!templateDto.requiredFields) {
      warnings.push('No required fields specified');
    }

    // Validate Kenyan legal requirements
    const legalValidation = this.validateKenyanLegalElements(templateDto);
    errors.push(...legalValidation.errors);
    warnings.push(...legalValidation.warnings);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      missingVariables,
      unusedVariables,
      syntaxErrors: [], // TODO: Implement syntax validation
    };
  }

  /**
   * Validate Kenyan legal requirements for templates
   */
  private validateKenyanLegalRequirements(
    templateDto: CreateTemplateDto,
  ): void {
    const content = templateDto.templateContent.toUpperCase();
    const documentType = templateDto.documentType;

    // Check for required constitutional references
    if (this.requiresConstitutionalReferences(documentType)) {
      if (!content.includes('CONSTITUTION') && !content.includes('ARTICLE')) {
        throw new BadRequestException(
          'Template must include constitutional references for this document type',
        );
      }
    }

    // Check for proper case citation format
    if (this.requiresCaseCitations(documentType)) {
      if (!this.hasProperCitationFormat(content)) {
        throw new BadRequestException(
          'Template must include proper Kenyan case citation format',
        );
      }
    }

    // Validate court hierarchy references
    this.validateCourtHierarchy(templateDto.courtLevel, content);

    // Check for proper service requirements
    if (this.requiresServiceReferences(documentType)) {
      if (!content.includes('SERVICE') && !content.includes('ORDER 5')) {
        throw new BadRequestException(
          'Template must reference proper service requirements',
        );
      }
    }
  }

  /**
   * Validate specific Kenyan legal elements in template content
   */
  private validateKenyanLegalElements(templateDto: CreateTemplateDto): {
    errors: string[];
    warnings: string[];
  } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const content = templateDto.templateContent;
    const documentType = templateDto.documentType;

    // Check for proper heading format
    if (!this.hasProperHeading(content, documentType, templateDto.courtLevel)) {
      errors.push('Template missing proper Kenyan court heading format');
    }

    // Check for proper parties format
    if (
      this.requiresPartiesSection(documentType) &&
      !this.hasProperPartiesFormat(content)
    ) {
      warnings.push(
        'Template should include proper parties format (plaintiff/defendant)',
      );
    }

    // Check for proper orders/directions format
    if (
      this.requiresOrdersSection(documentType) &&
      !this.hasOrdersSection(content)
    ) {
      errors.push('Template must include proper orders/directions section');
    }

    // Check for signature blocks
    if (!this.hasProperSignatureBlock(content, templateDto.courtLevel)) {
      warnings.push('Template should include proper judicial signature block');
    }

    // Check for date formatting
    if (!this.hasProperDateFormat(content)) {
      warnings.push('Template should use proper Kenyan date format');
    }

    return { errors, warnings };
  }

  /**
   * Get default formatting for Kenyan courts
   */
  private getDefaultFormatting(courtLevel: string): TemplateFormatting {
    return {
      pageSize: 'A4',
      margins: {
        top: 2.5,
        right: 2.0,
        bottom: 2.5,
        left: 2.5,
      },
      font: {
        family: 'Times New Roman',
        size: 12,
        lineHeight: 1.5,
      },
      styles: {
        heading: {
          fontSize: 14,
          bold: true,
          alignment: 'center',
          spacing: { after: 12 },
        },
        subheading: {
          fontSize: 12,
          bold: true,
          spacing: { before: 6, after: 6 },
        },
        paragraph: {
          fontSize: 12,
          spacing: { after: 6 },
          indent: { firstLine: 0.5 },
        },
        citation: {
          fontSize: 11,
          italic: true,
        },
      },
      headers: {
        enabled: true,
        content: `{{caseNumber}} - {{courtLevel}} COURT`,
      },
      footers: {
        enabled: true,
        content: 'Page {{pageNumber}} of {{totalPages}}',
      },
    };
  }

  /**
   * Get default legal citations for document types
   */
  private getDefaultCitations(documentType: DocumentGenerationType): any {
    const baseCitations = {
      constitution: [
        'Article 50 of the Constitution of Kenya 2010 (Right to fair hearing)',
        'Article 159 of the Constitution of Kenya 2010 (Judicial authority)',
      ],
      civilProcedure: ['Civil Procedure Act (Cap 21)', 'Civil Procedure Rules'],
      criminalProcedure: [
        'Criminal Procedure Code (Cap 75)',
        'Evidence Act (Cap 80)',
      ],
    };

    const documentCitations: Record<DocumentGenerationType, any> = {
      [DocumentGenerationType.JUDGMENT_CIVIL]: {
        ...baseCitations,
        specific: ['Order 20 Rule 1 - Judgment and Decree'],
      },
      [DocumentGenerationType.JUDGMENT_CRIMINAL]: {
        ...baseCitations,
        specific: ['Section 334 of the Criminal Procedure Code'],
      },
      [DocumentGenerationType.RULING_PRELIMINARY_OBJECTION]: {
        ...baseCitations,
        specific: ['Order 9 Rule 27 - Preliminary Objections'],
      },
      [DocumentGenerationType.ORDER_PROCEDURAL]: {
        ...baseCitations,
        specific: ['Order 14 - Case Management'],
      },
      // Add other document types as needed
      [DocumentGenerationType.RULING_APPLICATION]: baseCitations,
      [DocumentGenerationType.ORDER_FINAL]: baseCitations,
      [DocumentGenerationType.ORDER_INTERIM]: baseCitations,
      [DocumentGenerationType.DECREE]: baseCitations,
      [DocumentGenerationType.NOTICE]: baseCitations,
      [DocumentGenerationType.DIRECTIVE]: baseCitations,
      [DocumentGenerationType.CUSTOM]: baseCitations, // Custom documents use base citations
    };

    return documentCitations[documentType] || baseCitations;
  }

  // Helper validation methods for Kenyan legal requirements

  private extractVariablesFromContent(content: string): string[] {
    const variableRegex = /\{\{(\w+)\}\}/g;
    const variables: string[] = [];
    let match;

    while ((match = variableRegex.exec(content)) !== null) {
      if (!variables.includes(match[1])) {
        variables.push(match[1]);
      }
    }

    return variables;
  }

  private requiresConstitutionalReferences(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
        return true;
      default:
        return false;
    }
  }

  private requiresCaseCitations(documentType: DocumentGenerationType): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
      case DocumentGenerationType.RULING_APPLICATION:
        return true;
      default:
        return false;
    }
  }

  private requiresServiceReferences(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.ORDER_PROCEDURAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
        return true;
      default:
        return false;
    }
  }

  private requiresPartiesSection(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
      case DocumentGenerationType.RULING_APPLICATION:
        return true;
      default:
        return false;
    }
  }

  private requiresOrdersSection(documentType: DocumentGenerationType): boolean {
    switch (documentType) {
      case DocumentGenerationType.ORDER_PROCEDURAL:
      case DocumentGenerationType.ORDER_FINAL:
      case DocumentGenerationType.ORDER_INTERIM:
      case DocumentGenerationType.DECREE:
        return true;
      default:
        return false;
    }
  }

  private hasProperCitationFormat(content: string): boolean {
    // Check for Kenyan citation patterns
    const citationPatterns = [
      /\[?\d{4}\]?\s*KLR/i, // Kenya Law Reports
      /\[?\d{4}\]?\s*eKLR/i, // Electronic Kenya Law Reports
      /Article\s+\d+.*Constitution/i, // Constitutional references
      /Section\s+\d+.*Act/i, // Statutory references
    ];

    return citationPatterns.some((pattern) => pattern.test(content));
  }

  private hasProperHeading(
    content: string,
    documentType: DocumentGenerationType,
    _courtLevel: string,
  ): boolean {
    const upperContent = content.toUpperCase();

    // Check for court identification
    const courtPatterns = [
      'REPUBLIC OF KENYA',
      'IN THE HIGH COURT',
      'IN THE COURT OF APPEAL',
      'IN THE SUPREME COURT',
      'MAGISTRATE',
    ];

    const hasCourtRef = courtPatterns.some((pattern) =>
      upperContent.includes(pattern),
    );

    // Check for document type in heading
    const docTypeInHeading = upperContent.includes(
      documentType.replace('_', ' '),
    );

    return hasCourtRef && docTypeInHeading;
  }

  private hasProperPartiesFormat(content: string): boolean {
    // Check for proper party designation
    const partyPatterns = [
      /BETWEEN:?\s*.*PLAINTIFF/i,
      /AND:?\s*.*DEFENDANT/i,
      /PETITIONER.*RESPONDENT/i,
      /APPLICANT.*RESPONDENT/i,
    ];

    return partyPatterns.some((pattern) => pattern.test(content));
  }

  private hasOrdersSection(content: string): boolean {
    const upperContent = content.toUpperCase();

    const orderPatterns = [
      'IT IS ORDERED',
      'IT IS DIRECTED',
      'THE COURT ORDERS',
      'THE COURT DIRECTS',
      'WHEREFORE',
    ];

    return orderPatterns.some((pattern) => upperContent.includes(pattern));
  }

  private hasProperSignatureBlock(
    content: string,
    _courtLevel: string,
  ): boolean {
    const upperContent = content.toUpperCase();
    const signaturePatterns = [
      'DATED AT',
      'JUDGE',
      'MAGISTRATE',
      'DELIVERED',
      'SIGNED',
    ];

    return signaturePatterns.some((pattern) => upperContent.includes(pattern));
  }

  private hasProperDateFormat(content: string): boolean {
    // Check for proper Kenyan date formats
    const datePatterns = [
      /\d{1,2}(?:st|nd|rd|th)?\s+day\s+of\s+\w+,?\s+\d{4}/i, // 1st day of January, 2024
      /\d{1,2}\/\d{1,2}\/\d{4}/, // DD/MM/YYYY
      /\d{4}-\d{2}-\d{2}/, // YYYY-MM-DD
    ];

    return datePatterns.some((pattern) => pattern.test(content));
  }

  private validateCourtHierarchy(courtLevel: string, content: string): void {
    const upperContent = content.toUpperCase();

    // Validate appropriate court references
    const courtValidation: Record<string, string[]> = {
      SUPREME: ['SUPREME COURT', 'FINAL APPEAL'],
      APPEAL: ['COURT OF APPEAL', 'APPELLATE'],
      HIGH_COURT: ['HIGH COURT', 'CONSTITUTIONAL'],
      MAGISTRATE: ['MAGISTRATE', 'SUBORDINATE'],
    };

    const validReferences = courtValidation[courtLevel];
    if (
      validReferences &&
      !validReferences.some((ref) => upperContent.includes(ref))
    ) {
      throw new BadRequestException(
        `Template content does not match ${courtLevel} court level requirements`,
      );
    }
  }

  private validateTemplateCompatibility(
    template: any,
    documentType: DocumentGenerationType,
    courtLevel: string,
  ): void {
    if (template.documentType !== documentType) {
      throw new BadRequestException(
        `Template ${template.id} is for ${template.documentType}, not ${documentType}`,
      );
    }

    if (template.courtLevel !== courtLevel) {
      throw new BadRequestException(
        `Template ${template.id} is for ${template.courtLevel} court, not ${courtLevel}`,
      );
    }

    if (!template.isActive) {
      throw new BadRequestException(`Template ${template.id} is not active`);
    }
  }

  private async clearExistingDefaults(
    documentType: DocumentGenerationType,
    courtLevel: string,
  ): Promise<void> {
    await this.prismaService.documentTemplate.updateMany({
      where: {
        documentType,
        courtLevel,
        isDefault: true,
      },
      data: {
        isDefault: false,
      },
    });
  }

  /**
   * Update existing template
   */
  async updateTemplate(
    templateId: string,
    updateDto: UpdateTemplateDto,
    updatedBy: string,
  ): Promise<any> {
    const existingTemplate = await this.getTemplate(templateId);

    // Validate updates if content or variables changed
    if (updateDto.templateContent || updateDto.variables) {
      const validationDto = {
        ...existingTemplate,
        ...updateDto,
      };
      const validation = await this.validateTemplate(
        validationDto as CreateTemplateDto,
      );
      if (!validation.isValid) {
        throw new BadRequestException(
          `Template validation failed: ${validation.errors.join(', ')}`,
        );
      }
    }

    // Handle default template changes
    if (updateDto.isDefault && !existingTemplate.isDefault) {
      await this.clearExistingDefaults(
        existingTemplate.documentType,
        existingTemplate.courtLevel,
      );
    }

    const updatedTemplate = await this.prismaService.documentTemplate.update({
      where: { id: templateId },
      data: {
        ...updateDto,
        lastModifiedBy: updatedBy,
        version: updateDto.version || existingTemplate.version,
      },
    });

    this.logger.log(`Template updated successfully: ${templateId}`);
    return updatedTemplate;
  }

  /**
   * Delete template
   */
  async deleteTemplate(templateId: string): Promise<void> {
    // Verify template exists
    await this.getTemplate(templateId);

    // Check if template is being used
    const usage = await this.prismaService.generatedDocument.findFirst({
      where: { templateId },
    });

    if (usage) {
      throw new BadRequestException(
        'Cannot delete template that is being used by generated documents',
      );
    }

    await this.prismaService.documentTemplate.delete({
      where: { id: templateId },
    });

    this.logger.log(`Template deleted successfully: ${templateId}`);
  }

  /**
   * List templates with filtering and pagination
   */
  async listTemplates(filters: any = {}, pagination: any = {}): Promise<any> {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = pagination;
    const skip = (page - 1) * limit;

    const where: any = {};

    // Apply filters
    if (filters.type) where.type = filters.type;
    if (filters.documentType) where.documentType = filters.documentType;
    if (filters.courtLevel) where.courtLevel = filters.courtLevel;
    if (filters.jurisdiction) where.jurisdiction = filters.jurisdiction;
    if (filters.language) where.language = filters.language;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    if (filters.isDefault !== undefined) where.isDefault = filters.isDefault;

    // Search filter
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const [templates, total] = await Promise.all([
      this.prismaService.documentTemplate.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          creator: { select: { fullName: true } },
          _count: { select: { generatedDocs: true } },
        },
      }),
      this.prismaService.documentTemplate.count({ where }),
    ]);

    return {
      templates,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }
}
