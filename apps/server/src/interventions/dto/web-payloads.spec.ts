import { ValidationPipe } from '@nestjs/common';
import {
  CreateCustomBulkDto,
  CreatePlannedInterventionDto,
  CreateWebInterventionDto,
  InterventionFieldEditDto,
} from './interventions.dto';
import { EditInterventionDto } from './edit-intervention.dto';

// These routes took `any` until 2026-12. The bodies below are copied from what
// the web app actually builds (new-intervention/utils/payloadBuilder.ts,
// InterventionDetails.tsx, EditInterventionModal.tsx). If one of these starts
// failing, the dashboard's own submit is being refused: fix the DTO, not the
// test.

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const check = (metatype: any, value: unknown) =>
  pipe.transform(value, { type: 'body', metatype, data: '' });

const point = { type: 'Point', coordinates: [11.6, 48.17] };
const polygon = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [[[11.60, 48.17], [11.61, 48.17], [11.61, 48.18], [11.60, 48.17]]],
    },
  }],
};
const now = new Date().toISOString();

describe('web payloads pass the strict DTOs', () => {
  it('single-tree create, as buildApiPayload sends it', async () => {
    await expect(check(CreateWebInterventionDto, {
      type: 'single-tree-registration',
      captureMode: 'off-site',
      geometry: point,
      registrationDate: now,
      metadata: { app: {}, public: {}, private: {} },
      treeCount: 1,
      interventionStartDate: now,
      interventionEndDate: now,
      plantProjectSite: 'site_abc',
      description: 'Planted by the river',
      species: [{
        uid: 'x', scientificSpeciesId: 12, scientificSpeciesUid: 12, speciesName: 'Quercus robur',
        isUnknown: false, speciesCount: 1, otherSpeciesName: null, createdAt: now, updatedAt: now,
      }],
      tag: '',
      height: null,
      width: 1.5,
      image: '1733400000000-ab12cd.jpg',
      idempotencyKey: 'sub_abc-123',
    })).resolves.toBeDefined();
  });

  it('multi-tree create without image or site', async () => {
    await expect(check(CreateWebInterventionDto, {
      type: 'multi-tree-registration',
      captureMode: 'off-site',
      geometry: polygon,
      registrationDate: now,
      metadata: { app: {}, public: {}, private: {} },
      treeCount: 30,
      interventionStartDate: now,
      interventionEndDate: now,
      species: [{ uid: 'a', speciesName: 'Unknown', isUnknown: true, speciesCount: 30 }],
    })).resolves.toBeDefined();
  });

  it('custom bulk upload, with the row id of the page and without one', async () => {
    const item = {
      beneficiary: 'A1', plantDate: '04/03/2024', species: [{ name: 'Oak', count: 10 }], geometry: point,
    };
    await expect(check(CreateCustomBulkDto, {
      interventions: [{ clientId: 'inv_0123456789abcdef01234567', ...item }, item],
    })).resolves.toBeDefined();
    await expect(check(CreateCustomBulkDto, {
      interventions: [{ clientId: 'not an id', ...item }],
    })).rejects.toThrow();
  });

  it('refuses an outside image URL and unknown keys on create', async () => {
    const base = {
      type: 'maintenance', geometry: polygon, interventionStartDate: now, interventionEndDate: now,
    };
    await expect(check(CreateWebInterventionDto, { ...base, image: 'https://evil.example/x.jpg' })).rejects.toBeDefined();
    await expect(check(CreateWebInterventionDto, { ...base, userId: 1 })).rejects.toBeDefined();
  });

  it('planned create, as buildPlanningPayload sends it', async () => {
    await expect(check(CreatePlannedInterventionDto, {
      type: 'single-tree-registration',
      geometry: point,
      metadata: { app: {}, public: {}, private: {} },
      plantProjectSite: 'site_abc',
      tag: 'T-1',
      species: [{ uid: 'x', speciesName: 'Quercus robur', isUnknown: false, speciesCount: 1, createdAt: now }],
    })).resolves.toBeDefined();
  });

  it('single-field edit, as InterventionDetails sends it', async () => {
    await expect(check(InterventionFieldEditDto, {
      interventionUid: 'inv_x', prjid: 'proj_x', field: 'description', value: '',
    })).resolves.toBeDefined();
    await expect(check(InterventionFieldEditDto, {
      interventionUid: 'inv_x', prjid: 'proj_x', field: 'hid', value: 'X',
    })).rejects.toBeDefined();
  });

  it('full edit, as EditInterventionModal sends it', async () => {
    await expect(check(EditInterventionDto, {
      interventionStartDate: '2026-12-05',
      description: 'x',
      siteUid: null,
      geometry: polygon,
      image: '1733400000000-ab12cd.jpg',
    })).resolves.toBeDefined();
  });
});
