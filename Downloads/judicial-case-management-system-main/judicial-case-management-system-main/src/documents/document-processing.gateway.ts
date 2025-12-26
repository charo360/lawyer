import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';

interface AuthenticatedSocket extends Socket {
  userId: string;
  userRole: string;
}

interface JoinRoomPayload {
  documentId: string;
  caseId?: string;
}

export interface ExtractionStartedPayload {
  documentId: string;
  filename: string;
  mimeType: string;
  fileSize: number;
}

export interface ExtractionProgressPayload {
  documentId: string;
  progress: number; // 0-100
  currentPage?: number;
  totalPages?: number;
  message?: string;
}

export interface ExtractionTextChunkPayload {
  documentId: string;
  chunk: string;
  chunkIndex: number;
  isComplete: boolean;
}

export interface ExtractionCompletedPayload {
  documentId: string;
  extractedText: string;
  pageCount?: number;
  wordCount?: number;
  language?: string;
  confidence?: number;
  extractionMethod?: string;
  summary?: string;
  keyPoints?: any;
}

export interface ExtractionFailedPayload {
  documentId: string;
  error: string;
  stage: string;
}

export interface QueueStatusPayload {
  caseId?: string;
  totalDocuments: number;
  completed: number;
  processing: number;
  pending: number;
  failed: number;
}

export interface ChunkProcessingStartedPayload {
  documentId: string;
  totalChunks: number;
  chunkSize: number;
  totalPages: number;
}

export interface ChunkProgressPayload {
  documentId: string;
  chunkIndex: number;
  startPage: number;
  endPage: number;
  totalChunks: number;
  completedChunks: number;
  progressPercentage: number;
  currentStage: string;
}

export interface ChunkFailedPayload {
  documentId: string;
  chunkIndex: number;
  startPage: number;
  endPage: number;
  error: string;
  retryCount: number;
  maxRetries: number;
  willRetry: boolean;
}

export interface DocumentProcessingFailedPayload {
  documentId: string;
  reason: string;
  failedChunks: number;
  totalChunks: number;
}

@WebSocketGateway({
  namespace: '/document-processing',
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class DocumentProcessingGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(DocumentProcessingGateway.name);
  private readonly connectedClients = new Map<string, AuthenticatedSocket>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Initialize Redis adapter for Socket.IO to enable WebSocket support in PM2 cluster mode
   * This ensures all worker processes share the same Socket.IO state
   */
  async afterInit(server: Server) {
    try {
      // Get Redis configuration from environment
      const redisHost = process.env.REDIS_HOST || 'localhost';
      const redisPort = parseInt(process.env.REDIS_PORT || '6379', 10);
      const redisPassword = process.env.REDIS_PASSWORD;
      const redisUrl = process.env.REDIS_URL || `redis://${redisHost}:${redisPort}`;

      this.logger.log(`Initializing Socket.IO Redis adapter with URL: ${redisUrl.replace(/:[^:@]*@/, ':****@')}`);

      // Create Redis clients for pub/sub
      const pubClient = createClient({
        url: redisUrl,
        password: redisPassword,
      });

      const subClient = pubClient.duplicate();

      // Handle Redis connection errors
      pubClient.on('error', (err) => {
        this.logger.error('Redis Pub Client Error:', err);
      });

      subClient.on('error', (err) => {
        this.logger.error('Redis Sub Client Error:', err);
      });

      // Connect to Redis
      await Promise.all([
        pubClient.connect(),
        subClient.connect(),
      ]);

      this.logger.log('Redis clients connected successfully');

      // Attach Redis adapter to Socket.IO server
      this.server.adapter(createAdapter(pubClient, subClient));

      this.logger.log('Socket.IO Redis adapter initialized - WebSocket events will be shared across PM2 cluster workers');
    } catch (error) {
      this.logger.error('Failed to initialize Redis adapter for Socket.IO:', error);
      this.logger.warn('WebSocket will work in single-instance mode only. For PM2 cluster mode, ensure Redis is running.');
      // Don't throw - allow the app to start without Redis adapter
      // It will still work in single-instance mode
    }
  }

  async handleConnection(client: Socket) {
    try {
      // Extract and verify JWT token
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.replace('Bearer ', '');

      if (!token) {
        this.logger.warn('Client connection rejected: No token provided');
        client.disconnect();
        return;
      }

      const payload = await this.jwtService.verifyAsync(token);
      const authenticatedClient = client as AuthenticatedSocket;
      authenticatedClient.userId = payload.sub;
      authenticatedClient.userRole = payload.role;

      this.connectedClients.set(client.id, authenticatedClient);
      this.logger.log(
        `Client connected: ${client.id} (User: ${authenticatedClient.userId})`,
      );

      client.emit('connected', {
        message: 'Connected to document processing stream',
        userId: authenticatedClient.userId,
      });
    } catch (error) {
      this.logger.error(
        `Authentication failed for client ${client.id}: ${error.message}`,
      );
      client.emit('error', { message: 'Authentication failed' });
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    this.connectedClients.delete(client.id);
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join-document-room')
  async handleJoinRoom(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: JoinRoomPayload,
  ) {
    const { documentId } = payload;
    const roomName = `document:${documentId}`;

    client.join(roomName);
    this.logger.log(
      `Client ${client.id} joined room ${roomName} for document ${documentId}`,
    );

    client.emit('joined-room', {
      documentId,
      roomName,
      message: `Joined document processing room for ${documentId}`,
    });

    // Immediately fetch and emit current document status to catch late joiners
    try {
      const document = await this.prisma.document.findUnique({
        where: { id: documentId },
        select: {
          id: true,
          filename: true,
          originalName: true,
          mimeType: true,
          size: true,
          processingStatus: true,
          processingProgress: true,
          processingError: true,
          extractedText: true,
          pageCount: true,
        },
      });

      if (document) {
        this.logger.log(
          `Emitting current status to late joiner: ${documentId} - Status: ${document.processingStatus}`,
        );

        // Emit the appropriate event based on current status
        if (document.processingStatus === 'PROCESSING') {
          // Document is currently being processed
          client.emit('extraction:started', {
            documentId: document.id,
            filename: document.originalName,
            mimeType: document.mimeType,
            fileSize: document.size,
          });

          // Also emit current progress if available
          if (document.processingProgress !== null) {
            client.emit('extraction:progress', {
              documentId: document.id,
              progress: document.processingProgress,
              message: 'Processing in progress...',
            });
          }
        } else if (document.processingStatus === 'COMPLETED') {
          // Document processing is complete
          client.emit('extraction:completed', {
            documentId: document.id,
            extractedText: document.extractedText || '',
            pageCount: document.pageCount || 0,
          });
        } else if (document.processingStatus === 'FAILED') {
          // Document processing failed
          client.emit('extraction:failed', {
            documentId: document.id,
            error: document.processingError || 'Unknown error',
            stage: 'processing',
          });
        } else if (document.processingStatus === 'PENDING') {
          // Document is queued, emit a queued status
          this.logger.log(
            `Document ${documentId} is PENDING - will start processing soon`,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to fetch document status for ${documentId}: ${error.message}`,
      );
    }

    return { success: true, documentId, roomName };
  }

  @SubscribeMessage('join-case-room')
  handleJoinCaseRoom(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: { caseId: string },
  ) {
    const { caseId } = payload;
    const roomName = `case:${caseId}`;

    client.join(roomName);
    this.logger.log(
      `Client ${client.id} joined room ${roomName} for case ${caseId}`,
    );

    return { success: true, caseId, roomName };
  }

  @SubscribeMessage('leave-document-room')
  handleLeaveRoom(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: JoinRoomPayload,
  ) {
    const { documentId } = payload;
    const roomName = `document:${documentId}`;

    client.leave(roomName);
    this.logger.log(
      `Client ${client.id} left room ${roomName} for document ${documentId}`,
    );

    return { success: true, documentId, roomName };
  }

  // ============================================
  // Emission Methods (called by services/processors)
  // ============================================

  /**
   * Emit when extraction starts for a document
   */
  emitExtractionStarted(payload: ExtractionStartedPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.debug(
      `Emitting extraction:started to ${roomName}: ${payload.filename}`,
    );
    this.server.to(roomName).emit('extraction:started', payload);
  }

  /**
   * Emit extraction progress updates
   */
  emitExtractionProgress(payload: ExtractionProgressPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.debug(
      `Emitting extraction:progress to ${roomName}: ${payload.progress}%`,
    );
    this.server.to(roomName).emit('extraction:progress', payload);
  }

  /**
   * Emit text chunks as they're extracted
   */
  emitTextChunk(payload: ExtractionTextChunkPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.debug(
      `Emitting extraction:text-chunk to ${roomName}: chunk ${payload.chunkIndex}`,
    );
    this.server.to(roomName).emit('extraction:text-chunk', payload);
  }

  /**
   * Emit when extraction completes successfully
   */
  emitExtractionCompleted(payload: ExtractionCompletedPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.log(
      `Emitting extraction:completed to ${roomName}: ${payload.wordCount} words`,
    );
    this.server.to(roomName).emit('extraction:completed', payload);
  }

  /**
   * Emit when extraction fails
   */
  emitExtractionFailed(payload: ExtractionFailedPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.error(
      `Emitting extraction:failed to ${roomName}: ${payload.error}`,
    );
    this.server.to(roomName).emit('extraction:failed', payload);
  }

  /**
   * Emit overall queue status for a case
   */
  emitQueueStatus(payload: QueueStatusPayload) {
    if (payload.caseId) {
      const roomName = `case:${payload.caseId}`;
      this.logger.debug(`Emitting queue:status to ${roomName}`);
      this.server.to(roomName).emit('queue:status', payload);
    } else {
      // Broadcast to all connected clients if no specific case
      this.server.emit('queue:status', payload);
    }
  }

  /**
   * Emit AI analysis started
   */
  emitAnalysisStarted(documentId: string) {
    const roomName = `document:${documentId}`;
    this.logger.debug(`Emitting analysis:started to ${roomName}`);
    this.server.to(roomName).emit('analysis:started', { documentId });
  }

  /**
   * Emit AI analysis completed
   */
  emitAnalysisCompleted(
    documentId: string,
    analysis: { summary?: string; keyPoints?: any },
  ) {
    const roomName = `document:${documentId}`;
    this.logger.log(`Emitting analysis:completed to ${roomName}`);
    this.server.to(roomName).emit('analysis:completed', {
      documentId,
      ...analysis,
    });
  }

  /**
   * Emit when document type is detected by AI
   */
  emitDocumentTypeDetected(
    documentId: string,
    documentType: string,
    category: string,
    confidence: number,
  ) {
    const roomName = `document:${documentId}`;
    this.logger.log(
      `Emitting document-type:detected to ${roomName}: ${documentType} (${category})`,
    );
    this.server.to(roomName).emit('document-type:detected', {
      documentId,
      documentType,
      category,
      confidence,
    });
  }

  /**
   * Emit when a case is updated with new extraction data
   */
  emitCaseUpdated(
    caseId: string,
    updateData?: {
      documentId?: string;
      extractionId?: string;
      message?: string;
    },
  ) {
    const roomName = `case:${caseId}`;
    this.logger.log(
      `Emitting case:updated to ${roomName} - document: ${updateData?.documentId || 'N/A'}`,
    );
    this.server.to(roomName).emit('case:updated', {
      caseId,
      timestamp: new Date().toISOString(),
      ...updateData,
    });
  }

  // ============================================
  // Chunked Processing Events
  // ============================================

  /**
   * Emit when chunked processing starts for a large document
   */
  emitChunkProcessingStarted(payload: ChunkProcessingStartedPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.log(
      `Emitting chunk:processing-started to ${roomName}: ${payload.totalChunks} chunks for ${payload.totalPages} pages`,
    );
    this.server.to(roomName).emit('chunk:processing-started', payload);
  }

  /**
   * Emit progress updates for each chunk completed
   */
  emitChunkProgress(payload: ChunkProgressPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.debug(
      `Emitting chunk:progress to ${roomName}: Chunk ${payload.chunkIndex + 1}/${payload.totalChunks} (${payload.progressPercentage}%)`,
    );
    this.server.to(roomName).emit('chunk:progress', payload);
  }

  /**
   * Emit when a chunk fails processing
   */
  emitChunkFailed(payload: ChunkFailedPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.warn(
      `Emitting chunk:failed to ${roomName}: Chunk ${payload.chunkIndex} failed (retry ${payload.retryCount}/${payload.maxRetries})`,
    );
    this.server.to(roomName).emit('chunk:failed', payload);
  }

  /**
   * Emit when entire document processing fails due to chunk failures
   */
  emitDocumentProcessingFailed(payload: DocumentProcessingFailedPayload) {
    const roomName = `document:${payload.documentId}`;
    this.logger.error(
      `Emitting document:processing-failed to ${roomName}: ${payload.reason}`,
    );
    this.server.to(roomName).emit('document:processing-failed', payload);
  }
}
