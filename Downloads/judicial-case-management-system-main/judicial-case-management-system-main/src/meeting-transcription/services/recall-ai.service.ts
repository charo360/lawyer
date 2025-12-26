import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';

export interface RecallBotCreateRequest {
  meeting_url: string;
  bot_name?: string;
  recording_config?: {
    transcript?: {
      provider?: {
        meeting_captions?: {};
      };
    };
    audio_mixed_mp3?: {};
    video_mixed_mp4?: {};
  };
}

export interface RecallBotResponse {
  id: string;
  meeting_url: string;
  bot_name: string;
  status_changes: Array<{
    code: string;
    sub_code?: string;
    created_at: string;
  }>;
  join_at?: string;
  recordings?: Array<{
    id: string;
    media_shortcuts?: {
      transcript?: {
        id: string;
        data?: {
          download_url: string;
        };
        provider?: {
          meeting_captions?: {};
        };
      };
    };
  }>;
}

export interface RecallTranscriptSegment {
  participant: {
    id: number;
    name: string;
    is_host: boolean;
    platform: string;
    extra_data?: any;
  };
  words: Array<{
    text: string;
    start_timestamp: {
      relative: number;
      absolute: string;
    };
    end_timestamp: {
      relative: number;
      absolute: string;
    };
  }>;
}

export interface RecallAsyncTranscriptionRequest {
  recording_id: string;
  provider?: {
    assembly_ai?: {};
    gladia?: {};
  };
}

export interface RecallAsyncTranscriptionResponse {
  id: string;
  recording_id: string;
  status: string;
  data?: {
    download_url?: string;
  };
}

@Injectable()
export class RecallAiService {
  private readonly logger = new Logger(RecallAiService.name);
  private readonly axiosInstance: AxiosInstance;
  private readonly apiKey: string | undefined;
  private readonly region: string;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('RECALL_AI_API_KEY');
    this.region =
      this.configService.get<string>('RECALL_AI_REGION') || 'us-east-1';
    this.enabled =
      this.configService.get<string>('ENABLE_RECALL_AI_TRANSCRIPTION') ===
      'true';

    if (!this.apiKey && this.enabled) {
      this.logger.warn(
        'Recall.ai API key not configured. Transcription features will be disabled.',
      );
    }

    this.axiosInstance = axios.create({
      baseURL: `https://${this.region}.recall.ai/api/v1`,
      headers: {
        Authorization: `Token ${this.apiKey || ''}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      timeout: 30000, // 30 seconds
    });

    // Add request interceptor for logging
    this.axiosInstance.interceptors.request.use(
      (config) => {
        this.logger.debug(
          `Recall.ai API Request: ${config.method?.toUpperCase()} ${config.url}`,
        );
        return config;
      },
      (error) => {
        this.logger.error('Recall.ai request error:', error);
        return Promise.reject(error);
      },
    );

    // Add response interceptor for logging
    this.axiosInstance.interceptors.response.use(
      (response) => {
        this.logger.debug(
          `Recall.ai API Response: ${response.status} ${response.config.url}`,
        );
        return response;
      },
      (error) => {
        if (error.response) {
          this.logger.error(
            `Recall.ai API Error: ${error.response.status} ${error.response.statusText}`,
            error.response.data,
          );
        } else {
          this.logger.error('Recall.ai network error:', error.message);
        }
        return Promise.reject(error);
      },
    );
  }

  /**
   * Check if Recall.ai integration is enabled
   */
  isEnabled(): boolean {
    return this.enabled && !!this.apiKey;
  }

  /**
   * Create a bot to join a live meeting
   */
  async createBot(request: RecallBotCreateRequest): Promise<RecallBotResponse> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'Recall.ai integration is not enabled',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.log(
        `Creating Recall.ai bot for meeting: ${request.meeting_url}`,
      );

      const response = await this.axiosInstance.post<RecallBotResponse>(
        '/bot/',
        request,
      );

      this.logger.log(`Bot created successfully: ${response.data.id}`);
      return response.data;
    } catch (error) {
      this.logger.error('Failed to create Recall.ai bot:', error);
      throw new HttpException(
        `Failed to create Recall.ai bot: ${error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Get bot details including recording and transcript status
   */
  async getBot(botId: string): Promise<RecallBotResponse> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'Recall.ai integration is not enabled',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.debug(`Fetching bot details: ${botId}`);

      const response = await this.axiosInstance.get<RecallBotResponse>(
        `/bot/${botId}/`,
      );

      return response.data;
    } catch (error) {
      this.logger.error(`Failed to fetch bot ${botId}:`, error);
      throw new HttpException(
        `Failed to fetch bot details: ${error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Download transcript from Recall.ai
   */
  async downloadTranscript(
    downloadUrl: string,
  ): Promise<RecallTranscriptSegment[]> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'Recall.ai integration is not enabled',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.log(`Downloading transcript from: ${downloadUrl}`);

      // Note: download_url is a direct URL, not requiring API authentication
      const response = await axios.get<RecallTranscriptSegment[]>(downloadUrl, {
        timeout: 60000, // 60 seconds for large transcripts
      });

      this.logger.log(
        `Transcript downloaded successfully: ${response.data.length} segments`,
      );
      return response.data;
    } catch (error) {
      this.logger.error('Failed to download transcript:', error);
      throw new HttpException(
        `Failed to download transcript: ${error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Create async transcription job for uploaded recording
   */
  async createAsyncTranscription(
    recordingId: string,
  ): Promise<RecallAsyncTranscriptionResponse> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'Recall.ai integration is not enabled',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.log(
        `Creating async transcription for recording: ${recordingId}`,
      );

      const response =
        await this.axiosInstance.post<RecallAsyncTranscriptionResponse>(
          `/recording/${recordingId}/transcript/`,
          {},
        );

      this.logger.log(`Async transcription created: ${response.data.id}`);
      return response.data;
    } catch (error) {
      this.logger.error('Failed to create async transcription:', error);
      throw new HttpException(
        `Failed to create async transcription: ${error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Get transcript status
   */
  async getTranscriptStatus(
    transcriptId: string,
  ): Promise<RecallAsyncTranscriptionResponse> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'Recall.ai integration is not enabled',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.debug(`Fetching transcript status: ${transcriptId}`);

      const response =
        await this.axiosInstance.get<RecallAsyncTranscriptionResponse>(
          `/transcript/${transcriptId}/`,
        );

      return response.data;
    } catch (error) {
      this.logger.error(`Failed to fetch transcript status:`, error);
      throw new HttpException(
        `Failed to fetch transcript status: ${error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Request recording permission from host (Zoom specific)
   */
  async requestRecordingPermission(botId: string): Promise<void> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'Recall.ai integration is not enabled',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.log(`Requesting recording permission for bot: ${botId}`);

      await this.axiosInstance.post(
        `/bot/${botId}/request_recording_permission/`,
        {},
      );

      this.logger.log(`Recording permission requested successfully`);
    } catch (error) {
      this.logger.error('Failed to request recording permission:', error);
      throw new HttpException(
        `Failed to request recording permission: ${error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Leave meeting (stop bot)
   * Docs: https://docs.recall.ai/reference/bot_leave_call_create
   */
  async leaveMeeting(botId: string): Promise<void> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'Recall.ai integration is not enabled',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.log(`Making bot leave meeting: ${botId}`);

      // According to Recall.ai docs: POST /bot/{id}/leave_call/
      // This removes the bot from the meeting (irreversible action)
      const response = await this.axiosInstance.post(
        `/bot/${botId}/leave_call/`,
        {},
      );

      this.logger.log(`Bot left meeting successfully: ${response.status}`);
    } catch (error) {
      this.logger.error(
        'Failed to make bot leave meeting:',
        error.response?.data || error.message,
      );

      // If bot already left (404) or not in a call, consider it a success
      if (error.response?.status === 404) {
        this.logger.log('Bot not found - may have already left the meeting');
        return;
      }

      // If bot is not in a call (400 with specific error), that's also okay
      if (
        error.response?.status === 400 &&
        error.response?.data?.detail?.toLowerCase().includes('not in a call')
      ) {
        this.logger.log('Bot is not currently in a call');
        return;
      }

      throw new HttpException(
        `Failed to stop bot: ${error.response?.data?.detail || error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
