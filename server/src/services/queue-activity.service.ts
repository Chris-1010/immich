import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { OnEvent } from 'src/decorators';
import { AuthDto } from 'src/dtos/auth.dto';
import { mapQueueActivityItem, QueueActivityResponseDto } from 'src/dtos/queue.dto';
import { BootstrapEventPriority, ImmichWorker, JobStatus, QueueActivityStatus, QueueName } from 'src/enum';
import { ArgOf, ArgsOf } from 'src/repositories/event.repository';
import { BaseService } from 'src/services/base.service';
import { JobItem } from 'src/types';

/** The entity a job acts on: its `data.id`, when that is a uuid. */
const getEntityId = (job: JobItem): string | undefined => {
  const id = (job.data as { id?: unknown } | undefined)?.id;
  return typeof id === 'string' && isUUID(id) ? id : undefined;
};

/**
 * Records every job that runs on this worker, so the admin queue page can show recent activity and
 * how many jobs each queue has finished. Recording is best effort: a failed write is logged and the
 * job carries on regardless.
 */
@Injectable()
export class QueueActivityService extends BaseService {
  /** Rows of the jobs running now. The same `JobItem` object flows from start to finish. */
  private running = new Map<JobItem, { id: string; queueName: QueueName }>();
  /** Jobs already recorded as finished, so a `JobError` raised after `JobSuccess` changes nothing. */
  private finished = new WeakSet<JobItem>();

  async getActivity(_auth: AuthDto, name: QueueName): Promise<QueueActivityResponseDto> {
    const [items, totals] = await Promise.all([
      this.queueActivityRepository.getItems(name),
      this.queueActivityRepository.getTotals(name),
    ]);
    return { items: items.map((item) => mapQueueActivityItem(item)), totals };
  }

  @OnEvent({
    name: 'AppBootstrap',
    priority: BootstrapEventPriority.QueueActivityService,
    workers: [ImmichWorker.Microservices],
  })
  async onBootstrap() {
    try {
      await this.queueActivityRepository.failInProgress();
    } catch (error) {
      this.logger.warn(`Unable to clean up queue activity left by a previous worker: ${error}`);
    }
  }

  @OnEvent({ name: 'JobStart', workers: [ImmichWorker.Microservices] })
  async onJobStart(...[queueName, job]: ArgsOf<'JobStart'>) {
    const entityId = getEntityId(job);
    if (!entityId) {
      return;
    }

    try {
      const id = await this.queueActivityRepository.start(queueName, job.name, entityId);
      this.running.set(job, { id, queueName });
      await this.queueActivityRepository.prune(queueName);
    } catch (error) {
      this.logger.warn(`Unable to record the start of ${job.name} for ${entityId}: ${error}`);
    }
  }

  @OnEvent({ name: 'JobSuccess', workers: [ImmichWorker.Microservices] })
  async onJobSuccess({ job, response }: ArgOf<'JobSuccess'>) {
    const status = response === JobStatus.Failed ? QueueActivityStatus.Failed : QueueActivityStatus.Done;
    await this.finish(job, status);
  }

  @OnEvent({ name: 'JobError', workers: [ImmichWorker.Microservices] })
  async onJobError({ job }: ArgOf<'JobError'>) {
    await this.finish(job, QueueActivityStatus.Failed);
  }

  private async finish(job: JobItem, status: QueueActivityStatus) {
    if (this.finished.has(job)) {
      return;
    }
    this.finished.add(job);

    const row = this.running.get(job);
    this.running.delete(job);

    const entityId = getEntityId(job);
    if (!entityId) {
      return;
    }

    try {
      let queueName = row?.queueName;
      if (row) {
        await this.queueActivityRepository.finish(row.id, status);
      } else {
        queueName = await this.queueActivityRepository.finishLatest(job.name, entityId, status);
      }

      if (queueName && status === QueueActivityStatus.Done) {
        await this.queueActivityRepository.incrementHourly(queueName);
      }
    } catch (error) {
      this.logger.warn(`Unable to record the end of ${job.name} for ${entityId}: ${error}`);
    }
  }
}
