import katex from 'katex';
import { Fragment, useMemo } from 'react';

interface MathSegment {
  type: 'text' | 'inline' | 'display';
  value: string;
}

function tokenizeMath(input: string): MathSegment[] {
  if (!input) return [];
  const pattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$(?:\\.|[^$\n])+?\$|\\\((?:\\.|[^)])+?\\\))/g;
  const segments: MathSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        value: input.slice(lastIndex, match.index),
      });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'display', value: token.slice(2, -2).trim() });
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      segments.push({ type: 'display', value: token.slice(2, -2).trim() });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ type: 'inline', value: token.slice(1, -1).trim() });
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      segments.push({ type: 'inline', value: token.slice(2, -2).trim() });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

interface MathTextProps {
  content: string;
  className?: string;
}

export function MathText({ content, className = '' }: MathTextProps) {
  const segments = useMemo(() => tokenizeMath(content || ''), [content]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          const lines = seg.value.split('\n');
          return (
            <Fragment key={idx}>
              {lines.map((line, lineIdx) => (
                <Fragment key={lineIdx}>
                  {line}
                  {lineIdx < lines.length - 1 && <br />}
                </Fragment>
              ))}
            </Fragment>
          );
        }

        const html = katex.renderToString(seg.value, {
          displayMode: seg.type === 'display',
          throwOnError: false,
          strict: false,
          output: 'htmlAndMathml',
        });

        if (seg.type === 'display') {
          return (
            <span
              key={idx}
              className="block my-2 overflow-x-auto py-1"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <span
            key={idx}
            className="inline-block align-middle"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}

export const LATEX_SNIPPETS = [
  { label: 'Pecahan', code: '$\\frac{a}{b}$' },
  { label: 'Akar', code: '$\\sqrt{x}$' },
  { label: 'Pangkat', code: '$x^{2}$' },
  { label: 'Integral', code: '$\\int_{a}^{b} f(x)\\,dx$' },
  { label: 'Limit', code: '$\\lim_{x \\to 0} \\frac{\\sin x}{x}$' },
  { label: 'Sigma', code: '$\\sum_{i=1}^{n} x_i$' },
  { label: 'Matriks 2×2', code: '$\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$' },
  { label: 'Kuadrat ABC', code: '$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$' },
] as const;
