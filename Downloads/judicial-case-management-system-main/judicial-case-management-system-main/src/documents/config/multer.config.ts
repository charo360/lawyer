import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { BadRequestException } from '@nestjs/common';

// Supported file formats for text extraction
export interface SupportedFileFormat {
  mimeType: string;
  extensions: string[];
  description: string;
}

export const SUPPORTED_FILE_FORMATS: SupportedFileFormat[] = [
  {
    mimeType: 'application/pdf',
    extensions: ['.pdf'],
    description: 'PDF documents',
  },
  {
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extensions: ['.docx'],
    description: 'Microsoft Word (DOCX)',
  },
  {
    mimeType: 'application/msword',
    extensions: ['.doc'],
    description: 'Microsoft Word (DOC)',
  },
  {
    mimeType: 'text/plain',
    extensions: ['.txt'],
    description: 'Plain text files',
  },
  {
    mimeType: 'application/rtf',
    extensions: ['.rtf'],
    description: 'Rich Text Format',
  },
];

// File upload configuration for Multer
export const multerConfig: MulterOptions = {
  // Use memory storage to process files in memory before uploading to DO Spaces
  storage: require('multer').memoryStorage(),

  // Strict file filtering - only allow formats we can process for text extraction
  fileFilter: (req, file, callback) => {
    // Extract file extension
    const fileExtension = file.originalname
      .toLowerCase()
      .substring(file.originalname.lastIndexOf('.'));

    // Find matching format
    const matchingFormat = SUPPORTED_FILE_FORMATS.find(
      (format) =>
        format.mimeType === file.mimetype &&
        format.extensions.includes(fileExtension),
    );

    if (!matchingFormat) {
      console.log('File upload rejected:', {
        originalname: file.originalname,
        mimetype: file.mimetype,
        extension: fileExtension,
        reason: 'Unsupported format',
      });

      const supportedExtensions = SUPPORTED_FILE_FORMATS.flatMap(
        (f) => f.extensions,
      );
      const supportedDescriptions = SUPPORTED_FILE_FORMATS.map(
        (f) => f.description,
      );

      return callback(
        new BadRequestException(
          `Unsupported file format. Only files with text extraction capabilities are allowed.\n` +
            `Supported formats: ${supportedDescriptions.join(', ')}\n` +
            `Supported extensions: ${supportedExtensions.join(', ')}\n` +
            `Your file: ${file.originalname} (${file.mimetype})`,
        ),
        false,
      );
    }

    console.log('File upload accepted:', {
      originalname: file.originalname,
      mimetype: file.mimetype,
      extension: fileExtension,
      format: matchingFormat.description,
    });

    // Check filename for suspicious patterns
    if (hasSuspiciousFilename(file.originalname)) {
      return callback(
        new BadRequestException('Filename contains suspicious characters'),
        false,
      );
    }

    callback(null, true);
  },

  // File size limits
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max file size
    files: 10, // Maximum 10 files per request
    fieldSize: 1024 * 1024, // 1MB max field size
    fields: 20, // Maximum 20 non-file fields
  },
};

// Single file upload configuration
export const singleFileUploadConfig: MulterOptions = {
  ...multerConfig,
  limits: {
    ...multerConfig.limits,
    files: 1, // Only one file for single upload
  },
};

// Multiple files upload configuration
export const multipleFilesUploadConfig: MulterOptions = {
  ...multerConfig,
  limits: {
    ...multerConfig.limits,
    files: 10, // Up to 10 files for bulk upload
  },
};

/**
 * Check for suspicious filename patterns
 */
function hasSuspiciousFilename(filename: string): boolean {
  const suspiciousPatterns = [
    /[\x00-\x1f\x7f-\x9f]/g, // Control characters
    /[<>:"|?*]/g, // Invalid filename characters on Windows
    /^\./, // Hidden files (starting with dot)
    /\s+$/, // Trailing spaces
    /\.\w+\.exe$/i, // Double extension with exe
    /\.(bat|cmd|scr|com|pif)$/i, // Executable extensions
  ];

  return suspiciousPatterns.some((pattern) => pattern.test(filename));
}

/**
 * Error handling for Multer uploads and file validation
 */
export function handleMulterError(error: any): never {
  // Handle Multer-specific errors
  if (error.code === 'LIMIT_FILE_SIZE') {
    throw new BadRequestException('File size too large. Maximum size is 50MB.');
  }

  if (error.code === 'LIMIT_FILE_COUNT') {
    throw new BadRequestException('Too many files. Maximum 10 files allowed.');
  }

  if (error.code === 'LIMIT_UNEXPECTED_FILE') {
    throw new BadRequestException(
      'Unexpected file field. Please check your form data.',
    );
  }

  if (error.code === 'LIMIT_FIELD_COUNT') {
    throw new BadRequestException('Too many form fields.');
  }

  if (error.code === 'LIMIT_FIELD_SIZE') {
    throw new BadRequestException('Form field value too large.');
  }

  // Handle ParseFilePipe validation errors
  if (error.name === 'PayloadTooLargeException') {
    throw new BadRequestException(
      'File size exceeds the maximum allowed size of 50MB.',
    );
  }

  // Handle FileTypeValidator errors
  if (error.message && error.message.includes('validation failed')) {
    if (error.message.includes('File type validation failed')) {
      throw new BadRequestException(
        'Unsupported file format. Only files with text extraction capabilities are allowed: PDF, DOC, DOCX, TXT, and RTF.',
      );
    }
    if (error.message.includes('File size validation failed')) {
      throw new BadRequestException(
        'File size exceeds the maximum allowed size of 50MB.',
      );
    }
  }

  // Handle specific validation error messages
  if (typeof error === 'string') {
    if (error.includes('File type validation failed')) {
      throw new BadRequestException(
        'Unsupported file format. Only files with text extraction capabilities are allowed: PDF, DOC, DOCX, TXT, and RTF.',
      );
    }
    if (error.includes('File size validation failed')) {
      throw new BadRequestException(
        'File size exceeds the maximum allowed size of 50MB.',
      );
    }
  }

  // For other errors, throw the original error or a generic one
  if (error instanceof BadRequestException) {
    throw error;
  }

  // Log the actual error for debugging
  console.error('Unhandled file upload error:', {
    name: error.name,
    message: error.message,
    code: error.code,
    stack: error.stack,
  });

  throw new BadRequestException(
    `File upload validation failed: ${error.message || 'Please ensure your file is a valid PDF, DOC, DOCX, TXT, or RTF file under 50MB'}`,
  );
}
