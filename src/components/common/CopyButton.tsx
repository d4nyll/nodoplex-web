import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

// A small button that copies the text to the clipboard, and shows a tick for a moment
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      onClick={copy}
      title={`Copy the ${label}`}
      aria-label={`Copy the ${label}`}
      style={{ display: 'inline-flex', verticalAlign: 'middle', marginLeft: 'var(--space-1)', color: 'var(--text-muted)' }}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}
