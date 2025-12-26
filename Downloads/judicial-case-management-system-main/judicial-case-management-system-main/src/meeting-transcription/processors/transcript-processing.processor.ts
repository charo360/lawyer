import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import { RecallAiService } from '../services/recall-ai.service';
import { TranscriptProcessingService } from '../services/transcript-processing.service';
import { TranscriptVectorStoreService } from '../services/transcript-vector-store.service';
import { ProcessingStatus } from '@prisma/client';

@Processor('transcript-processing')
export class TranscriptProcessingProcessor {
  private readonly logger = new Logger(TranscriptProcessingProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly recallAiService: RecallAiService,
    private readonly transcriptProcessingService: TranscriptProcessingService,
    private readonly vectorStoreService: TranscriptVectorStoreService,
  ) {}

  /**
   * Check if recording has transcript and create async transcription if needed
   */
  @Process('check-recording-transcript')
  async handleCheckRecordingTranscript(
    job: Job<{
      botId: string;
      recordingId: string;
      metadata: any;
      webhookData: any;
    }>,
  ): Promise<void> {
    const { botId, recordingId } = job.data;
    this.logger.log(`Checking recording transcript: ${recordingId}`);

    try {
      // Find hearing by bot ID
      const hearing = await this.prisma.hearing.findUnique({
        where: { recallBotId: botId },
        include: { case: true },
      });

      if (!hearing) {
        this.logger.warn(`No hearing found for bot ${botId}`);
        return;
      }

      // Update hearing with recording ID and webhook status
      await this.prisma.hearing.update({
        where: { id: hearing.id },
        data: {
          recallRecordingId: recordingId,
          recallWebhookStatus: 'recording.done',
        },
      });

      // Get bot details to check for transcript
      const botDetails = await this.recallAiService.getBot(botId);

      // Check if transcript is available
      const recording = botDetails.recordings?.find(
        (r) => r.id === recordingId,
      );
      const transcriptId = recording?.media_shortcuts?.transcript?.id;

      if (transcriptId) {
        this.logger.log(`Transcript available: ${transcriptId}`);
        // Queue download job
        const queue = job.queue as any;
        await queue.add('download-and-process-transcript', {
          transcriptId,
          recordingId,
          botId,
        });
      } else {
        this.logger.log(
          'No transcript available, creating async transcription',
        );
        // Create async transcription
        const asyncTranscript =
          await this.recallAiService.createAsyncTranscription(recordingId);

        await this.prisma.hearing.update({
          where: { id: hearing.id },
          data: {
            recallTranscriptId: asyncTranscript.id,
            transcriptionStatus: ProcessingStatus.PROCESSING,
          },
        });
      }
    } catch (error) {
      this.logger.error('Error checking recording transcript:', error);
      throw error;
    }
  }

  /**
   * Download and process transcript
   */
  @Process('download-and-process-transcript')
  async handleDownloadAndProcessTranscript(
    job: Job<{
      transcriptId: string;
      recordingId: string;
      botId: string;
      metadata?: any;
      webhookData?: any;
    }>,
  ): Promise<void> {
    const { transcriptId, botId } = job.data;
    this.logger.log(`Downloading and processing transcript: ${transcriptId}`);

    try {
      // Find hearing by bot ID
      const hearing = await this.prisma.hearing.findUnique({
        where: { recallBotId: botId },
        include: { case: true },
      });

      if (!hearing) {
        this.logger.warn(`No hearing found for bot ${botId}`);
        return;
      }

      // Update status
      await this.prisma.hearing.update({
        where: { id: hearing.id },
        data: {
          recallTranscriptId: transcriptId,
          transcriptionStatus: ProcessingStatus.PROCESSING,
          recallWebhookStatus: 'transcript.done',
        },
      });

      // Get bot details to get download URL
      const botDetails = await this.recallAiService.getBot(botId);
      const recording = botDetails.recordings?.[0];
      const downloadUrl =
        recording?.media_shortcuts?.transcript?.data?.download_url;

      if (!downloadUrl) {
        throw new Error('No download URL available for transcript');
      }

      // Download transcript
      this.logger.log('Downloading transcript from Recall.ai');
      const transcriptSegments =
        await this.recallAiService.downloadTranscript(downloadUrl);

      // Process transcript
      this.logger.log('Processing transcript');
      const processed =
        await this.transcriptProcessingService.processTranscript(
          transcriptSegments,
        );

      // Analyze transcript
      this.logger.log('Analyzing transcript with AI');
      const caseContext = `Case: ${hearing.case.caseNumber} - ${hearing.case.title}`;
      const analysis = await this.transcriptProcessingService.analyzeTranscript(
        processed.fullTranscript,
        caseContext,
      );

      // Create or update meeting transcript
      const meetingTranscript = await this.prisma.meetingTranscript.upsert({
        where: { hearingId: hearing.id },
        create: {
          hearingId: hearing.id,
          caseId: hearing.caseId,
          recallBotId: botId,
          recallRecordingId: job.data.recordingId,
          recallTranscriptId: transcriptId,
          fullTranscript: processed.fullTranscript,
          formattedTranscript: processed.formattedTranscript,
          vttTranscript: processed.vttTranscript,
          rawTranscriptJson: processed.rawTranscriptJson as any,
          speakers: processed.participants,
          speakerSegments: processed.speakerSegments as any,
          participantCount: processed.participantCount,
          wordCount: processed.wordCount,
          duration: processed.duration,
          language: hearing.language,
          summary: analysis.summary,
          keyPoints: analysis.keyPoints,
          actionItems: analysis.actionItems,
          topics: analysis.topics,
          sentiment: analysis.sentiment,
          processingStatus: ProcessingStatus.COMPLETED,
          transcriptDownloadedAt: new Date(),
          processedAt: new Date(),
        },
        update: {
          fullTranscript: processed.fullTranscript,
          formattedTranscript: processed.formattedTranscript,
          vttTranscript: processed.vttTranscript,
          rawTranscriptJson: processed.rawTranscriptJson as any,
          speakers: processed.participants,
          speakerSegments: processed.speakerSegments as any,
          participantCount: processed.participantCount,
          wordCount: processed.wordCount,
          duration: processed.duration,
          summary: analysis.summary,
          keyPoints: analysis.keyPoints,
          actionItems: analysis.actionItems,
          topics: analysis.topics,
          sentiment: analysis.sentiment,
          processingStatus: ProcessingStatus.COMPLETED,
          transcriptDownloadedAt: new Date(),
          processedAt: new Date(),
        },
      });

      // Update hearing
      await this.prisma.hearing.update({
        where: { id: hearing.id },
        data: {
          transcript: processed.fullTranscript,
          transcriptSummary: {
            summary: analysis.summary,
            keyPoints: analysis.keyPoints,
            actionItems: analysis.actionItems,
          },
          speakerMap: processed.participants,
          transcriptionStatus: ProcessingStatus.COMPLETED,
          transcriptionCompletedAt: new Date(),
          recallRecordingDuration: processed.duration,
        },
      });

      this.logger.log('Transcript processed successfully');

      // Queue job to add to vector store
      const queue = job.queue as any;
      await queue.add('add-to-vector-store', {
        transcriptId: meetingTranscript.id,
        caseId: hearing.caseId,
      });
    } catch (error) {
      this.logger.error('Error processing transcript:', error);

      // Update hearing with error
      if (botId) {
        const hearing = await this.prisma.hearing.findUnique({
          where: { recallBotId: botId },
        });

        if (hearing) {
          await this.prisma.hearing.update({
            where: { id: hearing.id },
            data: {
              transcriptionStatus: ProcessingStatus.FAILED,
              transcriptionError: error.message,
            },
          });
        }
      }

      throw error;
    }
  }

  /**
   * Add transcript to case vector store
   */
  @Process('add-to-vector-store')
  async handleAddToVectorStore(
    job: Job<{
      transcriptId: string;
      caseId: string;
    }>,
  ): Promise<void> {
    const { transcriptId, caseId } = job.data;
    this.logger.log(`Adding transcript ${transcriptId} to vector store`);

    try {
      const result = await this.vectorStoreService.addTranscriptToKnowledgeBase(
        transcriptId,
        caseId,
      );

      if (result.success) {
        this.logger.log('Transcript added to vector store successfully');
      } else {
        this.logger.error(
          `Failed to add transcript to vector store: ${result.error}`,
        );
      }
    } catch (error) {
      this.logger.error('Error adding to vector store:', error);
      // Don't throw - we don't want to retry this forever
    }
  }

  /**
   * Update bot status in hearing
   */
  @Process('update-bot-status')
  async handleUpdateBotStatus(
    job: Job<{
      botId: string;
      event: string;
      statusCode: string;
      statusSubCode?: string;
      updatedAt: string;
      metadata: any;
    }>,
  ): Promise<void> {
    const { botId, event, statusCode } = job.data;
    this.logger.log(`Updating bot status: ${botId} - ${event} (${statusCode})`);

    try {
      const hearing = await this.prisma.hearing.findUnique({
        where: { recallBotId: botId },
      });

      if (!hearing) {
        this.logger.warn(`No hearing found for bot ${botId}`);
        return;
      }

      const updateData: any = {
        recallWebhookStatus: event,
        recallMetadata: job.data.metadata,
      };

      // Handle specific events
      if (event === 'bot.join') {
        updateData.recallBotJoinedAt = new Date(job.data.updatedAt);
        updateData.isLiveTranscription = true;
      } else if (event === 'bot.leave') {
        updateData.recallBotLeftAt = new Date(job.data.updatedAt);
        updateData.isLiveTranscription = false;
      }

      await this.prisma.hearing.update({
        where: { id: hearing.id },
        data: updateData,
      });

      this.logger.log('Bot status updated');
    } catch (error) {
      this.logger.error('Error updating bot status:', error);
      throw error;
    }
  }
}
