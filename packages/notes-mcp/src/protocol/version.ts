const NEWEST = '2025-11-25';
/** Tools, resources and prompts look the same in all of them. */
const VERSIONS = [NEWEST, '2025-06-18', '2025-03-26', '2024-11-05'];

/** What `initialize` answers: the version the client asked for, or the newest one here. */
export const protocolVersionFor = (asked: unknown): string => VERSIONS.find((version) => version === asked) ?? NEWEST;
