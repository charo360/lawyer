import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  HttpCode,
  HttpStatus,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { CasesService } from './cases.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { PrecedentAnalyzerService } from '../legal-research/services/precedent-analyzer.service';
import { DocumentsService } from '../documents/documents.service';
import { CaseAnalyzerService } from '../ai/services/case-analyzer.service';
import { PrismaService } from '../database/prisma.service';
import { KenyaLawResearchQueueService } from '../queue/services/kenya-law-research-queue.service';
import { ElevenLabsService } from '../meeting-transcription/services/elevenlabs.service';
import {
  UpdateCaseDto,
  AssignJudgeDto,
  CaseSearchQueryDto,
  CaseResponseDto,
  CaseDetailResponseDto,
  CaseStatsResponseDto,
  CasesListResponseDto,
  BulkAssignJudgeDto,
  BulkStatusUpdateDto,
  BulkArchiveDto,
  BulkOperationResultDto,
} from './dto/case.dto';

@Controller('cases')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CasesController {
  private readonly logger = new Logger(CasesController.name);

  constructor(
    private readonly casesService: CasesService,
    private readonly precedentAnalyzer: PrecedentAnalyzerService,
    private readonly documentsService: DocumentsService,
    private readonly caseAnalyzerService: CaseAnalyzerService,
    private readonly prismaService: PrismaService,
    private readonly kenyaLawResearchQueue: KenyaLawResearchQueueService,
    private readonly elevenLabsService: ElevenLabsService,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.CLERK, UserRole.JUDGE)
  async findAll(
    @Query() query: CaseSearchQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CasesListResponseDto> {
    const { page, limit, sortBy, sortOrder, ...filters } = query;

    // Convert date strings to Date objects if provided
    const processedFilters = {
      ...filters,
      fromFilingDate: filters.fromFilingDate
        ? new Date(filters.fromFilingDate)
        : undefined,
      toFilingDate: filters.toFilingDate
        ? new Date(filters.toFilingDate)
        : undefined,
      fromRulingDeadline: filters.fromRulingDeadline
        ? new Date(filters.fromRulingDeadline)
        : undefined,
      toRulingDeadline: filters.toRulingDeadline
        ? new Date(filters.toRulingDeadline)
        : undefined,
    };

    return this.casesService.findAll(
      processedFilters,
      { page, limit, sortBy, sortOrder },
      user.role,
      user.id,
    );
  }

  @Get('stats')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  async getCaseStats(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CaseStatsResponseDto> {
    // Judges can only see their own stats
    const judgeId = user.role === UserRole.JUDGE ? user.id : undefined;
    return this.casesService.getCaseStats(judgeId);
  }

  @Get('my-cases')
  @Roles(UserRole.JUDGE)
  async getMyCases(
    @Query() query: CaseSearchQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CasesListResponseDto> {
    const { page, limit, sortBy, sortOrder, ...filters } = query;

    // Convert date strings to Date objects if provided
    const processedFilters = {
      ...filters,
      judgeId: user.id, // Force filter to only show current judge's cases
      fromFilingDate: filters.fromFilingDate
        ? new Date(filters.fromFilingDate)
        : undefined,
      toFilingDate: filters.toFilingDate
        ? new Date(filters.toFilingDate)
        : undefined,
      fromRulingDeadline: filters.fromRulingDeadline
        ? new Date(filters.fromRulingDeadline)
        : undefined,
      toRulingDeadline: filters.toRulingDeadline
        ? new Date(filters.toRulingDeadline)
        : undefined,
    };

    return this.casesService.findAll(
      processedFilters,
      { page, limit, sortBy, sortOrder },
      user.role,
      user.id,
    );
  }

  @Get('urgent')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.CLERK, UserRole.JUDGE)
  async getUrgentCases(
    @Query() query: CaseSearchQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CasesListResponseDto> {
    const { page, limit, sortBy, sortOrder, ...filters } = query;

    // Force urgent filter
    const processedFilters = {
      ...filters,
      isUrgent: true,
      judgeId: user.role === UserRole.JUDGE ? user.id : filters.judgeId,
      fromFilingDate: filters.fromFilingDate
        ? new Date(filters.fromFilingDate)
        : undefined,
      toFilingDate: filters.toFilingDate
        ? new Date(filters.toFilingDate)
        : undefined,
      fromRulingDeadline: filters.fromRulingDeadline
        ? new Date(filters.fromRulingDeadline)
        : undefined,
      toRulingDeadline: filters.toRulingDeadline
        ? new Date(filters.toRulingDeadline)
        : undefined,
    };

    return this.casesService.findAll(
      processedFilters,
      { page, limit, sortBy, sortOrder },
      user.role,
      user.id,
    );
  }

  @Get('overdue')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  async getOverdueCases(
    @Query() query: CaseSearchQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CasesListResponseDto> {
    const { page, limit, sortBy, sortOrder, ...filters } = query;

    // Filter for overdue cases (ruling deadline passed)
    const processedFilters = {
      ...filters,
      toRulingDeadline: new Date(), // Cases with deadline before today
      judgeId: user.role === UserRole.JUDGE ? user.id : filters.judgeId,
      fromFilingDate: filters.fromFilingDate
        ? new Date(filters.fromFilingDate)
        : undefined,
      toFilingDate: filters.toFilingDate
        ? new Date(filters.toFilingDate)
        : undefined,
      fromRulingDeadline: filters.fromRulingDeadline
        ? new Date(filters.fromRulingDeadline)
        : undefined,
    };

    return this.casesService.findAll(
      processedFilters,
      { page, limit, sortBy, sortOrder },
      user.role,
      user.id,
    );
  }

  @Get('unassigned')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  async getUnassignedCases(
    @Query() query: CaseSearchQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CasesListResponseDto> {
    const { page, limit, sortBy, sortOrder, ...filters } = query;

    // Filter for unassigned cases
    const processedFilters = {
      ...filters,
      status: 'FILED' as any, // Cases that haven't been assigned to a judge yet
      fromFilingDate: filters.fromFilingDate
        ? new Date(filters.fromFilingDate)
        : undefined,
      toFilingDate: filters.toFilingDate
        ? new Date(filters.toFilingDate)
        : undefined,
      fromRulingDeadline: filters.fromRulingDeadline
        ? new Date(filters.fromRulingDeadline)
        : undefined,
      toRulingDeadline: filters.toRulingDeadline
        ? new Date(filters.toRulingDeadline)
        : undefined,
    };

    return this.casesService.findAll(
      processedFilters,
      {
        page,
        limit,
        sortBy,
        sortOrder,
      },
      user.role,
      user.id,
    );
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.CLERK, UserRole.JUDGE)
  async findOne(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CaseDetailResponseDto> {
    // Get case details
    const caseDetail = await this.casesService.findOne(id, user.role, user.id);

    // Get precedents automatically found by the system
    const precedents = await this.precedentAnalyzer.getCasePrecedents(id);

    // Return enhanced case details with precedents
    return {
      ...caseDetail,
      precedents: precedents || [],
      precedentCount: precedents?.length || 0,
    };
  }

  @Post(':id/reconcile-extraction-status')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.CLERK, UserRole.JUDGE)
  async reconcileExtractionStatus(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{
    updated: boolean;
    before: {
      extractionsCompleted: number;
      extractionsTotal: number;
      extractionStatus: string;
    };
    after: {
      extractionsCompleted: number;
      extractionsTotal: number;
      extractionStatus: string;
    };
  }> {
    // Verify user has access to this case
    await this.casesService.findOne(id, user.role, user.id);

    // Reconcile extraction status
    return this.casesService.reconcileExtractionStatus(id);
  }

  @Put(':id')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  async updateCase(
    @Param('id', ParseCuidPipe) id: string,
    @Body() updateCaseDto: UpdateCaseDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<CaseResponseDto> {
    // Convert date strings to Date objects if provided
    const updateData = {
      ...updateCaseDto,
      nextHearingDate: updateCaseDto.nextHearingDate
        ? new Date(updateCaseDto.nextHearingDate)
        : undefined,
    };

    return this.casesService.update(id, updateData, currentUserId);
  }

  @Patch(':id/assign-judge')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  @HttpCode(HttpStatus.OK)
  async assignJudge(
    @Param('id', ParseCuidPipe) id: string,
    @Body() assignJudgeDto: AssignJudgeDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<CaseResponseDto> {
    return this.casesService.assignJudge(
      id,
      {
        judgeId: assignJudgeDto.judgeId,
        courtRoom: assignJudgeDto.courtRoom,
        assignmentReason: assignJudgeDto.assignmentReason,
      },
      currentUserId,
    );
  }

  @Patch(':id/unassign-judge')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  @HttpCode(HttpStatus.OK)
  async unassignJudge(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<CaseResponseDto> {
    return this.casesService.update(
      id,
      {
        judgeId: null as any, // Unassign the judge
      },
      currentUserId,
    );
  }

  @Patch(':id/urgency')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.OK)
  async updateUrgency(
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: { isUrgent: boolean; reason?: string },
    @CurrentUser('id') currentUserId: string,
  ): Promise<CaseResponseDto> {
    return this.casesService.update(
      id,
      {
        isUrgent: body.isUrgent,
      },
      currentUserId,
    );
  }

  @Patch(':id/hearing-date')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.OK)
  async updateHearingDate(
    @Param('id', ParseCuidPipe) id: string,
    @Body() body: { nextHearingDate: string },
    @CurrentUser('id') currentUserId: string,
  ): Promise<CaseResponseDto> {
    return this.casesService.update(
      id,
      {
        nextHearingDate: new Date(body.nextHearingDate),
      },
      currentUserId,
    );
  }

  @Get(':id/timeline')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.CLERK, UserRole.JUDGE)
  async getCaseTimeline(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // Get the case with all its activities, hearings, and documents
    const caseDetail = await this.casesService.findOne(id, user.role, user.id);

    // Build timeline from various sources
    const timeline = [
      {
        type: 'case_filed',
        date: caseDetail.filingDate,
        title: 'Case Filed',
        description: `Case ${caseDetail.caseNumber} filed`,
      },
      ...(caseDetail.activities?.map((activity) => ({
        type: 'activity',
        date: activity.createdAt,
        title: activity.action,
        description:
          activity.description ||
          `Action performed by ${activity.user.fullName}`,
        user: activity.user.fullName,
      })) || []),
      ...(caseDetail.hearings?.map((hearing) => ({
        type: 'hearing',
        date: hearing.scheduledDateTime,
        title: `${hearing.hearingType} Hearing`,
        description:
          hearing.purpose || `Hearing scheduled in ${hearing.courtroom}`,
        status: hearing.status,
      })) || []),
    ];

    // Sort timeline by date
    timeline.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );

    return {
      caseId: id,
      caseNumber: caseDetail.caseNumber,
      timeline: timeline.slice(0, 50), // Limit to last 50 events
    };
  }

  @Get(':id/documents')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.CLERK, UserRole.JUDGE)
  async getCaseDocuments(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    const caseDetail = await this.casesService.findOne(id, user.role, user.id);

    return {
      caseId: id,
      caseNumber: caseDetail.caseNumber,
      documents: caseDetail.documents || [],
      totalDocuments: caseDetail.documents?.length || 0,
    };
  }

  @Get(':id/hearings')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.CLERK, UserRole.JUDGE)
  async getCaseHearings(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    const caseDetail = await this.casesService.findOne(id, user.role, user.id);

    return {
      caseId: id,
      caseNumber: caseDetail.caseNumber,
      hearings: caseDetail.hearings || [],
      totalHearings: caseDetail.hearings?.length || 0,
      nextHearing: caseDetail.nextHearingDate,
    };
  }

  @Post(':id/documents')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  @UseInterceptors(FilesInterceptor('files', 10))
  @HttpCode(HttpStatus.CREATED)
  async uploadDocumentsToCase(
    @Param('id', ParseCuidPipe) caseId: string,
    @UploadedFiles() files: any[],
    @Body()
    body: {
      documentType: string;
      category?: string;
      title?: string;
      description?: string;
      confidentialityLevel?: string;
    },
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // First verify case access
    await this.casesService.findOne(caseId, user.role, user.id);

    // Validate required fields
    if (!files || files.length === 0) {
      throw new BadRequestException('At least one file must be provided');
    }

    if (!body.documentType) {
      throw new BadRequestException('Document type is required');
    }

    // Forward to documents service with caseId pre-filled
    if (files.length === 1) {
      const file = files[0];
      const result = await this.documentsService.uploadDocument({
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
        caseId: caseId, // Pre-filled from URL parameter
        documentType: body.documentType as any,
        category: body.category,
        title: body.title,
        description: body.description,
        confidentialityLevel: body.confidentialityLevel,
        uploadedById: user.id,
      });

      return {
        document: result,
        caseId: caseId,
        message: `Document uploaded to case successfully`,
      };
    } else {
      const filesData = files.map((file) => ({
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      }));

      const result = await this.documentsService.uploadMultipleDocuments(
        filesData,
        caseId, // Pre-filled from URL parameter
        body.documentType as any,
        user.id,
        {
          category: body.category,
          confidentialityLevel: body.confidentialityLevel,
        },
      );

      return {
        ...result,
        caseId: caseId,
        message: `${result.successCount} documents uploaded to case successfully`,
      };
    }
  }

  @Post(':id/audio')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  @UseInterceptors(FilesInterceptor('audio', 1))
  @HttpCode(HttpStatus.CREATED)
  async uploadAudioRecording(
    @Param('id', ParseCuidPipe) caseId: string,
    @UploadedFiles() files: any[],
    @Body()
    body: {
      title?: string;
      description?: string;
    },
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // Verify case access
    await this.casesService.findOne(caseId, user.role, user.id);

    // Validate audio file
    if (!files || files.length === 0) {
      throw new BadRequestException('Audio file is required');
    }

    const audioFile = files[0];

    // Validate audio format
    const allowedMimeTypes = [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/m4a',
      'audio/aac',
      'audio/flac',
      'audio/ogg',
      'audio/webm',
      'video/mp4', // For video files with audio
    ];

    if (!allowedMimeTypes.includes(audioFile.mimetype)) {
      throw new BadRequestException(
        'Invalid audio format. Supported formats: MP3, WAV, M4A, AAC, FLAC, OGG, WebM, MP4',
      );
    }

    this.logger.log(
      `Transcribing audio recording for case ${caseId} using ElevenLabs`,
    );

    // Transcribe audio using ElevenLabs
    const transcription = await this.elevenLabsService.transcribeAudio(
      audioFile.buffer,
      {
        diarize: true, // Enable speaker identification
      },
    );

    this.logger.log(
      `Transcription completed: ${transcription.text.length} characters`,
    );

    // Upload audio file to S3 and save transcript as document
    const document = await this.documentsService.uploadDocument({
      buffer: audioFile.buffer,
      originalName: audioFile.originalname,
      mimeType: audioFile.mimetype,
      caseId: caseId,
      documentType: 'TRANSCRIPT',
      title: body.title || `Audio Recording - ${new Date().toISOString()}`,
      description: body.description,
      uploadedById: user.id,
    });

    // Extract unique speakers (filter out undefined values)
    const uniqueSpeakers = transcription.words
      .map((w) => w.speaker_id)
      .filter((id): id is string => !!id)
      .filter((id, idx, arr) => arr.indexOf(id) === idx);

    // Update document with transcription data
    await this.prismaService.document.update({
      where: { id: document.id },
      data: {
        extractedText: transcription.text,
        processingStatus: 'COMPLETED',
        metadata: {
          transcription: {
            language: transcription.language_code,
            wordCount: transcription.words.length,
            speakers: uniqueSpeakers,
            audioEvents: transcription.audio_events || [],
          },
        },
      },
    });

    this.logger.log(`Audio recording and transcript saved for case ${caseId}`);

    return {
      document,
      transcription: {
        text: transcription.text,
        language: transcription.language_code,
        wordCount: transcription.words.length,
        speakerCount: uniqueSpeakers.length,
      },
      message: 'Audio recording uploaded and transcribed successfully',
    };
  }

  @Get(':id/document-guidance')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  async getDocumentUploadGuidance(
    @Param('id', ParseCuidPipe) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // First verify case access
    const caseDetail = await this.casesService.findOne(
      caseId,
      user.role,
      user.id,
    );

    // Get existing documents for this case to determine what's needed next
    const existingDocuments = caseDetail.documents || [];

    // Document type workflow mapping for Kenyan legal system
    const workflowGuidance =
      this.getDocumentWorkflowGuidance(existingDocuments);

    return {
      caseId: caseId,
      caseNumber: caseDetail.caseNumber,
      caseType: caseDetail.type,
      currentStage: caseDetail.currentStage,
      existingDocuments: existingDocuments.map((doc) => ({
        id: doc.id,
        documentType: doc.documentType,
        filename: doc.filename,
        uploadedAt: doc.uploadedAt,
      })),
      suggestedNextDocuments: workflowGuidance.suggested,
      availableDocumentTypes: workflowGuidance.available,
      workflowStage: workflowGuidance.stage,
      guidance: workflowGuidance.guidance,
    };
  }

  @Get(':id/ai-suggestions')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  async getCaseUpdateSuggestions(
    @Param('id', ParseCuidPipe) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // First verify case access
    await this.casesService.findOne(caseId, user.role, user.id);

    // Get AI-generated case update suggestions based on recent document analyses
    const suggestions =
      await this.caseAnalyzerService.getCaseUpdateSuggestions(caseId);

    return suggestions;
  }

  @Get(':id/auto-research')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  async getAutoResearch(
    @Param('id', ParseCuidPipe) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // First verify case access
    const caseDetail = await this.casesService.findOne(
      caseId,
      user.role,
      user.id,
    );

    // Get auto-generated legal references (Kenya Law research results)
    const autoReferences = await this.prismaService.legalReference.findMany({
      where: {
        caseId: caseId,
        autoGenerated: true,
      },
      orderBy: [
        { relevanceScore: 'desc' },
        { courtHierarchy: 'asc' },
        { createdAt: 'desc' },
      ],
      take: 10, // Limit to top 10 results
    });

    return {
      caseId: caseId,
      caseNumber: caseDetail.caseNumber,
      researchStatus: caseDetail.autoResearchStatus || 'PENDING',
      researchStartedAt: caseDetail.autoResearchStartedAt,
      researchCompletedAt: caseDetail.autoResearchCompletedAt,
      researchError: caseDetail.autoResearchError,
      totalFound: autoReferences.length,
      similarCases: autoReferences.map((ref) => ({
        id: ref.id,
        citation: ref.citationText,
        caseName: ref.caseName,
        court: ref.court,
        decidedDate: ref.decidedDate,
        summary: ref.summary,
        keyPrinciples: ref.keyPrinciples,
        relevanceScore: ref.relevanceScore,
        matchedConcepts: ref.matchedConcepts,
        url: ref.kenyaLawUrl,
        isBinding: ref.isBindingPrecedent,
        courtHierarchy: ref.courtHierarchy,
      })),
    };
  }

  @Get(':id/auto-research/status')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  async getAutoResearchStatus(
    @Param('id', ParseCuidPipe) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // First verify case access
    await this.casesService.findOne(caseId, user.role, user.id);

    // Get job status from queue
    const jobStatus = await this.kenyaLawResearchQueue.getJobStatus(caseId);

    // Get case research status from database
    const caseData = await this.prismaService.case.findUnique({
      where: { id: caseId },
      select: {
        autoResearchStatus: true,
        autoResearchStartedAt: true,
        autoResearchCompletedAt: true,
        autoResearchError: true,
      },
    });

    return {
      caseId: caseId,
      databaseStatus: caseData?.autoResearchStatus || 'PENDING',
      queueStatus: jobStatus?.status || null,
      progress: jobStatus?.progress || 0,
      startedAt: caseData?.autoResearchStartedAt,
      completedAt: caseData?.autoResearchCompletedAt,
      error: caseData?.autoResearchError || jobStatus?.error,
      canRetry:
        jobStatus?.status === 'failed' ||
        caseData?.autoResearchStatus === 'FAILED',
    };
  }

  @Post(':id/auto-research/trigger')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.ADMIN)
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerAutoResearch(
    @Param('id', ParseCuidPipe) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // First verify case access
    await this.casesService.findOne(caseId, user.role, user.id);

    try {
      // Queue research job
      await this.kenyaLawResearchQueue.queueResearchJob(caseId, {
        priority: 2, // Higher priority for manual triggers
      });

      // Update case status to pending
      await this.prismaService.case.update({
        where: { id: caseId },
        data: {
          autoResearchStatus: 'PENDING',
          autoResearchError: null,
        },
      });

      return {
        success: true,
        message: 'Kenya Law auto-research queued successfully',
        caseId: caseId,
      };
    } catch (error) {
      this.logger.error(
        `Failed to trigger auto-research for case ${caseId}:`,
        error,
      );
      throw new BadRequestException({
        success: false,
        message: 'Failed to queue auto-research job',
        error: error.message,
      });
    }
  }

  @Post(':id/auto-research/retry')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.ADMIN)
  @HttpCode(HttpStatus.ACCEPTED)
  async retryAutoResearch(
    @Param('id', ParseCuidPipe) caseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<any> {
    // First verify case access
    await this.casesService.findOne(caseId, user.role, user.id);

    try {
      // Try to retry existing failed job first
      const retried = await this.kenyaLawResearchQueue.retryFailedJob(caseId);

      if (!retried) {
        // If no failed job found, queue a new one
        await this.kenyaLawResearchQueue.queueResearchJob(caseId, {
          priority: 2, // Higher priority for manual retries
        });
      }

      // Update case status
      await this.prismaService.case.update({
        where: { id: caseId },
        data: {
          autoResearchStatus: 'PENDING',
          autoResearchError: null,
        },
      });

      return {
        success: true,
        message: retried
          ? 'Failed job retried successfully'
          : 'New research job queued successfully',
        caseId: caseId,
        wasRetried: retried,
      };
    } catch (error) {
      this.logger.error(
        `Failed to retry auto-research for case ${caseId}:`,
        error,
      );
      throw new BadRequestException({
        success: false,
        message: 'Failed to retry auto-research',
        error: error.message,
      });
    }
  }

  /**
   * Archive a case and its assistant
   */
  @Patch(':id/archive')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.OK)
  async archiveCase(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      await this.casesService.archiveCase(id, currentUserId);
      return {
        success: true,
        message: 'Case archived successfully',
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException({
        success: false,
        message: 'Failed to archive case',
        error: error.message,
      });
    }
  }

  /**
   * Restore an archived case and recreate its assistant
   */
  @Patch(':id/restore')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  @HttpCode(HttpStatus.OK)
  async restoreCase(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      await this.casesService.restoreCase(id, currentUserId);
      return {
        success: true,
        message: 'Case restored successfully',
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException({
        success: false,
        message: 'Failed to restore case',
        error: error.message,
      });
    }
  }

  /**
   * Delete a case permanently (admin only)
   */
  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  async deleteCase(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      await this.casesService.deleteCase(id, currentUserId);
      return {
        success: true,
        message: 'Case deleted successfully',
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException({
        success: false,
        message: 'Failed to delete case',
        error: error.message,
      });
    }
  }

  private getDocumentWorkflowGuidance(existingDocuments: any[]): {
    suggested: string[];
    available: string[];
    stage: string;
    guidance: string;
  } {
    const docTypes = existingDocuments.map((doc) => doc.documentType);

    // Determine workflow stage based on existing documents
    const hasPlaint = docTypes.includes('PLAINT');
    const hasDefence = docTypes.includes('STATEMENT_OF_DEFENCE');
    const hasPreliminaryObjection = docTypes.includes('PRELIMINARY_OBJECTION');
    const hasSubmissions = docTypes.includes('SUBMISSIONS');
    const hasRuling = docTypes.includes('RULING');
    const hasJudgment = docTypes.includes('JUDGMENT');

    if (!hasPlaint) {
      return {
        suggested: ['PLAINT'],
        available: ['PLAINT', 'CERTIFICATE_OF_URGENCY', 'EX_PARTE_APPLICATION'],
        stage: 'CASE_INITIATION',
        guidance:
          'Case initiated through AI. You can now upload subsequent legal documents.',
      };
    }

    if (hasPlaint && !hasDefence && !hasPreliminaryObjection) {
      return {
        suggested: ['STATEMENT_OF_DEFENCE', 'PRELIMINARY_OBJECTION'],
        available: [
          'STATEMENT_OF_DEFENCE',
          'PRELIMINARY_OBJECTION',
          'AFFIDAVIT_OF_SERVICE',
          'CERTIFICATE_OF_URGENCY',
        ],
        stage: 'PLEADINGS_STAGE',
        guidance:
          'Defendant should file defence or preliminary objection within 15 days of service.',
      };
    }

    if (hasDefence || hasPreliminaryObjection) {
      return {
        suggested: [
          'REPLYING_AFFIDAVIT',
          'WITNESS_STATEMENT',
          'DOCUMENTARY_EVIDENCE',
        ],
        available: [
          'REPLYING_AFFIDAVIT',
          'WITNESS_STATEMENT',
          'DOCUMENTARY_EVIDENCE',
          'EXPERT_REPORT',
          'SUBMISSIONS',
          'CERTIFICATE_OF_URGENCY',
        ],
        stage: 'EVIDENCE_STAGE',
        guidance:
          'Parties can file witness statements, documentary evidence, and expert reports.',
      };
    }

    if (hasSubmissions && !hasRuling) {
      return {
        suggested: ['RULING'],
        available: ['RULING', 'ORDER', 'SUBMISSIONS'],
        stage: 'HEARING_STAGE',
        guidance:
          'Case heard. Court to deliver ruling on applications or preliminary issues.',
      };
    }

    if (hasRuling && !hasJudgment) {
      return {
        suggested: ['JUDGMENT', 'DECREE'],
        available: [
          'JUDGMENT',
          'DECREE',
          'SUBMISSIONS',
          'DOCUMENTARY_EVIDENCE',
          'WITNESS_STATEMENT',
        ],
        stage: 'TRIAL_STAGE',
        guidance:
          'Proceed to trial on merits. Court will deliver judgment and decree.',
      };
    }

    if (hasJudgment) {
      return {
        suggested: ['NOTICE_OF_APPEAL', 'EXECUTION_APPLICATION'],
        available: [
          'NOTICE_OF_APPEAL',
          'EXECUTION_APPLICATION',
          'DECREE',
          'ORDER',
        ],
        stage: 'POST_JUDGMENT',
        guidance:
          'Case concluded. Parties may appeal or apply for execution of judgment.',
      };
    }

    // Default case
    return {
      suggested: ['PLAINT', 'STATEMENT_OF_DEFENCE', 'SUBMISSIONS'],
      available: [
        'PLAINT',
        'STATEMENT_OF_DEFENCE',
        'PRELIMINARY_OBJECTION',
        'REPLYING_AFFIDAVIT',
        'WITNESS_STATEMENT',
        'DOCUMENTARY_EVIDENCE',
        'EXPERT_REPORT',
        'SUBMISSIONS',
        'RULING',
        'JUDGMENT',
        'DECREE',
        'ORDER',
        'AFFIDAVIT_OF_SERVICE',
        'CERTIFICATE_OF_URGENCY',
        'EX_PARTE_APPLICATION',
        'NOTICE_OF_APPEAL',
        'EXECUTION_APPLICATION',
        'CASE_SUMMARY',
        'TRANSCRIPT',
        'CORRESPONDENCE',
      ],
      stage: 'GENERAL',
      guidance:
        'All document types available. Follow proper legal procedure for your case stage.',
    };
  }

  @Public()
  @Post('public/consultations')
  @HttpCode(HttpStatus.CREATED)
  async createPublicConsultation(
    @Body() createConsultationDto: {
      legalIssueType: string;
      title: string;
      initialMessage: string;
      clientInfo?: {
        firstName?: string;
        lastName?: string;
        email?: string;
        phone?: string;
      };
    },
  ): Promise<{
    success: boolean;
    consultation: {
      id: string;
      caseNumber: string;
      title: string;
      status: string;
      createdAt: Date;
    };
    message: string;
  }> {
    try {
      const caseData: any = {
        title: createConsultationDto.title,
        description: createConsultationDto.initialMessage,
        type: 'GENERAL',
        status: 'FILED',
        category: createConsultationDto.legalIssueType,
        subject: createConsultationDto.legalIssueType,
        summary: `Initial consultation: ${createConsultationDto.initialMessage}`,
        facts: createConsultationDto.initialMessage,
        filingDate: new Date(),
      };
      
      const newCase = await this.prismaService.case.create({
        data: caseData,
      });

      return {
        success: true,
        consultation: {
          id: newCase.id,
          caseNumber: newCase.caseNumber || `CONS-${newCase.id.slice(-8).toUpperCase()}`,
          title: newCase.title,
          status: newCase.status,
          createdAt: newCase.createdAt,
        },
        message: 'Consultation created successfully',
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: 'Failed to create consultation',
        error: error.message,
      });
    }
  }
}
