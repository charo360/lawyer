import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ElevenLabsClient } from 'elevenlabs';
import { Readable } from 'stream';

export interface ElevenLabsTranscriptionResult {
  language_code: string;
  text: string;
  words: Array<{
    text: string;
    start: number;
    end: number;
    speaker_id?: string;
    confidence?: number;
  }>;
  audio_events?: Array<{
    type: string;
    start: number;
    end: number;
  }>;
}

@Injectable()
export class ElevenLabsService {
  private readonly logger = new Logger(ElevenLabsService.name);
  private readonly client: ElevenLabsClient;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('ELEVENLABS_API_KEY');
    this.enabled = !!apiKey;

    if (!apiKey) {
      this.logger.warn(
        'ElevenLabs API key not configured. Audio transcription features will be disabled.',
      );
    }

    this.client = new ElevenLabsClient({
      apiKey: apiKey || '',
    });
  }

  /**
   * Check if ElevenLabs integration is enabled
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Transcribe audio file buffer
   */
  async transcribeAudio(
    audioBuffer: Buffer,
    options: {
      language?: string;
      diarize?: boolean;
      numSpeakers?: number;
    } = {},
  ): Promise<ElevenLabsTranscriptionResult> {
    if (!this.isEnabled()) {
      throw new HttpException(
        'ElevenLabs integration is not enabled. Please configure ELEVENLABS_API_KEY.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      this.logger.log('Starting ElevenLabs audio transcription');

      // Convert Buffer to ReadStream for the ElevenLabs SDK
      const audioStream = Readable.from(audioBuffer);

      const transcription = await this.client.speechToText.convert({
        file: audioStream as any,
        model_id: 'scribe_v1',
        language_code: options.language || undefined,
        diarize: options.diarize ?? true,
        num_speakers: options.numSpeakers,
        timestamps_granularity: 'word',
      });

      this.logger.log(
        `ElevenLabs transcription completed: ${transcription.text.length} characters`,
      );

      return transcription as ElevenLabsTranscriptionResult;
    } catch (error) {
      this.logger.error('ElevenLabs transcription failed:', error.message);

      if (error.response?.status === 429) {
        throw new HttpException(
          'ElevenLabs rate limit exceeded. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      } else if (error.response?.status === 422) {
        throw new HttpException(
          'Invalid audio file format or parameters.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      throw new HttpException(
        `Failed to transcribe audio: ${error.message}`,
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
