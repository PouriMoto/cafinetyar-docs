// هر ابزار یک فایل md در src/data/tools است
export const tools = Object.entries(import.meta.glob<any>('./data/tools/*.md', { eager: true }))
  .map(([p, m]) => ({ ...m.frontmatter, slug: p.split('/').pop()!.replace('.md', ''), Content: m.Content }))
  .filter((t) => !t.draft);
