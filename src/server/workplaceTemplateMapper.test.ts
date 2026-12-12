// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  fromStoredIndustryTemplate,
  fromStoredJobTemplate,
  parseNewIndustryTemplate,
  parseNewJobTemplate,
  toStoredIndustryTemplate,
  toStoredJobTemplate,
} from './workplaceTemplateMapper';

const job = {
  title: 'Lagermedarbeider natt',
  industry: 'Logistikk',
  sector: 'privat' as const,
  description: 'Plukk og pakking om natten.',
  tasks: ['Plukking', 'Truck'],
  jobDescription: 'Jobber på et stort lager om natten.',
};

describe('parseNewJobTemplate', () => {
  it('keeps the fields, trimmed, and nothing else', () => {
    expect(
      parseNewJobTemplate({
        ...job,
        title: '  Lagermedarbeider natt ',
        tasks: [' Plukking', '', 'Truck'],
        owner: 'x',
      }),
    ).toEqual(job);
  });

  it('accepts a stillingsmal without typical tasks', () => {
    expect(parseNewJobTemplate({ ...job, tasks: [] })).toEqual({ ...job, tasks: [] });
  });

  it('is null when a required field is missing, empty or too long', () => {
    expect(parseNewJobTemplate({ ...job, title: ' ' })).toBeNull();
    expect(parseNewJobTemplate({ ...job, industry: undefined })).toBeNull();
    expect(parseNewJobTemplate({ ...job, sector: 'ikke-oppgitt' })).toBeNull();
    expect(parseNewJobTemplate({ ...job, jobDescription: 'x'.repeat(2001) })).toBeNull();
    expect(parseNewJobTemplate({ ...job, tasks: 'Plukking' })).toBeNull();
    expect(parseNewJobTemplate({ ...job, tasks: Array(9).fill('Plukking') })).toBeNull();
    expect(parseNewJobTemplate(null)).toBeNull();
  });
});

describe('stillingsmaler in RAGdoll', () => {
  it('reads back what it stores', () => {
    const stored = { id: 'job-1', ...toStoredJobTemplate(job) };
    expect(stored.type).toBe('job-template');
    expect(fromStoredJobTemplate(stored)).toEqual({ id: 'job-1', ...job });
  });

  it('is null for another type, or content of the wrong shape', () => {
    const stored = { id: 'job-1', ...toStoredJobTemplate(job) };
    expect(fromStoredJobTemplate({ ...stored, type: 'interviewer' })).toBeNull();
    expect(
      fromStoredJobTemplate({ ...stored, content: { ...stored.content, sector: 'x' } }),
    ).toBeNull();
    expect(
      fromStoredJobTemplate({ ...stored, content: { ...stored.content, tasks: [1] } }),
    ).toBeNull();
  });
});

describe('bransjemaler', () => {
  it('keeps the name, the description and the text for the interviewer, trimmed', () => {
    expect(
      parseNewIndustryTemplate({
        name: ' Logistikk ',
        description: 'Lager.',
        context: ' Truckførerbevis er vanlig. ',
        x: 1,
      }),
    ).toEqual({ name: 'Logistikk', description: 'Lager.', context: 'Truckførerbevis er vanlig.' });
    expect(parseNewIndustryTemplate({ name: 'Logistikk', description: 'Lager.' })).toEqual({
      name: 'Logistikk',
      description: 'Lager.',
      context: '',
    });
    expect(
      parseNewIndustryTemplate({
        name: 'Logistikk',
        description: 'Lager.',
        context: 'x'.repeat(2001),
      }),
    ).toBeNull();
    expect(
      parseNewIndustryTemplate({ name: 'Logistikk', description: 'Lager.', context: 1 }),
    ).toBeNull();
    expect(parseNewIndustryTemplate({ name: '', description: 'Lager.' })).toBeNull();
    expect(
      parseNewIndustryTemplate({ name: 'Logistikk', description: 'x'.repeat(301) }),
    ).toBeNull();
  });

  it('reads back what it stores, and only its own type', () => {
    const stored = {
      id: 'industry-1',
      ...toStoredIndustryTemplate({
        name: 'Logistikk',
        description: 'Lager.',
        context: 'Truckførerbevis er vanlig.',
      }),
    };
    expect(stored.type).toBe('industry-template');
    expect(fromStoredIndustryTemplate(stored)).toEqual({
      id: 'industry-1',
      name: 'Logistikk',
      description: 'Lager.',
      context: 'Truckførerbevis er vanlig.',
    });
    // Saved before bransjemaler had a text for the interviewer.
    expect(fromStoredIndustryTemplate({ ...stored, content: {} })?.context).toBe('');
    expect(fromStoredIndustryTemplate({ ...stored, type: 'job-template' })).toBeNull();
  });
});
