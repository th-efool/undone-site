import { DOMParser, Node } from '../dom';

// The build puts these into the bundle; tests run on the sources.
Object.assign(globalThis, { DOMParser, Node });
