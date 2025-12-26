import {
  IsString,
  IsObject,
  IsEnum,
  ValidateNested,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export enum RecallWebhookEvent {
  // Bot events
  BOT_JOINING_CALL = 'bot.joining_call',
  BOT_IN_WAITING_ROOM = 'bot.in_waiting_room',
  BOT_IN_CALL_NOT_RECORDING = 'bot.in_call_not_recording',
  BOT_RECORDING_PERMISSION_ALLOWED = 'bot.recording_permission_allowed',
  BOT_RECORDING_PERMISSION_DENIED = 'bot.recording_permission_denied',
  BOT_IN_CALL_RECORDING = 'bot.in_call_recording',
  BOT_CALL_ENDED = 'bot.call_ended',
  BOT_DONE = 'bot.done',
  BOT_FATAL = 'bot.fatal',

  // Recording events
  RECORDING_PROCESSING = 'recording.processing',
  RECORDING_DONE = 'recording.done',
  RECORDING_FAILED = 'recording.failed',
  RECORDING_DELETED = 'recording.deleted',

  // Transcript events
  TRANSCRIPT_PROCESSING = 'transcript.processing',
  TRANSCRIPT_DONE = 'transcript.done',
  TRANSCRIPT_FAILED = 'transcript.failed',
  TRANSCRIPT_DELETED = 'transcript.deleted',

  // Media object events
  AUDIO_MIXED_PROCESSING = 'audio_mixed.processing',
  AUDIO_MIXED_DONE = 'audio_mixed.done',
  AUDIO_MIXED_FAILED = 'audio_mixed.failed',
  AUDIO_MIXED_DELETED = 'audio_mixed.deleted',

  VIDEO_MIXED_PROCESSING = 'video_mixed.processing',
  VIDEO_MIXED_DONE = 'video_mixed.done',
  VIDEO_MIXED_FAILED = 'video_mixed.failed',
  VIDEO_MIXED_DELETED = 'video_mixed.deleted',

  PARTICIPANT_EVENTS_PROCESSING = 'participant_events.processing',
  PARTICIPANT_EVENTS_DONE = 'participant_events.done',
  PARTICIPANT_EVENTS_FAILED = 'participant_events.failed',
  PARTICIPANT_EVENTS_DELETED = 'participant_events.deleted',

  MEETING_METADATA_PROCESSING = 'meeting_metadata.processing',
  MEETING_METADATA_DONE = 'meeting_metadata.done',
  MEETING_METADATA_FAILED = 'meeting_metadata.failed',
  MEETING_METADATA_DELETED = 'meeting_metadata.deleted',

  // Legacy events (for backward compatibility)
  BOT_STATUS_CHANGE = 'bot.status_change',
  BOT_JOIN = 'bot.join',
  BOT_LEAVE = 'bot.leave',
}

export class WebhookDataDto {
  @ApiProperty()
  @IsString()
  code: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  sub_code?: string | null;

  @ApiProperty()
  @IsString()
  updated_at: string;
}

export class WebhookRecordingDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}

export class WebhookBotDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}

export class WebhookTranscriptDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}

export class RecallWebhookPayloadDto {
  @ApiProperty()
  @ValidateNested()
  @Type(() => WebhookDataDto)
  data: WebhookDataDto;

  @ApiProperty({ required: false })
  @ValidateNested()
  @Type(() => WebhookRecordingDto)
  recording?: WebhookRecordingDto;

  @ApiProperty({ required: false })
  @ValidateNested()
  @Type(() => WebhookBotDto)
  bot?: WebhookBotDto;

  @ApiProperty({ required: false })
  @ValidateNested()
  @Type(() => WebhookTranscriptDto)
  transcript?: WebhookTranscriptDto;
}

export class RecallWebhookDto {
  @ApiProperty({
    description: 'Webhook event type',
    enum: RecallWebhookEvent,
    example: RecallWebhookEvent.TRANSCRIPT_DONE,
  })
  @IsEnum(RecallWebhookEvent)
  event: RecallWebhookEvent;

  @ApiProperty({
    description: 'Webhook payload data',
    type: RecallWebhookPayloadDto,
  })
  @ValidateNested()
  @Type(() => RecallWebhookPayloadDto)
  data: RecallWebhookPayloadDto;
}
