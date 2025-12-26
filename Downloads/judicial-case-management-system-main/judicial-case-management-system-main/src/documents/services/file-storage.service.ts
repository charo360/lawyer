import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
  Inject,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger as WinstonLogger } from 'winston';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as crypto from 'crypto';

export interface UploadFileOptions {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  caseId?: string;
  documentType?: string;
}

export interface UploadResult {
  fileUrl: string;
  filename: string;
  fileHash: string;
  size: number;
}

@Injectable()
export class FileStorageService {
  private readonly logger = new Logger(FileStorageService.name);
  private readonly s3Client: S3Client;
  private readonly bucket: string;
  private readonly region: string;
  private readonly baseUrl: string;

  constructor(
    private readonly configService: ConfigService,
    @Inject(WINSTON_MODULE_PROVIDER)
    private readonly winstonLogger: WinstonLogger,
  ) {
    // Initialize DigitalOcean Spaces (S3-compatible) client
    const region = this.configService.get<string>('DO_SPACES_REGION');
    const bucket = this.configService.get<string>('DO_SPACES_BUCKET');
    const accessKeyId = this.configService.get<string>('DO_SPACES_KEY');
    const secretAccessKey = this.configService.get<string>('DO_SPACES_SECRET');

    if (!region || !bucket || !accessKeyId || !secretAccessKey) {
      throw new Error(
        'DigitalOcean Spaces configuration is missing. Please check DO_SPACES_REGION, DO_SPACES_BUCKET, DO_SPACES_KEY, and DO_SPACES_SECRET environment variables.',
      );
    }

    this.region = region;
    this.bucket = bucket;

    this.baseUrl = `https://${this.bucket}.${this.region}.digitaloceanspaces.com`;

    this.s3Client = new S3Client({
      endpoint: `https://${this.region}.digitaloceanspaces.com`,
      region: this.region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      forcePathStyle: false, // Use virtual hosted-style URLs
    });

    this.logger.log(
      `FileStorageService initialized with bucket: ${this.bucket}`,
    );
  }

  /**
   * Generate a secure filename with timestamp and hash
   */
  private generateSecureFilename(
    originalName: string,
    caseId?: string,
  ): string {
    const timestamp = Date.now();
    const randomHash = crypto.randomBytes(8).toString('hex');
    const extension = this.getFileExtension(originalName);

    // Create a path structure: judicial/documents/[caseId]/[year]/[month]/[filename]
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');

    const basePath = caseId
      ? `judicial/documents/${caseId}/${year}/${month}`
      : `judicial/documents/general/${year}/${month}`;

    const filename = `${timestamp}_${randomHash}${extension}`;

    return `${basePath}/${filename}`;
  }

  /**
   * Get file extension from filename
   */
  private getFileExtension(filename: string): string {
    const lastDot = filename.lastIndexOf('.');
    return lastDot > 0 ? filename.substring(lastDot) : '';
  }

  /**
   * Calculate SHA-256 hash of file buffer
   */
  private calculateFileHash(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Upload file to DigitalOcean Spaces with timeout and retry logic
   */
  async uploadFile(options: UploadFileOptions): Promise<UploadResult> {
    const maxRetries = 3;
    const uploadTimeout = 60000; // 60 seconds
    let lastError: any;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const { buffer, originalName, mimeType, caseId, documentType } =
          options;

        // Generate secure filename and calculate hash (only once on first attempt)
        const filename = this.generateSecureFilename(originalName, caseId);
        const fileHash = this.calculateFileHash(buffer);

        this.logger.log(
          `Uploading file (attempt ${attempt}/${maxRetries}): ${filename} (${buffer.length} bytes)`,
        );
        this.winstonLogger.info('File upload started', {
          filename,
          originalName,
          mimeType,
          size: buffer.length,
          caseId,
          documentType,
          attempt,
        });

        // Prepare upload command
        const uploadCommand = new PutObjectCommand({
          Bucket: this.bucket,
          Key: filename,
          Body: buffer,
          ContentType: mimeType,
          ContentLength: buffer.length,
          Metadata: {
            originalName: originalName,
            uploadedAt: new Date().toISOString(),
            caseId: caseId || '',
            documentType: documentType || '',
            fileHash: fileHash,
          },
          ACL: 'private',
        });

        // Execute upload with timeout
        const uploadPromise = this.s3Client.send(uploadCommand);
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Upload timeout after 60 seconds')),
            uploadTimeout,
          ),
        );

        const result = (await Promise.race([
          uploadPromise,
          timeoutPromise,
        ])) as any;

        const fileUrl = `${this.baseUrl}/${filename}`;

        this.winstonLogger.info('File uploaded successfully', {
          filename,
          fileUrl,
          fileHash,
          size: buffer.length,
          etag: result.ETag,
          attempt,
        });

        return {
          fileUrl,
          filename,
          fileHash,
          size: buffer.length,
        };
      } catch (error) {
        lastError = error;

        this.logger.error(
          `Upload attempt ${attempt}/${maxRetries} failed: ${error.message}`,
          error.stack,
        );
        this.winstonLogger.error('File upload attempt failed', {
          originalName: options.originalName,
          error: error.message,
          errorName: error.name,
          caseId: options.caseId,
          attempt,
        });

        // Don't retry for certain errors
        const nonRetryableErrors = [
          'AccessDenied',
          'InvalidAccessKeyId',
          'SignatureDoesNotMatch',
        ];
        if (
          nonRetryableErrors.some((errName) => error.name?.includes(errName))
        ) {
          this.logger.error(
            'Non-retryable error encountered, failing immediately',
          );
          break;
        }

        // If this is the last attempt, throw the error
        if (attempt === maxRetries) {
          break;
        }

        // Wait before retrying (exponential backoff: 1s, 2s, 4s)
        const waitTime = 1000 * Math.pow(2, attempt - 1);
        this.logger.log(`Waiting ${waitTime}ms before retry...`);
        await new Promise((resolve) => setTimeout(resolve, waitTime));
      }
    }

    // All retries failed
    this.logger.error('All upload attempts failed', lastError?.stack);
    this.winstonLogger.error('File upload failed after all retries', {
      originalName: options.originalName,
      error: lastError?.message,
      caseId: options.caseId,
    });

    throw new InternalServerErrorException(
      `Failed to upload file after ${maxRetries} attempts: ${lastError?.message}`,
    );
  }

  /**
   * Delete file from DigitalOcean Spaces
   */
  async deleteFile(filename: string): Promise<void> {
    try {
      this.logger.log(`Deleting file: ${filename}`);

      const deleteCommand = new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: filename,
      });

      await this.s3Client.send(deleteCommand);

      this.winstonLogger.info('File deleted successfully', { filename });
    } catch (error) {
      this.logger.error(`Failed to delete file: ${error.message}`, error.stack);
      this.winstonLogger.error('File deletion failed', {
        filename,
        error: error.message,
      });

      throw new InternalServerErrorException(
        `Failed to delete file: ${error.message}`,
      );
    }
  }

  /**
   * Generate a presigned URL for secure file access
   */
  async getPresignedUrl(
    filename: string,
    expiresIn: number = 3600,
  ): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: filename,
      });

      const presignedUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn, // Default 1 hour
      });

      this.winstonLogger.info('Presigned URL generated', {
        filename,
        expiresIn,
      });

      return presignedUrl;
    } catch (error) {
      this.logger.error(
        `Failed to generate presigned URL: ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException(
        `Failed to generate presigned URL: ${error.message}`,
      );
    }
  }

  /**
   * Download file content from DigitalOcean Spaces
   */
  async downloadFile(filename: string): Promise<Buffer> {
    try {
      this.logger.log(`Downloading file: ${filename}`);

      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: filename,
      });

      const response = await this.s3Client.send(command);

      if (!response.Body) {
        throw new Error('File content is empty or unavailable');
      }

      // Convert the response body to a Buffer
      const buffer = await this.streamToBuffer(response.Body);

      this.winstonLogger.info('File downloaded successfully', {
        filename,
        size: buffer.length,
        contentType: response.ContentType,
      });

      return buffer;
    } catch (error) {
      this.logger.error(
        `Failed to download file: ${filename} - ${error.message}`,
        error.stack,
      );
      this.winstonLogger.error('File download failed', {
        filename,
        error: error.message,
      });

      if (error.name === 'NoSuchKey') {
        throw new BadRequestException(`File not found: ${filename}`);
      }

      throw new InternalServerErrorException(
        `Failed to download file: ${error.message}`,
      );
    }
  }

  /**
   * Convert AWS SDK response body stream to Buffer
   */
  private async streamToBuffer(stream: any): Promise<Buffer> {
    if (Buffer.isBuffer(stream)) {
      return stream;
    }

    if (stream instanceof Uint8Array) {
      return Buffer.from(stream);
    }

    // Handle readable streams
    const chunks: Buffer[] = [];

    if (stream.readable) {
      for await (const chunk of stream) {
        chunks.push(chunk instanceof Buffer ? chunk : Buffer.from(chunk));
      }
    } else {
      // Handle other stream types or direct data
      const data = await stream.transformToByteArray();
      return Buffer.from(data);
    }

    return Buffer.concat(chunks);
  }

  /**
   * Check if file exists in storage
   */
  async fileExists(filename: string): Promise<boolean> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: filename,
      });

      await this.s3Client.send(command);
      return true;
    } catch (error) {
      if (error.name === 'NoSuchKey') {
        return false;
      }
      throw error;
    }
  }

  /**
   * Get storage statistics
   */
  getStorageInfo(): { bucket: string; region: string; baseUrl: string } {
    return {
      bucket: this.bucket,
      region: this.region,
      baseUrl: this.baseUrl,
    };
  }
}
