import type { NewStoredProfile, NewStoredTemplate } from './types';

/**
 * Only the fields a record has, so nothing else a caller passes along (an `owner_id`, an `id`) is
 * ever stored. Every DAO stores what these return.
 */

export function templateFields({ type, name, description, content }: NewStoredTemplate) {
  return { type, name, description, content };
}

export function profileFields(profile: NewStoredProfile): NewStoredProfile {
  return {
    label: profile.label,
    age_range: profile.age_range,
    experience_level: profile.experience_level,
    education: profile.education,
    work_experience: profile.work_experience,
    languages: profile.languages,
    practice_areas: profile.practice_areas,
    notes: profile.notes,
  };
}
