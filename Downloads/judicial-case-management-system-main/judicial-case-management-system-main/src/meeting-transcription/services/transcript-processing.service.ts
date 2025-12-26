import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { RecallTranscriptSegment } from './recall-ai.service';

export interface ProcessedTranscript {
  fullTranscript: string;
  formattedTranscript: string;
  vttTranscript: string;
  rawTranscriptJson: RecallTranscriptSegment[];
  participants: Array<{
    id: number;
    name: string;
    isHost: boolean;
    platform: string;
  }>;
  speakerSegments: Array<{
    participantId: number;
    participantName: string;
    text: string;
    startTime: number;
    endTime: number;
    startTimestamp: string;
    endTimestamp: string;
  }>;
  wordCount: number;
  duration: number;
  participantCount: number;
}

export interface TranscriptAnalysis {
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  topics: string[];
  sentiment: string;
}

@Injectable()
export class TranscriptProcessingService {
  private readonly logger = new Logger(TranscriptProcessingService.name);
  private readonly openai: OpenAI;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    this.openai = new OpenAI({ apiKey });
  }

  /**
   * Process raw Recall.ai transcript into multiple formats
   */
  async processTranscript(
    segments: RecallTranscriptSegment[],
  ): Promise<ProcessedTranscript> {
    this.logger.log(`Processing transcript with ${segments.length} segments`);

    // Extract unique participants
    const participantMap = new Map<number, any>();
    segments.forEach((segment) => {
      if (!participantMap.has(segment.participant.id)) {
        participantMap.set(segment.participant.id, {
          id: segment.participant.id,
          name: segment.participant.name,
          isHost: segment.participant.is_host,
          platform: segment.participant.platform,
        });
      }
    });

    const participants = Array.from(participantMap.values());

    // Build speaker segments
    const speakerSegments = segments.flatMap((segment) => {
      return segment.words.map((word) => ({
        participantId: segment.participant.id,
        participantName: segment.participant.name,
        text: word.text,
        startTime: word.start_timestamp.relative,
        endTime: word.end_timestamp.relative,
        startTimestamp: word.start_timestamp.absolute,
        endTimestamp: word.end_timestamp.absolute,
      }));
    });

    // Generate full transcript (plain text)
    const fullTranscript = this.generateFullTranscript(segments);

    // Generate formatted transcript (with timestamps and speaker names)
    const formattedTranscript = this.generateFormattedTranscript(segments);

    // Generate VTT transcript (for video players)
    const vttTranscript = this.generateVttTranscript(segments);

    // Calculate metadata
    const wordCount = this.calculateWordCount(fullTranscript);
    const duration = this.calculateDuration(segments);

    this.logger.log(
      `Transcript processed: ${participants.length} participants, ${wordCount} words, ${duration}s duration`,
    );

    return {
      fullTranscript,
      formattedTranscript,
      vttTranscript,
      rawTranscriptJson: segments,
      participants,
      speakerSegments,
      wordCount,
      duration,
      participantCount: participants.length,
    };
  }

  /**
   * Generate plain text transcript
   */
  private generateFullTranscript(segments: RecallTranscriptSegment[]): string {
    return segments
      .map((segment) => {
        const text = segment.words.map((w) => w.text).join(' ');
        return `${segment.participant.name}: ${text}`;
      })
      .join('\n\n');
  }

  /**
   * Generate formatted transcript with timestamps
   */
  private generateFormattedTranscript(
    segments: RecallTranscriptSegment[],
  ): string {
    return segments
      .map((segment) => {
        const text = segment.words.map((w) => w.text).join(' ');
        const timestamp = segment.words[0]?.start_timestamp.absolute || '';
        const formattedTime = this.formatTimestamp(timestamp);
        return `[${formattedTime}] ${segment.participant.name}: ${text}`;
      })
      .join('\n\n');
  }

  /**
   * Generate WebVTT format transcript for video players
   */
  private generateVttTranscript(segments: RecallTranscriptSegment[]): string {
    let vtt = 'WEBVTT\n\n';
    let cueNumber = 1;

    segments.forEach((segment) => {
      segment.words.forEach((word) => {
        const startTime = this.formatVttTime(word.start_timestamp.relative);
        const endTime = this.formatVttTime(word.end_timestamp.relative);

        vtt += `${cueNumber}\n`;
        vtt += `${startTime} --> ${endTime}\n`;
        vtt += `${segment.participant.name}: ${word.text}\n\n`;

        cueNumber++;
      });
    });

    return vtt;
  }

  /**
   * Format timestamp for display
   */
  private formatTimestamp(isoTimestamp: string): string {
    try {
      const date = new Date(isoTimestamp);
      return date.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch (error) {
      return isoTimestamp;
    }
  }

  /**
   * Format time for VTT (HH:MM:SS.mmm)
   */
  private formatVttTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const milliseconds = Math.floor((seconds % 1) * 1000);

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${milliseconds.toString().padStart(3, '0')}`;
  }

  /**
   * Calculate word count from transcript
   */
  private calculateWordCount(transcript: string): number {
    return transcript.split(/\s+/).filter((word) => word.length > 0).length;
  }

  /**
   * Calculate duration from segments
   */
  private calculateDuration(segments: RecallTranscriptSegment[]): number {
    if (segments.length === 0) return 0;

    const lastSegment = segments[segments.length - 1];
    const lastWord = lastSegment.words[lastSegment.words.length - 1];

    return Math.ceil(lastWord?.end_timestamp.relative || 0);
  }

  /**
   * Analyze transcript using OpenAI to extract insights
   */
  async analyzeTranscript(
    fullTranscript: string,
    caseContext?: string,
  ): Promise<TranscriptAnalysis> {
    this.logger.log('Analyzing transcript with OpenAI');

    try {
      const prompt = this.buildAnalysisPrompt(fullTranscript, caseContext);

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content:
              'You are a legal assistant analyzing court hearing transcripts in Kenya. Provide comprehensive analysis following Kenyan legal procedures and terminology.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' },
      });

      const analysis = JSON.parse(response.choices[0].message.content || '{}');

      this.logger.log('Transcript analysis completed');

      return {
        summary: analysis.summary || '',
        keyPoints: analysis.keyPoints || [],
        actionItems: analysis.actionItems || [],
        topics: analysis.topics || [],
        sentiment: analysis.sentiment || 'neutral',
      };
    } catch (error) {
      this.logger.error('Failed to analyze transcript:', error);
      // Return empty analysis on error
      return {
        summary: '',
        keyPoints: [],
        actionItems: [],
        topics: [],
        sentiment: 'neutral',
      };
    }
  }

  /**
   * Build analysis prompt
   */
  private buildAnalysisPrompt(
    transcript: string,
    caseContext?: string,
  ): string {
    let prompt = `Analyze the following court hearing transcript and provide a detailed analysis in JSON format with these fields:

1. summary: A comprehensive summary (2-3 paragraphs) of the hearing proceedings
2. keyPoints: Array of key legal points discussed or arguments presented
3. actionItems: Array of action items, deadlines, or orders given during the hearing
4. topics: Array of main topics or legal issues discussed
5. sentiment: Overall tone of the hearing (e.g., "contentious", "cooperative", "formal", "neutral")

`;

    if (caseContext) {
      prompt += `Case Context:\n${caseContext}\n\n`;
    }

    prompt += `Transcript:\n${transcript.substring(0, 15000)}\n\n`; // Limit to ~15k chars to stay within token limits

    prompt += `Provide your analysis in valid JSON format with the exact structure specified above.`;

    return prompt;
  }

  /**
   * Generate a concise summary for quick review
   */
  generateQuickSummary(processed: ProcessedTranscript): string {
    const { participantCount, wordCount, duration } = processed;
    const durationMinutes = Math.ceil(duration / 60);

    return `Hearing transcript with ${participantCount} participants. Duration: ${durationMinutes} minutes. Word count: ${wordCount}.`;
  }

  /**
   * Extract speaker statistics
   */
  extractSpeakerStatistics(processed: ProcessedTranscript): Record<
    string,
    {
      name: string;
      wordCount: number;
      segmentCount: number;
      totalDuration: number;
    }
  > {
    const stats: Record<string, any> = {};

    processed.participants.forEach((participant) => {
      stats[participant.id] = {
        name: participant.name,
        wordCount: 0,
        segmentCount: 0,
        totalDuration: 0,
      };
    });

    processed.speakerSegments.forEach((segment) => {
      const stat = stats[segment.participantId];
      if (stat) {
        stat.wordCount += segment.text.split(/\s+/).length;
        stat.segmentCount += 1;
        stat.totalDuration += segment.endTime - segment.startTime;
      }
    });

    return stats;
  }
}
