export function renderMarkdownLines(md: string) {
  return md.split(/\r?\n/).map((line, i) => {
    if (line.startsWith('### ')) {
      return (
        <h3 key={i} className="text-[16px] font-bold pt-2">
          {line.slice(4)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={i} className="text-[18px] font-bold pt-3 border-b border-[var(--border-subtle)] pb-1">
          {line.slice(3)}
        </h2>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <h1 key={i} className="text-[22px] font-extrabold pt-2">
          {line.slice(2)}
        </h1>
      );
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      return (
        <div key={i} className="pl-4 flex gap-2">
          <span>•</span>
          <span>{line.slice(2)}</span>
        </div>
      );
    }
    if (!line.trim()) return <div key={i} className="h-2" />;
    return (
      <p key={i} className="whitespace-pre-wrap">
        {line}
      </p>
    );
  });
}
