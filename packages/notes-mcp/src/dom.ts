/** The two DOM globals the notes code reads HTML with. `build.mjs` puts them into the bundle only, so nothing else on a server sees them. */
import { DOMParser as Parser } from 'linkedom';

export class DOMParser {
  parseFromString(html: string): Document {
    const body = /^<body>/.test(html) ? html.slice(6) : html;
    return new Parser().parseFromString(`<!doctype html><html><body>${body}</body></html>`, 'text/html') as unknown as Document;
  }
}

export class Node {
  static readonly ELEMENT_NODE = 1;
  static readonly TEXT_NODE = 3;
}
