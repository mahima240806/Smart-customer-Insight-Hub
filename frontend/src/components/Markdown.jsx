// Tiny renderer for AI text: headings, **bold**, bullet and numbered lists.
const inline = (t) => t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p);
export default function Markdown({ text = "" }) {
  const out = []; let list = [];
  const flush = () => { if (list.length) { out.push(<ul key={out.length}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>); list = []; } };
  text.split("\n").forEach((raw) => {
    const l = raw.trim();
    if (/^([-*•]|\d+\.)\s+/.test(l)) return list.push(l.replace(/^([-*•]|\d+\.)\s+/, ""));
    flush();
    if (!l) return;
    if (l.startsWith("#")) out.push(<h6 key={out.length} className="mt-3">{inline(l.replace(/^#+\s*/, ""))}</h6>);
    else out.push(<p key={out.length}>{inline(l)}</p>);
  });
  flush(); return <div>{out}</div>;
}
