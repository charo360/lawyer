import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { MeetingTranscriptionService } from './meeting-transcription.service';
import {
  StartLiveTranscriptionDto,
  UploadRecordingDto,
  TranscriptResponseDto,
  TranscriptStatusDto,
} from './dto';
import { FileStorageService } from '../documents/services/file-storage.service';

@ApiTags('Meeting Transcription')
@Controller('hearings/:hearingId/transcription')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class MeetingTranscriptionController {
  constructor(
    private readonly transcriptionService: MeetingTranscriptionService,
    private readonly fileStorageService: FileStorageService,
  ) {}

  @Post('live/start')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @ApiOperation({
    summary: 'Start live transcription for a hearing',
    description:
      'Creates a Recall.ai bot that joins the meeting and starts transcription',
  })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Live transcription started successfully',
  })
  @ApiResponse({ status: 404, description: 'Hearing not found' })
  @ApiResponse({
    status: 400,
    description: 'Transcription already started or invalid request',
  })
  async startLiveTranscription(
    @Param('hearingId', ParseCuidPipe) hearingId: string,
    @Body() dto: StartLiveTranscriptionDto,
    @CurrentUser('id') userId: string,
  ): Promise<{ botId: string; message: string }> {
    return this.transcriptionService.startLiveTranscription(
      hearingId,
      dto,
      userId,
    );
  }

  @Post('live/stop')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @ApiOperation({
    summary: 'Stop live transcription',
    description: 'Makes the bot leave the meeting and stop transcription',
  })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Live transcription stopped successfully',
  })
  async stopLiveTranscription(
    @Param('hearingId', ParseCuidPipe) hearingId: string,
  ): Promise<{ success: boolean; message: string }> {
    return this.transcriptionService.stopLiveTranscription(hearingId);
  }

  @Post('upload')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @UseInterceptors(FileInterceptor('recording'))
  @ApiOperation({
    summary: 'Upload recording file for transcription',
    description:
      'Upload a pre-recorded meeting file (audio/video) for async transcription',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        recording: {
          type: 'string',
          format: 'binary',
          description: 'Recording file (MP3, MP4, WAV, etc.)',
        },
        platform: {
          type: 'string',
          enum: ['ZOOM', 'GOOGLE_MEET', 'MICROSOFT_TEAMS', 'OTHER'],
        },
        provider: {
          type: 'string',
          enum: ['RECALL_AI_ASYNC'],
        },
        language: {
          type: 'string',
          example: 'en',
        },
      },
    },
  })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Recording uploaded successfully',
  })
  async uploadRecording(
    @Param('hearingId', ParseCuidPipe) hearingId: string,
    @UploadedFile() file: any,
    @Body() dto: UploadRecordingDto,
    @CurrentUser('id') userId: string,
  ): Promise<{ message: string }> {
    // Upload file to S3
    const uploadResult = await this.fileStorageService.uploadFile({
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
    });

    // Start transcription processing
    return this.transcriptionService.uploadRecording(
      hearingId,
      uploadResult.fileUrl,
      dto.metadata || {},
      userId,
    );
  }

  @Get('status')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @ApiOperation({
    summary: 'Get transcription status',
    description: 'Check the status of ongoing or completed transcription',
  })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Transcription status retrieved',
    type: TranscriptStatusDto,
  })
  async getTranscriptionStatus(
    @Param('hearingId', ParseCuidPipe) hearingId: string,
  ): Promise<TranscriptStatusDto> {
    return this.transcriptionService.getTranscriptionStatus(hearingId);
  }

  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @ApiOperation({
    summary: 'Get transcript',
    description: 'Retrieve the complete transcript for a hearing',
  })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Transcript retrieved successfully',
    type: TranscriptResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Transcript not found' })
  async getTranscript(
    @Param('hearingId', ParseCuidPipe) hearingId: string,
  ): Promise<TranscriptResponseDto> {
    return this.transcriptionService.getTranscript(hearingId);
  }

  @Post('add-to-knowledge-base')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @ApiOperation({
    summary: 'Add transcript to case knowledge base',
    description:
      'Manually trigger adding the transcript to the case vector store for AI chat',
  })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Transcript queued for addition to knowledge base',
  })
  async addToKnowledgeBase(
    @Param('hearingId', ParseCuidPipe) hearingId: string,
  ): Promise<{ success: boolean; message: string }> {
    return this.transcriptionService.addToKnowledgeBase(hearingId);
  }

  @Post('request-recording-permission')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @ApiOperation({
    summary: 'Request recording permission (Zoom)',
    description:
      'Request recording permission from the meeting host (Zoom specific)',
  })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Recording permission requested',
  })
  async requestRecordingPermission(
    @Param('hearingId', ParseCuidPipe) hearingId: string,
  ): Promise<{ success: boolean; message: string }> {
    return this.transcriptionService.requestRecordingPermission(hearingId);
  }
}
