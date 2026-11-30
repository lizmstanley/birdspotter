const TOKEN_PROPERTY =
  /(?<![\w-])(font|font-size|font-weight|gap|grid-gap|row-gap|column-gap|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?)\s*:\s*([^;}]+)/g;
const FONT_PROPERTY = /^font(?:-size|-weight)?$/;
const GLOBAL_KEYWORD = /^(?:inherit|initial|unset|revert)$/;
const TOKEN = /var\(--birding-(?:font-size|font-weight|space)-[\w-]+\)/g;
const ENV_WITHOUT_FALLBACK = /env\([\w-]+\)/g;
const NUMBER = /\d*\.?\d+[a-z%]*/gi;
// Inside calc(), only the 44px tap target, line heights, and plain factors.
const CALC_NUMBER = /^(?:44px|\d*\.?\d+(?:lh)?)$/;

/** Splits a value into the text inside its `calc()` calls and the text outside them. */
function splitCalc(value: string): { inside: string; outside: string } {
  let inside = '';
  let outside = '';
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (depth === 0 && value.startsWith('calc(', index)) {
      depth = 1;
      index += 'calc('.length - 1;
      continue;
    }
    if (depth === 0) {
      outside += value[index];
      continue;
    }
    if (value[index] === '(') depth += 1;
    if (value[index] === ')') depth -= 1;
    if (depth > 0) inside += value[index];
  }
  return { inside, outside };
}

function isFromTokens(property: string, value: string): boolean {
  const rest = value.replace(TOKEN, '').replace(ENV_WITHOUT_FALLBACK, '').trim();
  if (rest.includes('var(') || rest.includes('env(')) return false;
  if (FONT_PROPERTY.test(property)) return rest === '' || GLOBAL_KEYWORD.test(rest);
  const { inside, outside } = splitCalc(rest);
  const outsideNumbers = outside.match(NUMBER) ?? [];
  const insideNumbers = inside.match(NUMBER) ?? [];
  return outsideNumbers.every((number) => number === '0') && insideNumbers.every((number) => CALC_NUMBER.test(number));
}

/**
 * @returns each `font`, `font-size`, `font-weight`, `padding*`, `margin*`, or `gap*` declaration in the CSS that
 *   does not come from the `--birding-` tokens, as `property: value`. A font property takes only tokens or a global
 *   keyword. Spacing also takes `0`, keywords, `env()` without a fallback, and a `calc()` built from the 44px tap
 *   target, line heights, and plain factors.
 */
export function literalTokenDeclarations(css: string): readonly string[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...withoutComments.matchAll(TOKEN_PROPERTY)]
    .filter(([, property, value]) => !isFromTokens(property, value))
    .map(([, property, value]) => `${property}: ${value.trim()}`);
}
