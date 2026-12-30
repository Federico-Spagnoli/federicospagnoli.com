export type Capitolo = { n: number; titolo: string; luogo: string; giorno: string; teaser: string };
const file = Object.values(import.meta.glob<{ frontmatter: Capitolo; Content: any }>('./traveler/*.md', { eager: true }));
const curvi = (s: string) => s.replaceAll("'", '’'); // gli apostrofi del testo li curva già Markdown
export const capitoli = file
  .map(({ frontmatter: f, Content }) => ({ ...f, titolo: curvi(f.titolo), teaser: curvi(f.teaser), Content, url: `/traveler/${f.n}` }))
  .sort((a, b) => a.n - b.n);
