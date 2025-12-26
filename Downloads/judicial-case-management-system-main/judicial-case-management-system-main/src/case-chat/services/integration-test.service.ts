import { Injectable, Logger } from '@nestjs/common';
import { AssistantService } from './assistant.service';
import { VectorStoreService } from './vector-store.service';
import { ThreadService } from './thread.service';

/**
 * Integration test service for Phase 2 components
 * This service demonstrates the complete workflow of the new OpenAI Assistant architecture
 */
@Injectable()
export class IntegrationTestService {
  private readonly logger = new Logger(IntegrationTestService.name);

  constructor(
    private readonly assistantService: AssistantService,
    private readonly vectorStoreService: VectorStoreService,
    private readonly threadService: ThreadService,
  ) {}

  /**
   * Complete end-to-end test of the assistant workflow
   */
  async testCompleteWorkflow(testCaseData: {
    caseId: string;
    caseTitle: string;
    caseType: string;
    caseDescription: string;
    userId: string;
    testMessage: string;
  }): Promise<{
    success: boolean;
    results: {
      assistant: any;
      vectorStore: any;
      thread: any;
      run: any;
      messages: any;
    };
    errors: string[];
  }> {
    const {
      caseId,
      caseTitle,
      caseType,
      caseDescription,
      userId,
      testMessage,
    } = testCaseData;
    const errors: string[] = [];
    const results: any = {};

    try {
      this.logger.log('🚀 Starting OpenAI Assistants integration test');

      // Step 1: Create Vector Store for case documents
      this.logger.log('📁 Step 1: Creating vector store...');
      try {
        const vectorStore = await this.vectorStoreService.createVectorStore({
          caseId,
          name: `Case Documents - ${caseTitle}`,
          expiresAfter: {
            anchor: 'last_active_at',
            days: 30, // Expire after 30 days of inactivity
          },
        });
        results.vectorStore = vectorStore;
        this.logger.log(`✅ Vector store created: ${vectorStore.id}`);
      } catch (error) {
        const errorMsg = `Vector store creation failed: ${error.message}`;
        errors.push(errorMsg);
        this.logger.error(errorMsg);
      }

      // Step 2: Create Assistant for the case
      this.logger.log('🤖 Step 2: Creating legal assistant...');
      try {
        const assistant = await this.assistantService.createAssistant({
          caseId,
          caseTitle,
          caseType,
          caseDescription,
          vectorStoreId: results.vectorStore?.id,
          customInstructions:
            'This is a test assistant for integration validation.',
        });
        results.assistant = assistant;
        this.logger.log(`✅ Assistant created: ${assistant.id}`);
      } catch (error) {
        const errorMsg = `Assistant creation failed: ${error.message}`;
        errors.push(errorMsg);
        this.logger.error(errorMsg);
      }

      // Step 3: Create Thread for conversation
      this.logger.log('💬 Step 3: Creating conversation thread...');
      try {
        const thread = await this.threadService.createThread({
          caseId,
          userId,
          initialMessage: {
            role: 'user',
            content: testMessage,
          },
          metadata: {
            testRun: 'true',
            createdAt: new Date().toISOString(),
          },
        });
        results.thread = thread;
        this.logger.log(`✅ Thread created: ${thread.id}`);
      } catch (error) {
        const errorMsg = `Thread creation failed: ${error.message}`;
        errors.push(errorMsg);
        this.logger.error(errorMsg);
      }

      // Step 4: Run Assistant on Thread
      if (results.assistant && results.thread) {
        this.logger.log('⚡ Step 4: Running assistant on thread...');
        try {
          const run = await this.threadService.runAssistant(
            results.thread.id,
            results.assistant.id,
            {
              additional_instructions:
                'Please provide a concise response for this integration test.',
              metadata: {
                testRun: 'true',
                integrationTest: 'phase2',
              },
            },
          );
          results.run = run;
          this.logger.log(`✅ Assistant run initiated: ${run.id}`);

          // Step 5: Wait for completion and get messages
          this.logger.log('⏳ Step 5: Waiting for completion...');
          try {
            const completedRun = await this.threadService.waitForRunCompletion(
              results.thread.id,
              run.id,
              { timeout: 60000, pollInterval: 2000 },
            );

            this.logger.log(
              `✅ Run completed with status: ${completedRun.status}`,
            );

            // Get final messages
            const messagesResponse = await this.threadService.getMessages(
              results.thread.id,
              {
                limit: 10,
                order: 'asc',
              },
            );
            results.messages = messagesResponse;
            this.logger.log(
              `✅ Retrieved ${messagesResponse.messages.length} messages`,
            );
          } catch (error) {
            const errorMsg = `Run completion failed: ${error.message}`;
            errors.push(errorMsg);
            this.logger.error(errorMsg);
          }
        } catch (error) {
          const errorMsg = `Assistant run failed: ${error.message}`;
          errors.push(errorMsg);
          this.logger.error(errorMsg);
        }
      }

      // Step 6: Test additional functionality
      if (results.assistant && results.vectorStore) {
        this.logger.log('🔧 Step 6: Testing additional functionality...');

        try {
          // Test assistant retrieval
          await this.assistantService.getAssistant(results.assistant.id);
          this.logger.log(`✅ Assistant retrieval test passed`);

          // Test vector store stats
          const vectorStats = await this.vectorStoreService.getVectorStoreStats(
            results.vectorStore.id,
          );
          this.logger.log(
            `✅ Vector store stats: ${vectorStats.totalFiles} files`,
          );
        } catch (error) {
          const errorMsg = `Additional functionality test failed: ${error.message}`;
          errors.push(errorMsg);
          this.logger.error(errorMsg);
        }
      }

      const success = errors.length === 0;

      if (success) {
        this.logger.log('🎉 Integration test completed successfully!');
      } else {
        this.logger.error(
          `❌ Integration test completed with ${errors.length} errors`,
        );
      }

      return {
        success,
        results,
        errors,
      };
    } catch (error) {
      const errorMsg = `Integration test failed: ${error.message}`;
      errors.push(errorMsg);
      this.logger.error(errorMsg);

      return {
        success: false,
        results,
        errors,
      };
    }
  }

  /**
   * Cleanup test resources
   */
  async cleanupTestResources(testResults: any): Promise<void> {
    this.logger.log('🧹 Cleaning up test resources...');

    const cleanupErrors: string[] = [];

    // Cleanup thread
    if (testResults.thread?.id) {
      try {
        await this.threadService.deleteThread(testResults.thread.id);
        this.logger.log('✅ Thread cleaned up');
      } catch (error) {
        cleanupErrors.push(`Thread cleanup failed: ${error.message}`);
      }
    }

    // Cleanup assistant
    if (testResults.assistant?.id) {
      try {
        await this.assistantService.deleteAssistant(testResults.assistant.id);
        this.logger.log('✅ Assistant cleaned up');
      } catch (error) {
        cleanupErrors.push(`Assistant cleanup failed: ${error.message}`);
      }
    }

    // Cleanup vector store
    if (testResults.vectorStore?.id) {
      try {
        await this.vectorStoreService.deleteVectorStore(
          testResults.vectorStore.id,
        );
        this.logger.log('✅ Vector store cleaned up');
      } catch (error) {
        cleanupErrors.push(`Vector store cleanup failed: ${error.message}`);
      }
    }

    if (cleanupErrors.length > 0) {
      this.logger.warn(
        `Cleanup completed with warnings: ${cleanupErrors.join(', ')}`,
      );
    } else {
      this.logger.log('✅ All test resources cleaned up successfully');
    }
  }

  /**
   * Simple connectivity test for all services
   */
  async testConnectivity(): Promise<{
    openaiConnected: boolean;
    servicesReady: boolean;
    errors: string[];
  }> {
    const errors: string[] = [];
    let openaiConnected = false;
    let servicesReady = false;

    try {
      this.logger.log('🔍 Testing OpenAI API connectivity...');

      // Test with a minimal assistant creation and immediate deletion
      const testAssistant = await this.assistantService.createAssistant({
        caseId: 'test-connectivity',
        caseTitle: 'Connectivity Test',
        caseType: 'CIVIL',
        caseDescription: 'Test case for connectivity validation',
      });

      if (testAssistant.id) {
        openaiConnected = true;
        this.logger.log('✅ OpenAI API connectivity confirmed');

        // Clean up test assistant immediately
        await this.assistantService.deleteAssistant(testAssistant.id);
        this.logger.log('✅ Test assistant cleaned up');
      }

      servicesReady = true;
      this.logger.log('✅ All services are ready');
    } catch (error) {
      const errorMsg = `Connectivity test failed: ${error.message}`;
      errors.push(errorMsg);
      this.logger.error(errorMsg);
    }

    return {
      openaiConnected,
      servicesReady,
      errors,
    };
  }
}
