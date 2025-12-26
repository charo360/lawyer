/**
 * OpenAI Upload Status
 * Tracks the status of file uploads to OpenAI Files API
 */
export enum OpenAIUploadStatus {
  PENDING = 'PENDING', // Waiting to be uploaded
  UPLOADING = 'UPLOADING', // Currently uploading
  COMPLETED = 'COMPLETED', // Successfully uploaded
  FAILED = 'FAILED', // Upload failed after retries
}

/**
 * Vector Store Upload Status
 * Tracks the status of documents in OpenAI Vector Store
 */
export enum VectorStoreUploadStatus {
  PENDING = 'PENDING', // Waiting to be added to vector store
  UPLOADING = 'UPLOADING', // Currently being added
  COMPLETED = 'COMPLETED', // Successfully added and indexed
  FAILED = 'FAILED', // Failed to add to vector store
  COMPLETED_WITH_WARNINGS = 'COMPLETED_WITH_WARNINGS', // Added but with warnings
}

/**
 * Upload Health Status
 * Overall health indicator for document uploads
 */
export enum UploadHealthStatus {
  HEALTHY = 'HEALTHY', // All uploads successful
  DEGRADED = 'DEGRADED', // Partial success (e.g., OpenAI ok, vector store pending/warned)
  FAILED = 'FAILED', // Critical failures in upload pipeline
}

/**
 * Helper functions for status management
 */
export class UploadStatusHelper {
  /**
   * Determine overall health based on individual statuses
   */
  static calculateHealthStatus(
    openaiStatus: string | null,
    vectorStoreStatus: string | null,
    hasCaseId: boolean,
  ): UploadHealthStatus {
    // If OpenAI upload failed, system is failed
    if (openaiStatus === OpenAIUploadStatus.FAILED) {
      return UploadHealthStatus.FAILED;
    }

    // If vector store failed, system is failed
    if (vectorStoreStatus === VectorStoreUploadStatus.FAILED) {
      return UploadHealthStatus.FAILED;
    }

    // If has case but vector store is pending/warning, system is degraded
    if (
      hasCaseId &&
      (vectorStoreStatus === VectorStoreUploadStatus.PENDING ||
        vectorStoreStatus ===
          VectorStoreUploadStatus.COMPLETED_WITH_WARNINGS)
    ) {
      return UploadHealthStatus.DEGRADED;
    }

    // If OpenAI is pending, system is degraded
    if (openaiStatus === OpenAIUploadStatus.PENDING) {
      return UploadHealthStatus.DEGRADED;
    }

    // All good
    return UploadHealthStatus.HEALTHY;
  }

  /**
   * Check if document needs recovery (retry)
   */
  static needsRecovery(
    openaiStatus: string | null,
    openaiRetryCount: number,
    vectorStoreStatus: string | null,
    vectorStoreRetryCount: number,
    hasCaseId: boolean,
    maxRetries: number = 10,
  ): boolean {
    // OpenAI upload failed and under retry limit
    if (
      openaiStatus === OpenAIUploadStatus.FAILED &&
      openaiRetryCount < maxRetries
    ) {
      return true;
    }

    // Vector store failed and under retry limit (only if has case)
    if (
      hasCaseId &&
      vectorStoreStatus === VectorStoreUploadStatus.FAILED &&
      vectorStoreRetryCount < maxRetries
    ) {
      return true;
    }

    // Vector store pending and has case and OpenAI completed
    if (
      hasCaseId &&
      vectorStoreStatus === VectorStoreUploadStatus.PENDING &&
      openaiStatus === OpenAIUploadStatus.COMPLETED
    ) {
      return true;
    }

    return false;
  }

  /**
   * Check if document requires manual review
   */
  static requiresManualReview(
    openaiRetryCount: number,
    vectorStoreRetryCount: number,
    maxRetries: number = 10,
  ): boolean {
    return openaiRetryCount >= maxRetries || vectorStoreRetryCount >= maxRetries;
  }
}
