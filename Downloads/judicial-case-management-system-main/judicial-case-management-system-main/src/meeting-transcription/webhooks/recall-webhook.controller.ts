import {
  Controller,
  Post,
  Body,
  Logger,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { RecallWebhookDto, RecallWebhookEvent } from '../dto';
import { Public } from '../../auth/decorators/public.decorator';

@ApiTags('Webhooks')
@Controller('webhooks/recall')
export class RecallWebhookController {
  private readonly logger = new Logger(RecallWebhookController.name);

  constructor(
    @InjectQueue('transcript-processing')
    private readonly transcriptQueue: Queue,
  ) {}

  @Post()
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Handle Recall.ai webhook events' })
  @ApiResponse({
    status: 200,
    description: 'Webhook received and queued for processing',
  })
  async handleWebhook(@Body() webhookData: RecallWebhookDto): Promise<{
    success: boolean;
    message: string;
  }> {
    this.logger.log(`Received webhook event: ${webhookData.event}`);

    try {
      // Route to appropriate handler based on event type
      switch (webhookData.event) {
        // Recording events
        case RecallWebhookEvent.RECORDING_DONE:
          await this.handleRecordingDone(webhookData);
          break;

        // Transcript events
        case RecallWebhookEvent.TRANSCRIPT_DONE:
          await this.handleTranscriptDone(webhookData);
          break;

        // Bot status events
        case RecallWebhookEvent.BOT_JOINING_CALL:
        case RecallWebhookEvent.BOT_IN_WAITING_ROOM:
        case RecallWebhookEvent.BOT_IN_CALL_NOT_RECORDING:
        case RecallWebhookEvent.BOT_RECORDING_PERMISSION_ALLOWED:
        case RecallWebhookEvent.BOT_RECORDING_PERMISSION_DENIED:
        case RecallWebhookEvent.BOT_IN_CALL_RECORDING:
        case RecallWebhookEvent.BOT_CALL_ENDED:
        case RecallWebhookEvent.BOT_DONE:
        case RecallWebhookEvent.BOT_FATAL:
        case RecallWebhookEvent.BOT_STATUS_CHANGE:
        case RecallWebhookEvent.BOT_JOIN:
        case RecallWebhookEvent.BOT_LEAVE:
          await this.handleBotStatusChange(webhookData);
          break;

        // Media processing events (log but don't process)
        case RecallWebhookEvent.AUDIO_MIXED_PROCESSING:
        case RecallWebhookEvent.AUDIO_MIXED_DONE:
        case RecallWebhookEvent.VIDEO_MIXED_PROCESSING:
        case RecallWebhookEvent.VIDEO_MIXED_DONE:
        case RecallWebhookEvent.PARTICIPANT_EVENTS_PROCESSING:
        case RecallWebhookEvent.PARTICIPANT_EVENTS_DONE:
        case RecallWebhookEvent.MEETING_METADATA_PROCESSING:
        case RecallWebhookEvent.MEETING_METADATA_DONE:
        case RecallWebhookEvent.RECORDING_PROCESSING:
        case RecallWebhookEvent.TRANSCRIPT_PROCESSING:
          this.logger.log(
            `Received ${webhookData.event} event - no action required`,
          );
          break;

        // Failed/deleted events (log only)
        case RecallWebhookEvent.RECORDING_FAILED:
        case RecallWebhookEvent.TRANSCRIPT_FAILED:
        case RecallWebhookEvent.AUDIO_MIXED_FAILED:
        case RecallWebhookEvent.VIDEO_MIXED_FAILED:
        case RecallWebhookEvent.PARTICIPANT_EVENTS_FAILED:
        case RecallWebhookEvent.MEETING_METADATA_FAILED:
        case RecallWebhookEvent.RECORDING_DELETED:
        case RecallWebhookEvent.TRANSCRIPT_DELETED:
        case RecallWebhookEvent.AUDIO_MIXED_DELETED:
        case RecallWebhookEvent.VIDEO_MIXED_DELETED:
        case RecallWebhookEvent.PARTICIPANT_EVENTS_DELETED:
        case RecallWebhookEvent.MEETING_METADATA_DELETED:
          this.logger.warn(`Received ${webhookData.event} event`);
          break;

        default:
          this.logger.warn(`Unhandled webhook event: ${webhookData.event}`);
      }

      return {
        success: true,
        message: 'Webhook received',
      };
    } catch (error) {
      this.logger.error('Error handling webhook:', error);
      // Still return 200 to prevent Recall.ai from retrying
      return {
        success: false,
        message: 'Webhook processing failed',
      };
    }
  }

  /**
   * Handle recording.done event
   */
  private async handleRecordingDone(
    webhookData: RecallWebhookDto,
  ): Promise<void> {
    this.logger.log(
      `Handling recording.done for bot: ${webhookData.data.bot?.id}`,
    );

    if (!webhookData.data.recording?.id) {
      this.logger.warn('recording.done event missing recording ID');
      return;
    }

    // Queue job to check if transcript is available and create async transcription if needed
    await this.transcriptQueue.add('check-recording-transcript', {
      botId: webhookData.data.bot?.id,
      recordingId: webhookData.data.recording.id,
      metadata: webhookData.data.recording.metadata,
      webhookData: webhookData.data.data,
    });

    this.logger.log('Recording done job queued');
  }

  /**
   * Handle transcript.done event
   */
  private async handleTranscriptDone(
    webhookData: RecallWebhookDto,
  ): Promise<void> {
    this.logger.log(
      `Handling transcript.done for transcript: ${webhookData.data.transcript?.id}`,
    );

    if (!webhookData.data.transcript?.id) {
      this.logger.warn('transcript.done event missing transcript ID');
      return;
    }

    // Queue job to download and process transcript
    await this.transcriptQueue.add('download-and-process-transcript', {
      transcriptId: webhookData.data.transcript.id,
      recordingId: webhookData.data.recording?.id,
      botId: webhookData.data.bot?.id,
      metadata: webhookData.data.transcript.metadata,
      webhookData: webhookData.data.data,
    });

    this.logger.log('Transcript download job queued');
  }

  /**
   * Handle bot status change events
   */
  private async handleBotStatusChange(
    webhookData: RecallWebhookDto,
  ): Promise<void> {
    this.logger.log(
      `Handling bot status change: ${webhookData.event} for bot: ${webhookData.data.bot?.id}`,
    );

    if (!webhookData.data.bot?.id) {
      this.logger.warn('Bot status change event missing bot ID');
      return;
    }

    // Queue job to update hearing status
    await this.transcriptQueue.add('update-bot-status', {
      botId: webhookData.data.bot.id,
      event: webhookData.event,
      statusCode: webhookData.data.data.code,
      statusSubCode: webhookData.data.data.sub_code,
      updatedAt: webhookData.data.data.updated_at,
      metadata: webhookData.data.bot.metadata,
    });

    this.logger.log('Bot status update job queued');
  }
}
