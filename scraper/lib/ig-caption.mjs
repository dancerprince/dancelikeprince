const count = String.raw`[\d,.\s]+[KMB]?\s+(?:likes?|comments?|shares?|views?|plays?)`;
const metrics = String.raw`${count}(?:\s*(?:,|·|\|)\s*${count})*`;
const wrapped = new RegExp(String.raw`^${metrics}\s*[-–—]\s*[\w.]+\s+on\s+[^:\n]+:\s*"([\s\S]*)"\.?\s*$`, 'i');
const prefix = new RegExp(String.raw`^${metrics}(?:\s*[-–—:·|]\s*|\s*\n+|\s*$)`, 'i');
const metricLine = new RegExp(String.raw`^\s*${metrics}\s*$`, 'i');

export function cleanInstagramCaption(value = '') {
  const text = value.trim();
  const match = text.match(wrapped);
  return (match ? match[1] : text.replace(prefix, ''))
    .split('\n').map((line) => line.trimEnd()).filter((line) => !metricLine.test(line)).join('\n').trim();
}
