import { QueueController } from 'src/controllers/queue.controller';
import { QueueActivityService } from 'src/services/queue-activity.service';
import { QueueService } from 'src/services/queue.service';
import request from 'supertest';
import { ControllerContext, controllerSetup, mockBaseService } from 'test/utils';

describe(QueueController.name, () => {
  let ctx: ControllerContext;
  const service = mockBaseService(QueueService);
  const activityService = mockBaseService(QueueActivityService);

  beforeAll(async () => {
    ctx = await controllerSetup(QueueController, [
      { provide: QueueService, useValue: service },
      { provide: QueueActivityService, useValue: activityService },
    ]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    activityService.resetAllMocks();
    ctx.reset();
  });

  describe('GET /queues/:name/activity', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).get('/queues/thumbnailGeneration/activity');
      expect(ctx.authenticate).toHaveBeenCalled();
    });

    it('should reject an unknown queue', async () => {
      const { status } = await request(ctx.getHttpServer()).get('/queues/not-a-queue/activity');
      expect(status).toBe(400);
      expect(activityService.getActivity).not.toHaveBeenCalled();
    });

    it('should return the queue activity', async () => {
      activityService.getActivity.mockResolvedValue({ items: [], totals: { total: 0, since: null, last3Days: 0 } });

      const { status, body } = await request(ctx.getHttpServer()).get('/queues/thumbnailGeneration/activity');

      expect(status).toBe(200);
      expect(body).toEqual({ items: [], totals: { total: 0, since: null, last3Days: 0 } });
      expect(activityService.getActivity).toHaveBeenCalledWith(undefined, 'thumbnailGeneration');
    });
  });
});
