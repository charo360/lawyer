import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import OpenAI from 'openai';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

@Injectable()
export class TranscriptVectorStoreService {
  private readonly logger = new Logger(TranscriptVectorStoreService.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    this.openai = new OpenAI({ apiKey });
  }

  /**
   * Upload transcript to OpenAI and add to case vector store
   */
  async addTranscriptToKnowledgeBase(
    transcriptId: string,
    caseId: string,
  ): Promise<{
    success: boolean;
    openaiTextFileId?: string;
    vectorStoreFileId?: string;
    error?: string;
  }> {
    this.logger.log(
      `Adding transcript ${transcriptId} to case ${caseId} knowledge base`,
    );

    try {
      // Get transcript
      const transcript = await this.prisma.meetingTranscript.findUnique({
        where: { id: transcriptId },
        include: {
          hearing: {
            select: {
              id: true,
              scheduledDateTime: true,
              hearingType: true,
            },
          },
        },
      });

      if (!transcript) {
        throw new Error('Transcript not found');
      }

      // Get case and vector store
      const caseData = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          id: true,
          caseNumber: true,
          vectorStoreId: true,
        },
      });

      if (!caseData) {
        throw new Error('Case not found');
      }

      if (!caseData.vectorStoreId) {
        throw new Error('Case does not have a vector store configured');
      }

      // Create a temporary file with the transcript
      const tempFilePath = await this.createTempTranscriptFile(
        transcript,
        caseData.caseNumber,
      );

      try {
        // Upload to OpenAI Files API
        this.logger.log('Uploading transcript to OpenAI Files API');
        const fileStream = fs.createReadStream(tempFilePath);
        const uploadedFile = await this.openai.files.create({
          file: fileStream,
          purpose: 'assistants',
        });

        this.logger.log(`File uploaded: ${uploadedFile.id}`);

        // Add file to vector store
        this.logger.log(
          `Adding file to vector store: ${caseData.vectorStoreId}`,
        );
        const vectorStoreFile = await (
          this.openai.beta as any
        ).vectorStores.files.create(caseData.vectorStoreId, {
          file_id: uploadedFile.id,
        });

        this.logger.log(`File added to vector store: ${vectorStoreFile.id}`);

        // Update transcript record
        await this.prisma.meetingTranscript.update({
          where: { id: transcriptId },
          data: {
            openaiTextFileId: uploadedFile.id,
            vectorStoreFileId: vectorStoreFile.id,
            vectorStoreStatus: 'processing',
            addedToKnowledgeBase: true,
            vectorStoreAddedAt: new Date(),
          },
        });

        this.logger.log('Transcript successfully added to case knowledge base');

        return {
          success: true,
          openaiTextFileId: uploadedFile.id,
          vectorStoreFileId: vectorStoreFile.id,
        };
      } finally {
        // Clean up temp file
        if (fs.existsSync(tempFilePath)) {
          fs.unlinkSync(tempFilePath);
        }
      }
    } catch (error) {
      this.logger.error('Failed to add transcript to knowledge base:', error);

      // Update transcript with error
      await this.prisma.meetingTranscript.update({
        where: { id: transcriptId },
        data: {
          vectorStoreStatus: 'failed',
          vectorStoreError: error.message,
        },
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Create temporary file with formatted transcript
   */
  private async createTempTranscriptFile(
    transcript: any,
    caseNumber: string,
  ): Promise<string> {
    const fileName = `transcript_${transcript.id}_${Date.now()}.txt`;
    const tempFilePath = path.join(os.tmpdir(), fileName);

    // Build formatted content
    let content = `# Hearing Transcript - ${caseNumber}\n\n`;
    content += `**Hearing ID:** ${transcript.hearingId}\n`;
    content += `**Date:** ${transcript.hearing.scheduledDateTime}\n`;
    content += `**Type:** ${transcript.hearing.hearingType}\n`;
    content += `**Participants:** ${transcript.participantCount}\n`;
    content += `**Duration:** ${Math.ceil((transcript.duration || 0) / 60)} minutes\n`;
    content += `**Language:** ${transcript.language}\n\n`;

    if (transcript.summary) {
      content += `## Summary\n\n${transcript.summary}\n\n`;
    }

    if (transcript.keyPoints && Array.isArray(transcript.keyPoints)) {
      content += `## Key Points\n\n`;
      transcript.keyPoints.forEach((point: string, index: number) => {
        content += `${index + 1}. ${point}\n`;
      });
      content += `\n`;
    }

    if (transcript.actionItems && Array.isArray(transcript.actionItems)) {
      content += `## Action Items\n\n`;
      transcript.actionItems.forEach((item: string, index: number) => {
        content += `${index + 1}. ${item}\n`;
      });
      content += `\n`;
    }

    content += `## Full Transcript\n\n`;
    content += transcript.formattedTranscript || transcript.fullTranscript;

    // Write to file
    fs.writeFileSync(tempFilePath, content, 'utf-8');

    return tempFilePath;
  }

  /**
   * Check vector store file status
   */
  async checkVectorStoreStatus(transcriptId: string): Promise<{
    status: string;
    error?: string;
  }> {
    try {
      const transcript = await this.prisma.meetingTranscript.findUnique({
        where: { id: transcriptId },
        select: {
          vectorStoreFileId: true,
          caseId: true,
        },
      });

      if (!transcript?.vectorStoreFileId) {
        return { status: 'not_added' };
      }

      const caseData = await this.prisma.case.findUnique({
        where: { id: transcript.caseId },
        select: { vectorStoreId: true },
      });

      if (!caseData?.vectorStoreId) {
        return { status: 'no_vector_store' };
      }

      // Check file status in vector store
      const vectorStoreFile = await (
        this.openai.beta as any
      ).vectorStores.files.retrieve(
        caseData.vectorStoreId,
        transcript.vectorStoreFileId,
      );

      // Update transcript with latest status
      await this.prisma.meetingTranscript.update({
        where: { id: transcriptId },
        data: {
          vectorStoreStatus: vectorStoreFile.status,
        },
      });

      return {
        status: vectorStoreFile.status,
        error: vectorStoreFile.last_error?.message,
      };
    } catch (error) {
      this.logger.error('Failed to check vector store status:', error);
      return {
        status: 'error',
        error: error.message,
      };
    }
  }

  /**
   * Remove transcript from vector store
   */
  async removeFromKnowledgeBase(transcriptId: string): Promise<boolean> {
    try {
      const transcript = await this.prisma.meetingTranscript.findUnique({
        where: { id: transcriptId },
        select: {
          vectorStoreFileId: true,
          openaiTextFileId: true,
          caseId: true,
        },
      });

      if (!transcript?.vectorStoreFileId) {
        this.logger.warn('Transcript not in vector store');
        return true;
      }

      const caseData = await this.prisma.case.findUnique({
        where: { id: transcript.caseId },
        select: { vectorStoreId: true },
      });

      if (caseData?.vectorStoreId && transcript.vectorStoreFileId) {
        // Remove from vector store
        await (this.openai.beta as any).vectorStores.files.del(
          caseData.vectorStoreId,
          transcript.vectorStoreFileId,
        );
      }

      if (transcript.openaiTextFileId) {
        // Delete OpenAI file
        await this.openai.files.delete(transcript.openaiTextFileId);
      }

      // Update transcript record
      await this.prisma.meetingTranscript.update({
        where: { id: transcriptId },
        data: {
          vectorStoreFileId: null,
          openaiTextFileId: null,
          vectorStoreStatus: 'pending',
          addedToKnowledgeBase: false,
          vectorStoreAddedAt: null,
        },
      });

      this.logger.log('Transcript removed from knowledge base');
      return true;
    } catch (error) {
      this.logger.error(
        'Failed to remove transcript from knowledge base:',
        error,
      );
      return false;
    }
  }
}
