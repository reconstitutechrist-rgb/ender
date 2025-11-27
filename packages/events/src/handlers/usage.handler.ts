import type { EventHandler, EnderEvent, ModelType } from '@ender/types';
import type { EventEmitter } from '../emitter';

interface UsageService {
  recordUsage(data: {
    userId: string;
    projectId: string;
    taskId?: string;
    model: ModelType;
    tokensInput: number;
    tokensOutput: number;
    costUsd: number;
  }): Promise<void>;

  getCurrentMonthUsage(userId: string): Promise<number>;

  getBudgetSettings(userId: string): Promise<{
    monthlyLimitUsd?: number;
    warningThresholdPercent: number;
    hardLimit: boolean;
  } | null>;
}

/**
 * Handler that tracks usage and checks budgets
 */
export class UsageHandler {
  constructor(
    private usageService: UsageService,
    private eventEmitter: EventEmitter
  ) {}

  getHandler(): EventHandler {
    return async (event: EnderEvent) => {
      if (event.type === 'task.completed') {
        const { task } = event.payload;
        
        if (task.tokensInput > 0 || task.tokensOutput > 0) {
          await this.usageService.recordUsage({
            userId: task.userId,
            projectId: task.projectId,
            taskId: task.id,
            model: task.modelUsed!,
            tokensInput: task.tokensInput,
            tokensOutput: task.tokensOutput,
            costUsd: task.costUsd,
          });

          // Check budget
          await this.checkBudget(task.userId, task.projectId);
        }
      }
    };
  }

  private async checkBudget(userId: string, projectId: string): Promise<void> {
    const settings = await this.usageService.getBudgetSettings(userId);
    if (!settings?.monthlyLimitUsd) return;

    const currentUsage = await this.usageService.getCurrentMonthUsage(userId);
    const percentUsed = (currentUsage / settings.monthlyLimitUsd) * 100;

    if (percentUsed >= 100) {
      await this.eventEmitter.emit('budget.exceeded', {
        userId,
        projectId,
        payload: {
          currentUsage,
          limit: settings.monthlyLimitUsd,
          hardLimit: settings.hardLimit,
        },
      });
    } else if (percentUsed >= settings.warningThresholdPercent) {
      await this.eventEmitter.emit('budget.warning', {
        userId,
        projectId,
        payload: {
          currentUsage,
          limit: settings.monthlyLimitUsd,
          percentUsed,
        },
      });
    }
  }
}
