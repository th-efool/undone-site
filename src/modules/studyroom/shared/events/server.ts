import 'server-only';

/** Planning events for somebody, from another module's server. The service itself checks that they are in the cohort. */
export { cohortEvents, planEvent, removeEvent } from '@/src/modules/studyroom/server/studyroom/events.service';
