import { TaskRepository, ProjectRepository, PlanRepository, getClient } from '@ender/db';
import { Agent } from '@ender/core';
import { globalEventEmitter, type EventEmitter } from '@ender/events';
import type { Task } from '@ender/types';

interface TaskExecutorConfig {
  apiKey: string;
  maxConcurrentTasks: number;
  pollInterval: number;
}

const DEFAULT_CONFIG: TaskExecutorConfig = {
  apiKey: '',
  maxConcurrentTasks: 3,
  pollInterval: 5000,
};

/**
 * Background service that executes queued tasks
 */
export class TaskExecutorService {
  private config: TaskExecutorConfig;
  private agent: Agent;
  private running: boolean = false;
  private activeTasks: Set<string> = new Set();
  private pollTimer?: NodeJS.Timeout;

  constructor(config: Partial<TaskExecutorConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.agent = new Agent({ apiKey: this.config.apiKey });
  }

  /**
   * Start the executor service
   */
  start() {
    if (this.running) return;
    this.running = true;
    this.poll();
    console.log('Task executor service started');
  }

  /**
   * Stop the executor service
   */
  stop() {
    this.running = false;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
    }
    console.log('Task executor service stopped');
  }

  private async poll() {
    if (!this.running) return;

    try {
      await this.processQueuedTasks();
    } catch (error) {
      console.error('Error processing tasks:', error);
    }

    this.pollTimer = setTimeout(() => this.poll(), this.config.pollInterval);
  }

  private async processQueuedTasks() {
    // Check how many slots available
    const availableSlots = this.config.maxConcurrentTasks - this.activeTasks.size;
    if (availableSlots <= 0) return;

    // Get all projects with approved auto-execute settings
    // For now, get tasks from all projects
    const tasks = await this.getExecutableTasks(availableSlots);

    for (const task of tasks) {
      if (this.activeTasks.has(task.id)) continue;
      
      this.activeTasks.add(task.id);
      this.executeTask(task).catch(error => {
        console.error(`Task ${task.id} execution error:`, error);
      }).finally(() => {
        this.activeTasks.delete(task.id);
      });
    }
  }

  private async getExecutableTasks(limit: number): Promise<Task[]> {
    const taskRepo = new TaskRepository(getClient());

    // Get queued tasks ready for execution
    const queuedTasks = await taskRepo.getMany({
      status: 'queued',
      limit,
    });

    // TODO: Also filter based on project settings for auto-approve
    return queuedTasks;
  }

  private async executeTask(task: Task) {
    const taskRepo = new TaskRepository(getClient());
    const projectRepo = new ProjectRepository(getClient());

    const project = await projectRepo.getById(task.projectId);
    if (!project) {
      console.error(`Project not found for task ${task.id}`);
      return;
    }

    // Update status
    await taskRepo.updateStatus(task.id, 'running');

    await globalEventEmitter.emit('task.started', {
      userId: task.userId,
      projectId: task.projectId,
      payload: { taskId: task.id },
    });

    try {
      // Execute the task
      const response = await this.agent.process({
        project,
        taskType: task.type,
        prompt: task.description || task.title,
        fileContext: task.filesAffected?.map(f => ({ path: f, content: '' })),
      });

      // Save results
      await taskRepo.setOutput(
        task.id,
        { response: response.content, files: response.files },
        response.reviewResult,
        response.model,
        response.tokensInput,
        response.tokensOutput,
        response.costUsd
      );

      // Determine status based on review
      const status = response.reviewResult?.passed ? 'completed' : 'reviewing';
      await taskRepo.updateStatus(task.id, status);

      await globalEventEmitter.emit('task.completed', {
        userId: task.userId,
        projectId: task.projectId,
        payload: {
          task: { ...task, status: status as any },
          output: { response: response.content, files: response.files },
          reviewResult: response.reviewResult,
        },
      });

      // If this was a phase task and completed, check for next phase
      if (task.planId && task.phaseNumber && status === 'completed') {
        await this.checkNextPhase(task);
      }

    } catch (error) {
      await taskRepo.updateStatus(task.id, 'failed');

      await globalEventEmitter.emit('task.failed', {
        userId: task.userId,
        projectId: task.projectId,
        payload: {
          taskId: task.id,
          error: error instanceof Error ? error.message : 'Unknown error',
          canRetry: true,
        },
      });
    }
  }

  private async checkNextPhase(completedTask: Task) {
    const planRepo = new PlanRepository(getClient());
    const taskRepo = new TaskRepository(getClient());

    const plan = await planRepo.getById(completedTask.planId!);
    if (!plan) return;

    const currentPhase = completedTask.phaseNumber!;
    const nextPhaseNumber = currentPhase + 1;

    // Check if there's a next phase
    const nextPhase = plan.phases.find(p => p.number === nextPhaseNumber);
    if (!nextPhase) {
      // Plan completed
      await planRepo.updateStatus(plan.id, 'completed');
      return;
    }

    // Create task for next phase
    const task = await taskRepo.create({
      projectId: plan.projectId,
      userId: completedTask.userId,
      type: 'phase',
      title: `Phase ${nextPhaseNumber}: ${nextPhase.title}`,
      description: nextPhase.description,
      priority: 2,
      planId: plan.id,
      phaseNumber: nextPhaseNumber,
      filesAffected: nextPhase.filesAffected
    });

    await planRepo.updateCurrentPhase(plan.id, nextPhaseNumber);

    await globalEventEmitter.emit('phase.started', {
      userId: completedTask.userId,
      projectId: plan.projectId,
      payload: {
        planId: plan.id,
        phaseNumber: nextPhaseNumber,
        taskId: task.id,
      },
    });
  }
}
