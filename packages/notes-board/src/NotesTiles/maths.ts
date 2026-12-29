/** Formulas typed the way people say them, turned into LaTeX, and a small safe calculator. Pure, no DOM. */

const GREEK = 'alpha beta gamma delta epsilon theta lambda mu nu xi pi rho sigma tau phi psi omega eta kappa zeta Gamma Delta Theta Lambda Sigma Phi Psi Omega'.split(' ');
const FUNCTIONS = 'sin cos tan sec csc cot log ln exp lim max min arcsin arccos arctan det'.split(' ');
/** These do not take the next letters as their argument. */
const PLAIN = /^(lim|max|min|det)$/;
const WORDS: Record<string, string> = {
  infinity: '\\infty', inf: '\\infty', int: '\\int', integral: '\\int', sum: '\\sum', prod: '\\prod', partial: '\\partial',
  in: '\\in', and: '\\text{ and }', or: '\\text{ or }', if: '\\text{ if }', deg: '^{\\circ}',
};
const SIGNS: Array<[string, string]> = [
  ['<=>', '\\iff '], ['<=', '\\le '], ['>=', '\\ge '], ['!=', '\\ne '], ['=>', '\\Rightarrow '], ['->', '\\to '],
  ['+-', '\\pm '], ['~=', '\\approx '], ['*', '\\cdot '], ['×', '\\times '], ['÷', '\\div '], ['≤', '\\le '],
  ['≥', '\\ge '], ['≠', '\\ne '], ['±', '\\pm '], ['→', '\\to '], ['∞', '\\infty '], ['∫', '\\int '], ['Σ', '\\sum '],
  ['π', '\\pi '], ['θ', '\\theta '], ['√', '\\surd '], ['%', '\\% '], ['#', '\\# '], ['&', '\\& '], ['{', '\\{'], ['}', '\\}'],
];
const STARTS = /[A-Za-z0-9(\[√π∞θ]/;

interface Piece {
  tex: string;
  /** Without its outer brackets, for the top and bottom of a fraction. */
  inner?: string;
  takesArgument?: boolean;
  sign?: boolean;
}

/** `x^2/2` gives `\frac{x^{2}}{2}`. Anything that already has LaTeX commands is left as it is. */
export function toTex(source: string): string {
  if (/\\[a-zA-Z]/.test(source)) return source;
  let at = 0;
  const rest = () => source.slice(at);
  const skip = () => {
    while (source[at] === ' ') at += 1;
  };
  const bare = (piece: Piece | null) => (piece ? (piece.inner ?? piece.tex) : '');
  const word = (name: string) =>
    GREEK.includes(name) || FUNCTIONS.includes(name) ? `\\${name} ` : WORDS[name] ? `${WORDS[name]} ` : null;

  /** What follows ^ or _: one letter, a number, a name or a bracket. */
  function script(): Piece | null {
    const letters = rest().match(/^[A-Za-z]+/)?.[0];
    const digits = rest().match(/^\d+/)?.[0];
    if (letters?.startsWith('sqrt')) return atom();
    if (letters) {
      const name = letters.length > 1 ? word(letters) : null;
      at += name ? letters.length : 1;
      return { tex: name ?? letters[0] };
    }
    if (digits) {
      at += digits.length;
      return { tex: digits };
    }
    if (source[at] === '(') return bracket();
    if (at >= source.length) return null;
    const sign = SIGNS.find(([typed]) => typed === source[at])?.[1] ?? source[at];
    at += 1;
    return { tex: sign };
  }

  function bracket(): Piece {
    const open = source[at];
    const close = open === '(' ? ')' : ']';
    at += 1;
    const inner = row(close);
    if (source[at] === close) at += 1;
    return { tex: `\\left${open}${inner}\\right${close}`, inner };
  }

  function atom(): Piece | null {
    skip();
    if (at >= source.length) return null;
    let piece: Piece;
    const digits = rest().match(/^\d+(?:[.,]\d+)*/)?.[0];
    const letters = rest().match(/^[A-Za-z]+/)?.[0];
    if (source[at] === '(' || source[at] === '[') piece = bracket();
    else if (digits) {
      at += digits.length;
      piece = { tex: digits };
    } else if (letters?.startsWith('sqrt')) {
      at += 4;
      piece = { tex: `\\sqrt{${bare(atom())}}` };
    } else if (letters) {
      at += letters.length;
      const name = word(letters);
      piece = {
        tex: name ?? (letters.length > 3 ? `\\text{${letters}}` : letters),
        takesArgument: FUNCTIONS.includes(letters) && !PLAIN.test(letters),
      };
      // In mv^2 only the v is squared.
      if (!name && letters.length > 1 && letters.length <= 3 && /[\^_]/.test(source[at] ?? '')) {
        at -= 1;
        piece = { tex: letters.slice(0, -1) };
      }
    } else {
      const sign = SIGNS.find(([typed]) => rest().startsWith(typed));
      if (sign) {
        at += sign[0].length;
        piece = { tex: sign[1], sign: !STARTS.test(sign[0]) };
      } else {
        const letter = source[at];
        at += 1;
        piece = { tex: '\\$^_/'.includes(letter) ? '' : letter, sign: true };
      }
    }

    let up = '';
    let down = '';
    while (source[at] === '^' || source[at] === '_') {
      const isUp = source[at] === '^';
      at += 1;
      const minus = source[at] === '-' ? '-' : '';
      if (minus) at += 1;
      const value = minus + bare(script());
      if (isUp) up = value;
      else down = value;
    }
    if ((up || down) && !piece.sign) {
      piece = { tex: piece.tex + (down && `_{${down}}`) + (up && `^{${up}}`), takesArgument: piece.takesArgument };
    }
    if (piece.takesArgument) {
      skip();
      const argument = STARTS.test(source[at] ?? '') ? term() : null;
      piece = { tex: piece.tex + (argument?.tex ?? '') };
    }
    return piece;
  }

  /** Things written against each other belong together: 8d in wL^2/8d. */
  function term(): Piece | null {
    let piece = atom();
    while (piece && !piece.sign && at < source.length && STARTS.test(source[at])) {
      const next = atom();
      if (!next) break;
      piece = { tex: piece.tex + next.tex };
    }
    return piece;
  }

  function row(end?: string): string {
    let out = '';
    for (;;) {
      skip();
      if (at >= source.length || source[at] === end) return out;
      let piece = term();
      if (!piece) return out;
      skip();
      while (source[at] === '/') {
        at += 1;
        piece = { tex: `\\frac{${bare(piece)}}{${bare(term())}}` };
        skip();
      }
      out += piece.tex;
    }
  }

  let out = '';
  while (at < source.length) {
    out += row();
    if (at < source.length) at += 1; // A closing bracket nobody opened.
  }
  return out;
}

const CALLS: Record<string, (n: number) => number> = {
  sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, abs: Math.abs, round: Math.round,
};

/** Works out a sum. It reads numbers, brackets and names it is given; it never runs code. */
export function calculate(source: string, valueOf?: (name: string) => number): number | null {
  const text = source.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');
  let at = 0;
  let failed = false;
  const fail = () => {
    failed = true;
    return NaN;
  };
  const add = (): number => {
    let total = multiply();
    while (text[at] === '+' || text[at] === '-') total = text[at++] === '+' ? total + multiply() : total - multiply();
    return total;
  };
  const multiply = (): number => {
    let total = signed();
    while (text[at] === '*' || text[at] === '/') total = text[at++] === '*' ? total * signed() : total / signed();
    return total;
  };
  const signed = (): number => {
    if (text[at] !== '-') return power();
    at += 1;
    return -signed();
  };
  const power = (): number => {
    const base = value();
    if (text[at] !== '^') return base;
    at += 1;
    return base ** signed();
  };
  const inBrackets = (): number => {
    at += 1;
    const inner = add();
    if (text[at] !== ')') return fail();
    at += 1;
    return inner;
  };
  const value = (): number => {
    const digits = text.slice(at).match(/^\d+(\.\d+)?|^\.\d+/)?.[0];
    const name = text.slice(at).match(/^[\p{L}_][\p{L}\d_]*/u)?.[0];
    let result: number;
    if (text[at] === '(') result = inBrackets();
    else if (digits) {
      at += digits.length;
      result = Number(digits);
    } else if (name) {
      at += name.length;
      const call = Object.hasOwn(CALLS, name.toLowerCase()) ? CALLS[name.toLowerCase()] : null;
      if (call && text[at] === '(') result = call(inBrackets());
      else result = name.toLowerCase() === 'pi' ? Math.PI : (valueOf?.(name) ?? NaN);
    } else return fail();
    if (text[at] === '%') {
      at += 1;
      result /= 100;
    }
    return result;
  };
  if (text.length > 300) return null;
  const total = add();
  return !failed && at === text.length && Number.isFinite(total) ? Number(total.toPrecision(12)) : null;
}

/** The answer when a line up to the caret ends in a sum and `=`. Dates such as 2024-12-29 are not sums. */
export function sumBefore(text: string): number | null {
  const sum = text.match(/(?:^|[\s:])([\d.()+\-*/^×÷%\s\u00a0]*\d[)%]*)\s*=$/)?.[1];
  if (!sum || !/\d.*[+\-*/^×÷%]/.test(sum) || /^\s*\d+-\d+-\d+\s*$/.test(sum)) return null;
  return calculate(sum.replace(/\u00a0/g, ' '));
}
