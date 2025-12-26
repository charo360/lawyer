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
import { Logger, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CaseChatService } from './case-chat.service';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
// import { AuditLogService } from '../common/filters/audit-log.service';

interface AuthenticatedSocket extends Socket {
  userId: string;
  userRole: string;
}

interface ChatMessagePayload {
  caseId: string;
  sessionId?: string;
  message: string;
  contextHint?: string;
}

interface JoinRoomPayload {
  caseId: string;
  sessionId?: string;
}

@WebSocketGateway({
  namespace: '/case-chat',
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class CaseChatGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(CaseChatGateway.name);
  private readonly connectedClients = new Map<string, AuthenticatedSocket>();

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

      this.logger.log('Socket.IO Redis adapter initialized - Case chat WebSocket events will be shared across PM2 cluster workers');
    } catch (error) {
      this.logger.error('Failed to initialize Redis adapter for Socket.IO:', error);
      this.logger.warn('WebSocket will work in single-instance mode only. For PM2 cluster mode, ensure Redis is running.');
      // Don't throw - allow the app to start without Redis adapter
      // It will still work in single-instance mode
    }
  }

  constructor(
    private readonly jwtService: JwtService,
    private readonly caseChatService: CaseChatService,
    // private readonly auditLogService: AuditLogService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      // Extract token from handshake auth
      const token =
        client.handshake.auth.token ||
        client.handshake.headers.authorization?.replace('Bearer ', '');

      if (!token) {
        this.logger.warn(`Client ${client.id} connected without token`);
        client.disconnect(true);
        return;
      }

      // Verify JWT token
      const payload = this.jwtService.verify(token);
      const userId = payload.sub;
      const userRole = payload.role;

      if (!userId) {
        this.logger.warn(`Invalid token for client ${client.id}`);
        client.disconnect(true);
        return;
      }

      // Store authenticated client info
      const authClient = client as AuthenticatedSocket;
      authClient.userId = userId;
      authClient.userRole = userRole;

      this.connectedClients.set(client.id, authClient);

      // Log connection
      this.logger.debug(`Client ${client.id} connected (User: ${userId})`);

      // Send connection confirmation
      client.emit('connection:confirmed', {
        userId,
        timestamp: new Date(),
      });
    } catch (error) {
      this.logger.error(
        `Authentication failed for client ${client.id}: ${error.message}`,
      );
      client.emit('error', { message: 'Authentication failed' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.connectedClients.delete(client.id);
    this.logger.debug(`Client ${client.id} disconnected`);
  }

  /**
   * Join a chat room (case-specific or session-specific)
   */
  @SubscribeMessage('chat:join')
  async handleJoinRoom(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: JoinRoomPayload,
  ) {
    try {
      const { caseId, sessionId } = payload;

      // Validate access to case/session here if needed
      // For now, assuming JWT validation provides sufficient access control

      const roomId = sessionId ? `session:${sessionId}` : `case:${caseId}`;

      await client.join(roomId);

      this.logger.debug(`Client ${client.id} joined room ${roomId}`);

      client.emit('chat:joined', {
        roomId,
        caseId,
        sessionId,
        timestamp: new Date(),
      });

      // Log room join activity
      // this.auditLogService.logUserAction(
      //   client.userId,
      //   'CASE_CHAT_ROOM_JOINED',
      //   'ChatSession',
      //   sessionId || caseId,
      //   { caseId, sessionId, roomId },
      // );
    } catch (error) {
      this.logger.error(`Failed to join room: ${error.message}`, error.stack);
      client.emit('error', {
        message: 'Failed to join chat room',
        error: error.message,
      });
    }
  }

  /**
   * Leave a chat room
   */
  @SubscribeMessage('chat:leave')
  async handleLeaveRoom(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: JoinRoomPayload,
  ) {
    try {
      const { caseId, sessionId } = payload;
      const roomId = sessionId ? `session:${sessionId}` : `case:${caseId}`;

      await client.leave(roomId);

      this.logger.debug(`Client ${client.id} left room ${roomId}`);

      client.emit('chat:left', {
        roomId,
        caseId,
        sessionId,
        timestamp: new Date(),
      });
    } catch (error) {
      this.logger.error(`Failed to leave room: ${error.message}`, error.stack);
      client.emit('error', {
        message: 'Failed to leave chat room',
        error: error.message,
      });
    }
  }

  /**
   * Handle streaming chat messages
   */
  @SubscribeMessage('chat:message')
  async handleChatMessage(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: ChatMessagePayload,
  ) {
    const startTime = Date.now();
    const { caseId, sessionId, message, contextHint } = payload;

    try {
      this.logger.debug(
        `Processing streaming message from client ${client.id}`,
      );

      // Validate message
      if (!message || message.trim().length === 0) {
        client.emit('chat:error', { message: 'Message cannot be empty' });
        return;
      }

      if (message.length > 2000) {
        client.emit('chat:error', {
          message: 'Message too long (max 2000 characters)',
        });
        return;
      }

      // Send message received confirmation
      client.emit('chat:message_received', {
        caseId,
        sessionId,
        message,
        timestamp: new Date(),
      });

      // Process message with streaming
      await this.caseChatService.processMessageStream(
        message,
        caseId,
        client.userId,
        sessionId,
        {
          onChunk: (chunk: string) => {
            // Send content chunks as they arrive
            client.emit('chat:chunk', {
              caseId,
              sessionId,
              chunk,
              type: 'content',
              timestamp: new Date(),
            });
          },

          onSources: (sources: any[]) => {
            // Send sources immediately when retrieved
            client.emit('chat:sources', {
              caseId,
              sessionId,
              sources,
              timestamp: new Date(),
            });
          },

          onComplete: (response) => {
            const processingTime = Date.now() - startTime;

            // Send completion signal
            client.emit('chat:complete', {
              sessionId: response.sessionId,
              messageId: response.messageId,
              tokensUsed: response.tokensUsed,
              responseTime: response.responseTime,
              totalProcessingTime: processingTime,
              timestamp: new Date(),
            });

            // Notify other users in the same room about new activity
            const roomId = response.sessionId
              ? `session:${response.sessionId}`
              : `case:${caseId}`;
            client.to(roomId).emit('chat:activity', {
              caseId,
              sessionId: response.sessionId,
              userId: client.userId,
              action: 'message_sent',
              timestamp: new Date(),
            });

            this.logger.debug(
              `Streaming message completed: ${processingTime}ms, ${response.tokensUsed} tokens`,
            );
          },

          onError: (error: Error) => {
            this.logger.error(
              `Streaming chat error: ${error.message}`,
              error.stack,
            );

            client.emit('chat:error', {
              message: 'Failed to process message',
              error: error.message,
              timestamp: new Date(),
            });
          },
        },
      );

      // Log chat activity
      // this.auditLogService.logUserAction(
      //   client.userId,
      //   'CASE_CHAT_STREAMING_MESSAGE',
      //   'ChatSession',
      //   sessionId || caseId,
      //   {
      //     caseId,
      //     sessionId,
      //     messageLength: message.length,
      //     hasContextHint: !!contextHint,
      //   },
      // );
    } catch (error) {
      this.logger.error(`Chat message error: ${error.message}`, error.stack);

      client.emit('chat:error', {
        message: 'Failed to process message',
        error: error.message,
        timestamp: new Date(),
      });
    }
  }

  /**
   * Handle typing indicators
   */
  @SubscribeMessage('chat:typing')
  async handleTyping(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    payload: { caseId: string; sessionId?: string; isTyping: boolean },
  ) {
    try {
      const { caseId, sessionId, isTyping } = payload;
      const roomId = sessionId ? `session:${sessionId}` : `case:${caseId}`;

      // Broadcast typing status to other users in the room
      client.to(roomId).emit('chat:user_typing', {
        userId: client.userId,
        caseId,
        sessionId,
        isTyping,
        timestamp: new Date(),
      });
    } catch (error) {
      this.logger.error(
        `Typing indicator error: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Handle ping/pong for connection health
   */
  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: AuthenticatedSocket) {
    client.emit('pong', { timestamp: new Date() });
  }

  /**
   * Get list of active users in a room
   */
  @SubscribeMessage('chat:get_active_users')
  async handleGetActiveUsers(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: { caseId: string; sessionId?: string },
  ) {
    try {
      const { caseId, sessionId } = payload;
      const roomId = sessionId ? `session:${sessionId}` : `case:${caseId}`;

      // Get sockets in the room
      const socketsInRoom = await this.server.in(roomId).fetchSockets();

      const activeUsers = socketsInRoom.map((socket: any) => ({
        userId: socket.userId,
        userRole: socket.userRole,
        connectedAt: socket.handshake.time,
      }));

      client.emit('chat:active_users', {
        roomId,
        caseId,
        sessionId,
        activeUsers,
        count: activeUsers.length,
        timestamp: new Date(),
      });
    } catch (error) {
      this.logger.error(
        `Get active users error: ${error.message}`,
        error.stack,
      );
      client.emit('error', {
        message: 'Failed to get active users',
        error: error.message,
      });
    }
  }

  /**
   * Broadcast a message to all clients in a case room
   */
  async broadcastToCaseRoom(
    caseId: string,
    event: string,
    data: any,
    excludeUserId?: string,
  ) {
    const roomId = `case:${caseId}`;

    if (excludeUserId) {
      // Broadcast to all clients in room except specific user
      this.server
        .to(roomId)
        .except(
          Array.from(this.connectedClients.entries())
            .filter(([_, socket]) => socket.userId === excludeUserId)
            .map(([clientId]) => clientId),
        )
        .emit(event, data);
    } else {
      this.server.to(roomId).emit(event, data);
    }
  }

  /**
   * Get connection statistics
   */
  getConnectionStats() {
    return {
      totalConnections: this.connectedClients.size,
      connectedUsers: Array.from(this.connectedClients.values()).map(
        (client) => ({
          clientId: client.id,
          userId: client.userId,
          userRole: client.userRole,
          connectedAt: client.handshake.time,
        }),
      ),
    };
  }
}
