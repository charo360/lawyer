import { Injectable, Logger } from '@nestjs/common';
import { OpenAI, toFile } from 'openai';
import { UploadRetryService, RetryResult } from './upload-retry.service';

export interface OpenAIFileUploadResult {
  fileId: string;
  filename: string;
  bytes: number;
  status: string;
  purpose: string;
}

export interface OpenAIFileValidation {
  isSupported: boolean;
  errors: string[];
  normalizedMimeType?: string;
}

@Injectable()
export class OpenAIFileService {
  private readonly logger = new Logger(OpenAIFileService.name);
  private readonly openai: OpenAI;

  // OpenAI supported MIME types for file search
  private readonly supportedMimeTypes = new Set([
    // Document formats
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
    'application/msword', // .doc
    'application/vnd.openxmlformats-officedocument.presentationml.presentation', // .pptx
    'application/vnd.ms-powerpoint', // .ppt
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
    'application/vnd.ms-excel', // .xls

    // Text formats
    'text/plain', // .txt
    'text/markdown', // .md
    'text/html', // .html
    'text/csv', // .csv
    'application/json', // .json
    'application/jsonl', // .jsonl

    // Code formats
    'text/x-python', // .py
    'text/javascript', // .js
    'application/x-javascript', // .js
    'text/x-typescript', // .ts
    'application/typescript', // .ts

    // Rich text formats
    'application/rtf', // .rtf
  ]);

  constructor(private readonly uploadRetryService: UploadRetryService) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Validate if file is supported by OpenAI Files API
   */
  validateFileForOpenAI(
    mimeType: string,
    filename: string,
  ): OpenAIFileValidation {
    const errors: string[] = [];
    const normalizedMimeType = mimeType.toLowerCase();

    // Check MIME type support
    if (!this.supportedMimeTypes.has(normalizedMimeType)) {
      errors.push(
        `MIME type '${mimeType}' is not supported by OpenAI Files API`,
      );
    }

    // Check file extension as fallback
    const extension = filename.toLowerCase().split('.').pop();
    const supportedExtensions = [
      'pdf',
      'docx',
      'doc',
      'pptx',
      'ppt',
      'xlsx',
      'xls',
      'txt',
      'md',
      'html',
      'csv',
      'json',
      'jsonl',
      'py',
      'js',
      'ts',
      'rtf',
    ];

    if (extension && !supportedExtensions.includes(extension)) {
      errors.push(
        `File extension '.${extension}' is not supported by OpenAI Files API`,
      );
    }

    // Additional validations
    if (
      normalizedMimeType.startsWith('text/') &&
      !filename.match(/\.(txt|md|html|csv|json|jsonl|py|js|ts)$/i)
    ) {
      errors.push('Text MIME type must have proper file extension');
    }

    return {
      isSupported: errors.length === 0,
      errors,
      normalizedMimeType: errors.length === 0 ? normalizedMimeType : undefined,
    };
  }

  /**
   * Upload file to OpenAI Files API for assistant use
   */
  async uploadFileToOpenAI(
    buffer: Buffer,
    filename: string,
    mimeType: string,
  ): Promise<OpenAIFileUploadResult> {
    try {
      this.logger.debug(`Uploading file to OpenAI: ${filename} (${mimeType})`);

      // Validate file first
      const validation = this.validateFileForOpenAI(mimeType, filename);
      if (!validation.isSupported) {
        throw new Error(
          `File not supported for OpenAI upload: ${validation.errors.join(', ')}`,
        );
      }

      // Create file object for OpenAI
      const file = await toFile(buffer, filename);

      // Upload to OpenAI
      const uploadResponse = await this.openai.files.create({
        file: file,
        purpose: 'assistants', // For use with Assistants API
      });

      this.logger.log(
        `File uploaded to OpenAI successfully: ${uploadResponse.id}`,
      );

      return {
        fileId: uploadResponse.id,
        filename: uploadResponse.filename,
        bytes: uploadResponse.bytes,
        status: uploadResponse.status || 'uploaded',
        purpose: uploadResponse.purpose,
      };
    } catch (error) {
      this.logger.error(
        `Failed to upload file to OpenAI: ${filename}`,
        error.stack,
      );
      throw new Error(`OpenAI file upload failed: ${error.message}`);
    }
  }

  /**
   * Upload file to OpenAI with automatic retry logic
   * Wraps uploadFileToOpenAI with exponential backoff retry mechanism
   */
  async uploadFileWithRetry(
    buffer: Buffer,
    filename: string,
    mimeType: string,
    documentId: string,
  ): Promise<RetryResult<OpenAIFileUploadResult>> {
    return this.uploadRetryService.executeWithRetry(
      () => this.uploadFileToOpenAI(buffer, filename, mimeType),
      {
        maxAttempts: 3,
        operationType: 'openai-upload',
        documentId,
        exponentialBackoff: true,
      },
    );
  }

  /**
   * Get file information from OpenAI
   */
  async getFileInfo(fileId: string): Promise<any> {
    try {
      const fileInfo = await this.openai.files.retrieve(fileId);
      return fileInfo;
    } catch (error) {
      this.logger.error(
        `Failed to retrieve OpenAI file info: ${fileId}`,
        error.stack,
      );
      throw new Error(`Failed to get OpenAI file info: ${error.message}`);
    }
  }

  /**
   * Delete file from OpenAI
   */
  async deleteFileFromOpenAI(fileId: string): Promise<boolean> {
    try {
      this.logger.debug(`Deleting file from OpenAI: ${fileId}`);

      const deleteResponse = await this.openai.files.delete(fileId);

      const success = deleteResponse.deleted === true;

      if (success) {
        this.logger.log(`File deleted from OpenAI successfully: ${fileId}`);
      } else {
        this.logger.warn(`OpenAI file deletion may have failed: ${fileId}`);
      }

      return success;
    } catch (error) {
      this.logger.error(`Failed to delete OpenAI file: ${fileId}`, error.stack);

      // Don't throw error for deletion failures - log and continue
      // This prevents database operations from failing due to OpenAI API issues
      return false;
    }
  }

  /**
   * List files from OpenAI (for debugging/monitoring)
   */
  async listFiles(purpose?: string): Promise<any[]> {
    try {
      const response = await this.openai.files.list({
        purpose: purpose || 'assistants',
      });

      return response.data || [];
    } catch (error) {
      this.logger.error('Failed to list OpenAI files', error.stack);
      throw new Error(`Failed to list OpenAI files: ${error.message}`);
    }
  }
}
