import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import OpenAI from 'openai';

export interface ExecutiveSummaryOptions {
  tone?: 'neutral' | 'formal' | 'concise';
  maxTokens?: number;
}

export interface ExecutiveSummaryResult {
  summary: string;
  sections?: Record<string, string>;
  keyPoints?: string[];
}

export interface QaResultSource {
  index: number;
  score: number;
  excerpt: string;
}

export interface QaResult {
  answer: string;
  sources: QaResultSource[];
}

@Injectable()
export class TranscriptAnalysisService {
  private readonly logger = new Logger(TranscriptAnalysisService.name);
  private readonly client: OpenAI;

  constructor() {
    this.client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }

  async generateExecutiveSummary(
    transcriptText: string,
    options?: ExecutiveSummaryOptions,
  ): Promise<ExecutiveSummaryResult> {
    try {
      const tone = options?.tone ?? 'neutral';
      const maxTokens = options?.maxTokens ?? 800;

      // If transcript is very long, first produce chunk summaries and then a meta-summary
      const chunks = this.splitIntoChunks(transcriptText, 8000);
      const sectionedSummaries: string[] = [];

      for (const chunk of chunks) {
        const res = await this.client.chat.completions.create({
          model: 'gpt-4o-mini',
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'You are a legal analyst assisting a judge. Summarize transcripts with precise, factual language suitable for an executive summary. Use Kenyan legal context as applicable.',
            },
            {
              role: 'user',
              content: `Provide an executive summary in the tone=${tone}. Include: Background, Key Testimonies, Issues for Determination, Submissions (if any), Rulings/Orders, Action Items/Next Steps. Keep each section concise.\n\nTRANSCRIPT CHUNK:\n${chunk}`,
            },
          ],
          max_tokens: Math.min(maxTokens, 900),
        });
        const text = res.choices?.[0]?.message?.content?.trim() || '';
        sectionedSummaries.push(text);
      }

      // Combine if multiple chunks
      const combinedText = sectionedSummaries.join('\n\n');
      const finalText =
        chunks.length === 1
          ? combinedText
          : (
              await this.client.chat.completions.create({
                model: 'gpt-4o-mini',
                temperature: 0.2,
                messages: [
                  {
                    role: 'system',
                    content:
                      'You are a senior judicial clerk. Combine multiple partial summaries into a single coherent executive summary with the sections requested. Avoid repetition.',
                  },
                  {
                    role: 'user',
                    content: `Combine the following partial summaries into one concise executive summary with sections: Background, Key Testimonies, Issues for Determination, Submissions, Rulings/Orders, Action Items/Next Steps.\n\n${combinedText}`,
                  },
                ],
                max_tokens: Math.min(maxTokens, 1000),
              })
            ).choices?.[0]?.message?.content?.trim() || '';

      // Attempt to structure sections minimally
      const structured = await this.client.chat.completions.create({
        model: 'gpt-4o-mini',
        temperature: 0,
        messages: [
          {
            role: 'system',
            content:
              'Return a compact JSON with keys: background, keyTestimonies, issues, submissions, rulings, nextSteps, keyPoints (array). Do not include any prose outside JSON.',
          },
          { role: 'user', content: finalText },
        ],
        max_tokens: 700,
      });
      let sections: Record<string, string> | undefined;
      let keyPoints: string[] | undefined;
      try {
        const json = JSON.parse(
          structured.choices?.[0]?.message?.content?.trim() || '{}',
        );
        sections = {
          Background: json.background ?? '',
          'Key Testimonies': json.keyTestimonies ?? '',
          'Issues for Determination': json.issues ?? '',
          Submissions: json.submissions ?? '',
          'Rulings/Orders': json.rulings ?? '',
          'Action Items/Next Steps': json.nextSteps ?? '',
        };
        keyPoints = Array.isArray(json.keyPoints) ? json.keyPoints : undefined;
      } catch (e) {
        // Fallback: no structured sections
      }

      return { summary: finalText, sections, keyPoints };
    } catch (error: any) {
      this.logger.error('Executive summary failed', {
        error: error?.message,
      } as any);
      throw new InternalServerErrorException('Failed to summarize transcript');
    }
  }

  async answerQuestion(
    transcriptText: string,
    question: string,
    topK: number = 5,
  ): Promise<QaResult> {
    try {
      // Split into moderate chunks
      const chunks = this.splitIntoChunks(transcriptText, 1800);

      // Use embeddings for semantic retrieval in a single batch call
      const [docEmbeddings, queryEmbedding] = await Promise.all([
        this.client.embeddings.create({
          model: 'text-embedding-3-small',
          input: chunks,
        }),
        this.client.embeddings.create({
          model: 'text-embedding-3-small',
          input: question,
        }),
      ]);

      const q = queryEmbedding.data[0].embedding;
      const scored = docEmbeddings.data.map((e, idx) => ({
        index: idx,
        score: this.cosineSimilarity(q, e.embedding),
        excerpt: chunks[idx].slice(0, 600),
      }));

      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, Math.min(topK, scored.length));
      const context = top
        .map(
          (s, i) =>
            `# Chunk ${i + 1} (score=${s.score.toFixed(3)}):\n${chunks[s.index]}`,
        )
        .join('\n\n');

      const res = await this.client.chat.completions.create({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You answer questions strictly from the provided transcript context. If the answer is not in the context, say you do not have enough information. Be concise and cite brief quotes when helpful.',
          },
          {
            role: 'user',
            content: `QUESTION:\n${question}\n\nCONTEXT:\n${context}`,
          },
        ],
        max_tokens: 700,
      });

      const answer = res.choices?.[0]?.message?.content?.trim() || '';
      return { answer, sources: top };
    } catch (error: any) {
      this.logger.error('Transcript Q&A failed', {
        error: error?.message,
      } as any);
      throw new InternalServerErrorException('Failed to answer question');
    }
  }

  private splitIntoChunks(text: string, chunkSize: number): string[] {
    if (!text) return [''];
    const paragraphs = text.split(/\n{2,}/g);
    const chunks: string[] = [];
    let current = '';
    for (const p of paragraphs) {
      if ((current + '\n\n' + p).length > chunkSize && current) {
        chunks.push(current.trim());
        current = p;
      } else {
        current = current ? current + '\n\n' + p : p;
      }
    }
    if (current) chunks.push(current.trim());
    return chunks.length ? chunks : [text.slice(0, chunkSize)];
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i += 1) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-8);
  }
}
