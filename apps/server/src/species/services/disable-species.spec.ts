import { NotFoundException } from '@nestjs/common';
import { ProjectSpeciesService } from './project-species.service';

// Turning a species on or off used to answer with success when it had failed,
// because the error was caught and only logged.

const membership = { projectId: 1, userId: 2 } as any;

function setup(found: any, update: () => Promise<any[]>) {
  const audit = { log: jest.fn() };
  const db = { update: () => ({ set: () => ({ where: () => ({ returning: update }) }) }) };
  const service: any = Object.create(ProjectSpeciesService.prototype);
  Object.assign(service, { drizzle: { db }, auditService: audit, getByUid: jest.fn().mockResolvedValue(found) });
  return { audit, disable: () => service.updateDisbale('projspc_a', membership, { disable: true }) };
}

describe('turning a species off', () => {
  it('saves it and writes the audit log', async () => {
    const { audit, disable } = setup({ id: 5 }, async () => [{ id: 5 }]);
    await expect(disable()).resolves.toBe(false);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  it('answers not found for a species that is not in the project', async () => {
    const { audit, disable } = setup(null, async () => []);
    await expect(disable()).rejects.toBeInstanceOf(NotFoundException);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('passes a database error on', async () => {
    const { audit, disable } = setup({ id: 5 }, async () => { throw new Error('connection lost'); });
    await expect(disable()).rejects.toThrow('connection lost');
    expect(audit.log).not.toHaveBeenCalled();
  });
});
