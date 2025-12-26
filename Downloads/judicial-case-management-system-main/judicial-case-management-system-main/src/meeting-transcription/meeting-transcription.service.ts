import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { PrismaService } from '../database/prisma.service';
import { RecallAiService } from './services/recall-ai.service';
import { TranscriptVectorStoreService } from './services/transcript-vector-store.service';
import {
  StartLiveTranscriptionDto,
  TranscriptionProvider,
  TranscriptResponseDto,
  TranscriptStatusDto,
} from './dto';
import { ProcessingStatus, MeetingPlatform } from '@prisma/client';

@Injectable()
export class MeetingTranscriptionService {
  private readonly logger = new Logger(MeetingTranscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly recallAiService: RecallAiService,
    private readonly vectorStoreService: TranscriptVectorStoreService,
    @InjectQueue('transcript-processing')
    private readonly transcriptQueue: Queue,
  ) {}

  /**
   * Start live transcription for a hearing
   */
  async startLiveTranscription(
    hearingId: string,
    dto: StartLiveTranscriptionDto,
    userId: string,
  ): Promise<{ botId: string; message: string }> {
    this.logger.log(`Starting live transcription for hearing: ${hearingId}`);

    // Get hearing
    const hearing = await this.prisma.hearing.findUnique({
      where: { id: hearingId },
      include: { case: true },
    });

    if (!hearing) {
      throw new NotFoundException('Hearing not found');
    }

    // Check if transcription already started
    if (hearing.recallBotId) {
      throw new BadRequestException(
        'Transcription already started for this hearing',
      );
    }

    // Create bot name
    const botName =
      dto.botName ||
      `Court Recording - ${hearing.case.caseNumber} - ${hearing.hearingType}`;

    // Configure recording based on provider
    const recordingConfig: any = {};

    if (
      dto.provider === TranscriptionProvider.MEETING_CAPTIONS ||
      !dto.provider
    ) {
      recordingConfig.transcript = {
        provider: {
          meeting_captions: {},
        },
      };
    }

    // Add audio/video recording
    recordingConfig.audio_mixed_mp3 = {};
    recordingConfig.video_mixed_mp4 = {};

    // Create bot
    const bot = await this.recallAiService.createBot({
      meeting_url: dto.meetingUrl,
      bot_name: botName,
      recording_config: recordingConfig,
    });

    // Update hearing
    await this.prisma.hearing.update({
      where: { id: hearingId },
      data: {
        recallBotId: bot.id,
        meetingPlatform: dto.platform as MeetingPlatform,
        transcriptionProvider: dto.provider as any,
        isLiveTranscription: true,
        transcriptionStatus: ProcessingStatus.PROCESSING,
        transcriptionStartedAt: new Date(),
        virtualLink: dto.meetingUrl,
      },
    });

    this.logger.log(`Bot created successfully: ${bot.id}`);

    return {
      botId: bot.id,
      message: 'Live transcription started successfully',
    };
  }

  /**
   * Upload recording and start async transcription
   */
  async uploadRecording(
    hearingId: string,
    fileUrl: string,
    metadata: any,
    userId: string,
  ): Promise<{ message: string }> {
    this.logger.log(`Uploading recording for hearing: ${hearingId}`);

    const hearing = await this.prisma.hearing.findUnique({
      where: { id: hearingId },
    });

    if (!hearing) {
      throw new NotFoundException('Hearing not found');
    }

    // Update hearing with recording URL
    await this.prisma.hearing.update({
      where: { id: hearingId },
      data: {
        recordingUrl: fileUrl,
        audioFileUrl: fileUrl,
        transcriptionProvider: 'RECALL_AI_ASYNC',
        transcriptionStatus: ProcessingStatus.PENDING,
        recallMetadata: metadata,
      },
    });

    // Note: For uploaded recordings, we would need to use Recall.ai's upload API
    // which may not be available in their current API
    // For now, we'll mark this as pending and handle it manually

    this.logger.log('Recording uploaded successfully');

    return {
      message:
        'Recording uploaded successfully. Transcription will be processed.',
    };
  }

  /**
   * Get transcript for a hearing
   */
  async getTranscript(hearingId: string): Promise<TranscriptResponseDto> {
    const transcript = await this.prisma.meetingTranscript.findUnique({
      where: { hearingId },
      include: {
        hearing: {
          select: {
            scheduledDateTime: true,
            hearingType: true,
          },
        },
      },
    });

    if (!transcript) {
      throw new NotFoundException('Transcript not found for this hearing');
    }

    return {
      id: transcript.id,
      hearingId: transcript.hearingId,
      caseId: transcript.caseId,
      fullTranscript: transcript.fullTranscript,
      summary: transcript.summary || undefined,
      speakerSegments: (transcript.speakerSegments as any) || undefined,
      keyPoints: (transcript.keyPoints as any) || undefined,
      actionItems: (transcript.actionItems as any) || undefined,
      participantCount: transcript.participantCount,
      wordCount: transcript.wordCount || undefined,
      duration: transcript.duration || undefined,
      language: transcript.language,
      confidenceScore: transcript.confidenceScore || undefined,
      addedToKnowledgeBase: transcript.addedToKnowledgeBase,
      createdAt: transcript.createdAt,
      updatedAt: transcript.updatedAt,
    };
  }

  /**
   * Get transcription status for a hearing
   */
  async getTranscriptionStatus(
    hearingId: string,
  ): Promise<TranscriptStatusDto> {
    const hearing = await this.prisma.hearing.findUnique({
      where: { id: hearingId },
      include: {
        meetingTranscript: {
          select: {
            addedToKnowledgeBase: true,
          },
        },
      },
    });

    if (!hearing) {
      throw new NotFoundException('Hearing not found');
    }

    // Calculate progress
    let progress = 0;
    if (hearing.transcriptionStatus === ProcessingStatus.COMPLETED) {
      progress = 100;
    } else if (hearing.transcriptionStatus === ProcessingStatus.PROCESSING) {
      if (hearing.recallTranscriptId) {
        progress = 75;
      } else if (hearing.recallRecordingId) {
        progress = 50;
      } else if (hearing.recallBotId) {
        progress = 25;
      }
    }

    const isAvailable =
      hearing.transcriptionStatus === ProcessingStatus.COMPLETED &&
      !!hearing.meetingTranscript;

    return {
      hearingId: hearing.id,
      status: hearing.transcriptionStatus,
      recallBotId: hearing.recallBotId || undefined,
      recallRecordingId: hearing.recallRecordingId || undefined,
      recallTranscriptId: hearing.recallTranscriptId || undefined,
      progress,
      error: hearing.transcriptionError || undefined,
      webhookStatus: hearing.recallWebhookStatus || undefined,
      isAvailable,
      addedToKnowledgeBase:
        hearing.meetingTranscript?.addedToKnowledgeBase || false,
    };
  }

  /**
   * Add transcript to case knowledge base manually
   */
  async addToKnowledgeBase(
    hearingId: string,
  ): Promise<{ success: boolean; message: string }> {
    this.logger.log(
      `Manually adding transcript to knowledge base for hearing: ${hearingId}`,
    );

    const hearing = await this.prisma.hearing.findUnique({
      where: { id: hearingId },
      include: {
        meetingTranscript: true,
      },
    });

    if (!hearing) {
      throw new NotFoundException('Hearing not found');
    }

    if (!hearing.meetingTranscript) {
      throw new BadRequestException('No transcript available for this hearing');
    }

    if (hearing.meetingTranscript.addedToKnowledgeBase) {
      return {
        success: true,
        message: 'Transcript already added to knowledge base',
      };
    }

    // Queue job to add to vector store
    await this.transcriptQueue.add('add-to-vector-store', {
      transcriptId: hearing.meetingTranscript.id,
      caseId: hearing.caseId,
    });

    return {
      success: true,
      message: 'Transcript queued for addition to knowledge base',
    };
  }

  /**
   * Stop live transcription (leave meeting)
   */
  async stopLiveTranscription(
    hearingId: string,
  ): Promise<{ success: boolean; message: string }> {
    this.logger.log(`Stopping live transcription for hearing: ${hearingId}`);

    const hearing = await this.prisma.hearing.findUnique({
      where: { id: hearingId },
    });

    if (!hearing) {
      throw new NotFoundException('Hearing not found');
    }

    if (!hearing.recallBotId) {
      throw new BadRequestException('No active transcription for this hearing');
    }

    // Stop bot
    await this.recallAiService.leaveMeeting(hearing.recallBotId);

    // Update hearing
    await this.prisma.hearing.update({
      where: { id: hearingId },
      data: {
        isLiveTranscription: false,
        recallBotLeftAt: new Date(),
      },
    });

    return {
      success: true,
      message: 'Live transcription stopped',
    };
  }

  /**
   * Request recording permission (Zoom specific)
   */
  async requestRecordingPermission(
    hearingId: string,
  ): Promise<{ success: boolean; message: string }> {
    const hearing = await this.prisma.hearing.findUnique({
      where: { id: hearingId },
    });

    if (!hearing) {
      throw new NotFoundException('Hearing not found');
    }

    if (!hearing.recallBotId) {
      throw new BadRequestException('No active bot for this hearing');
    }

    await this.recallAiService.requestRecordingPermission(hearing.recallBotId);

    return {
      success: true,
      message: 'Recording permission requested',
    };
  }
}
