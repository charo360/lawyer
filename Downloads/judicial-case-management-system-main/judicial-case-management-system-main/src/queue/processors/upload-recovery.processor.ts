import {
  Processor,
  Process,
  OnQueueActive,
  OnQueueCompleted,
  OnQueueFailed,
} from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import { UploadRecoveryService } from '../services/upload-recovery.service';
import { OpenAIFileService } from '../../documents/services/openai-file.service';
import { TextExtractionService } from '../../documents/services/text-extraction.service';
import { VectorStoreService } from '../../case-chat/services/vector-store.service';
import { FileStorageService } from '../../documents/services/file-storage.service';
import {
  OpenAIUploadStatus,
  VectorStoreUploadStatus,
  UploadHealthStatus,
} from '../../documents/enums/upload-status.enum';

@Processor('upload-recovery')
export class UploadRecoveryProcessor {
  private readonly logger = new Logger(UploadRecoveryProcessor.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly uploadRecoveryService: UploadRecoveryService,
    private readonly openaiFileService: OpenAIFileService,
    private readonly textExtractionService: TextExtractionService,
    private readonly vectorStoreService: VectorStoreService,
    private readonly fileStorageService: FileStorageService,
  ) {}

  @Process('recover-failed-uploads')
  async recoverFailedUploads(job: Job): Promise<void> {
    this.logger.log('Starting upload recovery job');

    try {
      const documentsNeedingRecovery =
        await this.uploadRecoveryService.findDocumentsNeedingRecovery();

      this.logger.log(
        `Found ${documentsNeedingRecovery.length} document(s) needing recovery`,
      );

      if (documentsNeedingRecovery.length === 0) {
        this.logger.log('No documents need recovery at this time');
        return;
      }

      // Queue each document for recovery
      for (const doc of documentsNeedingRecovery) {
        await this.uploadRecoveryService.queueDocumentRecovery(doc.id);
      }

      this.logger.log(
        `Queued ${documentsNeedingRecovery.length} document(s) for recovery`,
      );

      // Cleanup old jobs
      await this.uploadRecoveryService.cleanupOldJobs();

      this.logger.log('Upload recovery job completed');
    } catch (error) {
      this.logger.error(
        `Recovery job failed: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  @Process('recover-single-document')
  async recoverSingleDocument(
    job: Job<{ documentId: string }>,
  ): Promise<void> {
    const { documentId } = job.data;
    this.logger.log(`Recovering document: ${documentId}`);

    try {
      const doc = await this.prismaService.document.findUnique({
        where: { id: documentId },
        select: {
          id: true,
          filename: true,
          originalName: true,
          mimeType: true,
          extractedText: true,
          openaiUploadStatus: true,
          openaiTextFileId: true,
          openaiFileId: true,
          vectorStoreStatus: true,
          vectorStoreFileId: true,
          caseId: true,
          openaiRetryCount: true,
          vectorStoreRetryCount: true,
        },
      });

      if (!doc) {
        throw new Error(`Document ${documentId} not found`);
      }

      // Step 1: Retry OpenAI upload if needed
      if (
        doc.openaiUploadStatus === OpenAIUploadStatus.FAILED &&
        (doc.openaiRetryCount || 0) < 10
      ) {
        await this.retryOpenAIUpload(doc, job);
        job.progress(50);

        // Refresh document after OpenAI upload
        const updatedDoc = await this.prismaService.document.findUnique({
          where: { id: documentId },
          select: {
            openaiUploadStatus: true,
            openaiTextFileId: true,
            openaiFileId: true,
          },
        });

        // Update doc reference for vector store step
        Object.assign(doc, updatedDoc);
      }

      // Step 2: Retry vector store upload if needed
      if (
        (doc.vectorStoreStatus === VectorStoreUploadStatus.FAILED ||
          doc.vectorStoreStatus === VectorStoreUploadStatus.PENDING) &&
        doc.caseId
      ) {
        if ((doc.vectorStoreRetryCount || 0) < 10) {
          await this.retryVectorStoreUpload(doc, job);
        } else {
          this.logger.warn(
            `Document ${documentId} exceeded max vector store retry attempts`,
          );
        }
      }

      job.progress(100);
      this.logger.log(`Document recovery completed: ${documentId}`);
    } catch (error) {
      this.logger.error(
        `Document recovery failed for ${documentId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  private async retryOpenAIUpload(doc: any, job: Job): Promise<void> {
    try {
      this.logger.log(`Retrying OpenAI upload for: ${doc.id}`);

      // Get or re-extract text
      let textToUpload = doc.extractedText;

      if (!textToUpload) {
        // Need to re-extract text
        this.logger.log(`Re-extracting text for document: ${doc.id}`);
        const buffer = await this.downloadFile(doc.filename);
        const result = await this.textExtractionService.extractTextWithMetadata(
          {
            buffer,
            filename: doc.originalName,
            mimeType: doc.mimeType,
          },
          doc.id, // Pass documentId for progress tracking
        );
        textToUpload = result.text;

        // Update extracted text in database
        await this.prismaService.document.update({
          where: { id: doc.id },
          data: { extractedText: textToUpload },
        });
      }

      // Upload to OpenAI
      const textFilename = doc.originalName.replace(/\.[^.]+$/, '_extracted.txt');
      const textBuffer = Buffer.from(textToUpload || '', 'utf-8');

      const uploadResult = await this.openaiFileService.uploadFileToOpenAI(
        textBuffer,
        textFilename,
        'text/plain',
      );

      // Update status
      await this.prismaService.document.update({
        where: { id: doc.id },
        data: {
          openaiTextFileId: uploadResult.fileId,
          openaiUploadStatus: OpenAIUploadStatus.COMPLETED,
          openaiRetryCount: { increment: 1 },
          lastOpenaiUploadAt: new Date(),
        },
      });

      this.logger.log(
        `OpenAI upload retry successful: ${doc.id} (file: ${uploadResult.fileId})`,
      );
    } catch (error) {
      this.logger.error(
        `OpenAI upload retry failed: ${doc.id}`,
        error.stack,
      );

      await this.prismaService.document.update({
        where: { id: doc.id },
        data: {
          openaiUploadStatus: OpenAIUploadStatus.FAILED,
          openaiUploadError: error.message,
          openaiRetryCount: { increment: 1 },
          lastOpenaiUploadAt: new Date(),
          requiresManualReview: doc.openaiRetryCount >= 9,
          uploadHealthStatus: UploadHealthStatus.FAILED,
        },
      });

      throw error;
    }
  }

  private async retryVectorStoreUpload(doc: any, job: Job): Promise<void> {
    try {
      this.logger.log(`Retrying vector store upload for: ${doc.id}`);

      const fileIdForVectorStore = doc.openaiTextFileId || doc.openaiFileId;

      if (!fileIdForVectorStore) {
        throw new Error('No OpenAI file ID available for vector store upload');
      }

      if (!doc.caseId) {
        throw new Error('Document has no case assignment');
      }

      // Update status to UPLOADING
      await this.prismaService.document.update({
        where: { id: doc.id },
        data: {
          vectorStoreStatus: VectorStoreUploadStatus.UPLOADING,
        },
      });

      // Get or create vector store for case
      const caseData = await this.prismaService.case.findUnique({
        where: { id: doc.caseId },
        select: { vectorStoreId: true, caseNumber: true },
      });

      if (!caseData) {
        throw new Error(`Case ${doc.caseId} not found`);
      }

      let vectorStoreId = caseData.vectorStoreId;

      if (!vectorStoreId) {
        this.logger.log(
          `Creating vector store for case: ${doc.caseId}`,
        );

        const vectorStore = await this.vectorStoreService.createVectorStore({
          caseId: doc.caseId,
          name: `Case Documents - ${caseData.caseNumber}`,
          expiresAfter: { anchor: 'last_active_at', days: 365 },
        });

        vectorStoreId = vectorStore.id;

        await this.prismaService.case.update({
          where: { id: doc.caseId },
          data: { vectorStoreId },
        });
      }

      // Upload to vector store
      const vectorStoreFile =
        await this.vectorStoreService.uploadFileToVectorStore(
          vectorStoreId,
          fileIdForVectorStore,
        );

      // Update document
      await this.prismaService.document.update({
        where: { id: doc.id },
        data: {
          vectorStoreFileId: vectorStoreFile.id,
          vectorStoreStatus: vectorStoreFile.status,
          vectorStoreRetryCount: { increment: 1 },
          lastVectorStoreCheck: new Date(),
        },
      });

      // Poll for completion
      const finalStatus = await this.vectorStoreService.pollFileStatus(
        vectorStoreId,
        vectorStoreFile.id,
        20,
        3000,
      );

      await this.prismaService.document.update({
        where: { id: doc.id },
        data: {
          vectorStoreStatus: finalStatus.status,
          vectorStoreError: finalStatus.last_error?.message || null,
          lastVectorStoreCheck: new Date(),
          uploadHealthStatus:
            finalStatus.status === 'completed'
              ? UploadHealthStatus.HEALTHY
              : UploadHealthStatus.DEGRADED,
          requiresManualReview: doc.vectorStoreRetryCount >= 9,
        },
      });

      this.logger.log(
        `Vector store retry successful: ${doc.id} (status: ${finalStatus.status})`,
      );
    } catch (error) {
      this.logger.error(
        `Vector store retry failed: ${doc.id}`,
        error.stack,
      );

      await this.prismaService.document.update({
        where: { id: doc.id },
        data: {
          vectorStoreStatus: VectorStoreUploadStatus.FAILED,
          vectorStoreError: error.message,
          vectorStoreRetryCount: { increment: 1 },
          lastVectorStoreCheck: new Date(),
          requiresManualReview: doc.vectorStoreRetryCount >= 9,
          uploadHealthStatus: UploadHealthStatus.FAILED,
        },
      });

      throw error;
    }
  }

  private async downloadFile(filename: string): Promise<Buffer> {
    try {
      return await this.fileStorageService.downloadFile(filename);
    } catch (error) {
      this.logger.error(
        `Failed to download file: ${filename}`,
        error.stack,
      );
      throw new Error(`File download failed: ${error.message}`);
    }
  }

  @OnQueueActive()
  onActive(job: Job) {
    this.logger.log(`Processing recovery job: ${job.id} (${job.name})`);
  }

  @OnQueueCompleted()
  onCompleted(job: Job) {
    this.logger.log(`Recovery job completed: ${job.id} (${job.name})`);
  }

  @OnQueueFailed()
  onFailed(job: Job, err: Error) {
    this.logger.error(
      `Recovery job failed: ${job.id} (${job.name})`,
      err.stack,
    );
  }
}
