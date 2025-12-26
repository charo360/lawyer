import {
  Injectable,
  Logger,
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
// Dynamic import for ESM module
const fileTypeFromBuffer = async (buffer: Buffer) => {
  const { fileTypeFromBuffer: ftfb } = await import('file-type');
  return ftfb(buffer);
};
import * as crypto from 'crypto';

export interface FileValidationResult {
  isValid: boolean;
  detectedMimeType?: string;
  detectedExtension?: string;
  errors: string[];
}

export interface FileSecurityScan {
  isSecure: boolean;
  threats: string[];
  fileHash: string;
}

@Injectable()
export class FileValidationService {
  private readonly logger = new Logger(FileValidationService.name);

  // Allowed file types for legal documents
  private readonly ALLOWED_MIME_TYPES = [
    'application/pdf', // PDF
    'application/msword', // DOC
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // DOCX
    'text/plain', // TXT
    'application/rtf', // RTF
    'audio/mpeg', // MP3
    'audio/mp3', // MP3 alternative
    'audio/wav', // WAV
    'audio/wave', // WAV alternative
    'audio/x-wav', // WAV alternative
    'audio/m4a', // M4A
    'audio/aac', // AAC
    'audio/flac', // FLAC
    'audio/ogg', // OGG
    'audio/webm', // WebM
    'video/mp4', // MP4 (for video files with audio)
  ];

  private readonly ALLOWED_EXTENSIONS = [
    '.pdf',
    '.doc',
    '.docx',
    '.txt',
    '.rtf',
    // Audio extensions
    '.mp3',
    '.wav',
    '.m4a',
    '.aac',
    '.flac',
    '.ogg',
    '.webm',
    '.mp4',
  ];

  // File size limits (in bytes)
  private readonly MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
  private readonly MIN_FILE_SIZE = 1024; // 1KB

  // Security patterns to detect potentially malicious content
  private readonly SUSPICIOUS_PATTERNS = [
    // Script injection patterns
    /<script[^>]*>.*?<\/script>/gi,
    /javascript:/gi,
    /vbscript:/gi,
    /onload=/gi,
    /onerror=/gi,

    // Executable patterns
    /\.exe$/gi,
    /\.bat$/gi,
    /\.cmd$/gi,
    /\.scr$/gi,
    /\.com$/gi,
    /\.pif$/gi,

    // Archive bombs
    /PK\x03\x04/g, // ZIP signature (basic detection)
  ];

  constructor(private readonly configService: ConfigService) {}

  /**
   * Validate file type, size, and basic security
   */
  async validateFile(
    buffer: Buffer,
    originalName: string,
    declaredMimeType: string,
  ): Promise<FileValidationResult> {
    const errors: string[] = [];

    try {
      // 1. File size validation
      const sizeValidation = this.validateFileSize(buffer.length);
      if (!sizeValidation.isValid) {
        errors.push(...sizeValidation.errors);
      }

      // 2. File extension validation
      const extensionValidation = this.validateFileExtension(originalName);
      if (!extensionValidation.isValid) {
        errors.push(...extensionValidation.errors);
      }

      // 3. MIME type detection and validation
      const mimeValidation = await this.validateMimeType(
        buffer,
        declaredMimeType,
      );
      if (!mimeValidation.isValid) {
        errors.push(...mimeValidation.errors);
      }

      // 4. Basic security scan
      // const securityScan = await this.performSecurityScan(buffer, originalName);
      // if (!securityScan.isSecure) {
      //   errors.push(
      //     ...securityScan.threats.map((threat) => `Security threat: ${threat}`),
      //   );
      // }

      const isValid = errors.length === 0;

      this.logger.log(
        `File validation ${isValid ? 'passed' : 'failed'}: ${originalName}`,
      );

      return {
        isValid,
        detectedMimeType: mimeValidation.detectedMimeType,
        detectedExtension: this.getFileExtension(originalName),
        errors,
      };
    } catch (error) {
      this.logger.error(`File validation error: ${error.message}`, error.stack);
      return {
        isValid: false,
        errors: [`Validation error: ${error.message}`],
      };
    }
  }

  /**
   * Validate file size
   */
  private validateFileSize(fileSize: number): {
    isValid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (fileSize > this.MAX_FILE_SIZE) {
      errors.push(
        `File size (${this.formatFileSize(fileSize)}) exceeds maximum allowed size (${this.formatFileSize(this.MAX_FILE_SIZE)})`,
      );
    }

    if (fileSize < this.MIN_FILE_SIZE) {
      errors.push(
        `File size (${this.formatFileSize(fileSize)}) is below minimum required size (${this.formatFileSize(this.MIN_FILE_SIZE)})`,
      );
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Validate file extension
   */
  private validateFileExtension(filename: string): {
    isValid: boolean;
    errors: string[];
  } {
    const extension = this.getFileExtension(filename).toLowerCase();
    const errors: string[] = [];

    if (!extension) {
      errors.push('File must have a valid extension');
    } else if (!this.ALLOWED_EXTENSIONS.includes(extension)) {
      errors.push(
        `File extension '${extension}' is not allowed. Allowed extensions: ${this.ALLOWED_EXTENSIONS.join(', ')}`,
      );
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Validate and detect MIME type
   */
  private async validateMimeType(
    buffer: Buffer,
    declaredMimeType: string,
  ): Promise<{
    isValid: boolean;
    errors: string[];
    detectedMimeType?: string;
  }> {
    const errors: string[] = [];

    try {
      // Detect actual MIME type from file content
      const fileTypeResult = await fileTypeFromBuffer(buffer);
      const detectedMimeType = fileTypeResult?.mime;

      // Check declared MIME type
      if (!this.ALLOWED_MIME_TYPES.includes(declaredMimeType)) {
        errors.push(`Declared MIME type '${declaredMimeType}' is not allowed`);
      }

      // Check detected MIME type (if detected)
      if (detectedMimeType) {
        if (!this.ALLOWED_MIME_TYPES.includes(detectedMimeType)) {
          errors.push(
            `Detected MIME type '${detectedMimeType}' is not allowed`,
          );
        }

        // Check for MIME type mismatch (potential spoofing)
        if (declaredMimeType !== detectedMimeType) {
          // Allow some common mismatches for Office documents
          const allowedMismatches = this.isAllowedMimeTypeMismatch(
            declaredMimeType,
            detectedMimeType,
          );
          if (!allowedMismatches) {
            errors.push(
              `MIME type mismatch: declared '${declaredMimeType}', detected '${detectedMimeType}'`,
            );
          }
        }
      }

      return {
        isValid: errors.length === 0,
        errors,
        detectedMimeType,
      };
    } catch (error) {
      errors.push(`MIME type detection failed: ${error.message}`);
      return {
        isValid: false,
        errors,
      };
    }
  }

  /**
   * Perform basic security scanning
   */
  private async performSecurityScan(
    buffer: Buffer,
    filename: string,
  ): Promise<FileSecurityScan> {
    const threats: string[] = [];
    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');

    try {
      // Convert buffer to string for pattern matching (first 64KB only)
      const contentSample = buffer.slice(0, 65536).toString('binary');

      // Check for suspicious patterns
      for (const pattern of this.SUSPICIOUS_PATTERNS) {
        if (pattern.test(contentSample)) {
          threats.push(`Suspicious pattern detected: ${pattern.source}`);
        }
      }

      // Check for embedded executables (basic check)
      if (this.containsExecutableSignatures(buffer)) {
        threats.push('Potential embedded executable detected');
      }

      // Check filename for suspicious characters
      if (this.hasSuspiciousFilename(filename)) {
        threats.push('Suspicious filename detected');
      }

      // Check for unusually high entropy (possible encryption/compression bomb)
      const entropy = this.calculateEntropy(buffer.slice(0, 1024));
      if (entropy > 7.8) {
        threats.push(
          'High entropy content detected (possible encryption or compression)',
        );
      }

      return {
        isSecure: threats.length === 0,
        threats,
        fileHash,
      };
    } catch (error) {
      threats.push(`Security scan error: ${error.message}`);
      return {
        isSecure: false,
        threats,
        fileHash,
      };
    }
  }

  /**
   * Check for allowed MIME type mismatches
   */
  private isAllowedMimeTypeMismatch(
    declared: string,
    detected: string,
  ): boolean {
    // Common acceptable mismatches
    const allowedMismatches = [
      // Office documents sometimes have generic application/octet-stream
      ['application/msword', 'application/octet-stream'],
      [
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/octet-stream',
      ],
      ['application/pdf', 'application/octet-stream'],
    ];

    return allowedMismatches.some(
      ([type1, type2]) =>
        (declared === type1 && detected === type2) ||
        (declared === type2 && detected === type1),
    );
  }

  /**
   * Check for executable signatures in file content
   */
  private containsExecutableSignatures(buffer: Buffer): boolean {
    const signatures = [
      Buffer.from([0x4d, 0x5a]), // DOS/PE executable
      Buffer.from([0x7f, 0x45, 0x4c, 0x46]), // ELF executable
      Buffer.from([0xfe, 0xed, 0xfa, 0xce]), // Mach-O executable (32-bit)
      Buffer.from([0xfe, 0xed, 0xfa, 0xcf]), // Mach-O executable (64-bit)
    ];

    for (const signature of signatures) {
      if (buffer.indexOf(signature) === 0) {
        return true;
      }
    }

    return false;
  }

  /**
   * Check for suspicious filename patterns
   */
  private hasSuspiciousFilename(filename: string): boolean {
    const suspiciousPatterns = [
      /\.\w+\.exe$/i, // Double extension
      /[\x00-\x1f\x7f-\x9f]/g, // Control characters
      /[<>:"|?*]/g, // Invalid filename characters
      /^\./, // Hidden files
      /\s+$/, // Trailing spaces
    ];

    return suspiciousPatterns.some((pattern) => pattern.test(filename));
  }

  /**
   * Calculate Shannon entropy of data
   */
  private calculateEntropy(buffer: Buffer): number {
    const freq = new Map<number, number>();

    // Count byte frequencies
    for (const byte of buffer) {
      freq.set(byte, (freq.get(byte) || 0) + 1);
    }

    // Calculate entropy
    let entropy = 0;
    const length = buffer.length;

    for (const count of freq.values()) {
      const probability = count / length;
      entropy -= probability * Math.log2(probability);
    }

    return entropy;
  }

  /**
   * Get file extension from filename
   */
  private getFileExtension(filename: string): string {
    const lastDot = filename.lastIndexOf('.');
    return lastDot > 0 ? filename.substring(lastDot).toLowerCase() : '';
  }

  /**
   * Format file size for human readability
   */
  private formatFileSize(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(1)} ${units[unitIndex]}`;
  }
}
