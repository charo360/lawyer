import { io, Socket } from 'socket.io-client';

const WS_URL = process.env.REACT_APP_WS_URL || 'http://localhost:3001';

class WebSocketService {
  private socket: Socket | null = null;

  connect(consultationId: string, userId: string) {
    if (this.socket?.connected) {
      return this.socket;
    }

    this.socket = io(`${WS_URL}/public/consultations`, {
      auth: {
        token: localStorage.getItem('token'),
      },
    });

    this.socket.on('connect', () => {
      console.log('WebSocket connected');
      this.socket?.emit('join_consultation', { consultationId, userId });
    });

    this.socket.on('disconnect', () => {
      console.log('WebSocket disconnected');
    });

    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  sendMessage(consultationId: string, userId: string, content: string) {
    this.socket?.emit('send_message', {
      consultationId,
      userId,
      content,
    });
  }

  onNewMessage(callback: (data: any) => void) {
    this.socket?.on('new_message', callback);
  }

  onAITyping(callback: (data: any) => void) {
    this.socket?.on('ai_typing', callback);
  }

  onDocumentGenerated(callback: (data: any) => void) {
    this.socket?.on('document_generated', callback);
  }

  onLawyerAssigned(callback: (data: any) => void) {
    this.socket?.on('lawyer_assigned', callback);
  }

  removeAllListeners() {
    this.socket?.removeAllListeners();
  }
}

export const wsService = new WebSocketService();
export default wsService;
