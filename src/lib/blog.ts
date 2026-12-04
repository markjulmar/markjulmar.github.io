import { getCollection, type CollectionEntry } from 'astro:content';
export const site = {
  title: 'Wandering in the Wilderness', description: 'Musings from a distracted developer.',
  url: 'https://julmar.com', author: 'Mark Smith',
};
export async function getPosts() {
  return (await getCollection('blog', ({ data, id }) =>
    !data.draft || import.meta.env.DEV ||
    (import.meta.env.MDX_SMOKE_TEST === '1' && id === 'mdx-example')))
    .sort((a, b) => b.data.date.localeCompare(a.data.date) || a.data.title.localeCompare(b.data.title));
}
export function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}
export function postDescription(post: CollectionEntry<'blog'>) {
  return post.data.description ?? `${post.data.title} — ${site.description}`;
}
