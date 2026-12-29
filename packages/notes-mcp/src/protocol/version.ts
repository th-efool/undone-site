/** Protocol versions the servers here speak. They use nothing that differs between them. */
const NEWEST = '2025-11-25';
const VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', NEWEST];

/** What `initialize` answers: the version the client asked for, or the newest one here. Some clients leave when they get an old one over HTTP. */
export const protocolVersionFor = (asked: unknown): string => VERSIONS.find((version) => version === asked) ?? NEWEST;
