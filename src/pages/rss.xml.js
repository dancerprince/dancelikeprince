import rss from '@astrojs/rss';
import { getPosts } from '../lib/posts';

export async function GET(context) {
  const posts = await getPosts();
  return rss({
    title: 'Prasanth Prince',
    description: 'Dance stories from @dancelikeprince',
    site: context.site,
    items: posts.slice(0, 50).map((p) => ({
      title: p.data.title,
      pubDate: p.data.date,
      description: p.data.summary,
      link: `/blog/${p.slug}/`,
      categories: p.data.tags,
    })),
  });
}
