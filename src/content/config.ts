import { defineCollection, z } from 'astro:content';

const posts = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    source: z.enum(['instagram', 'wordpress']),
    summary: z.string().default(''),
    cover: z.string().optional(),
    images: z.array(z.string()).default([]),
    videos: z.array(z.string()).default([]),
    media: z
      .array(z.object({ type: z.enum(['image', 'video']), src: z.string(), poster: z.string().optional() }))
      .optional(),
    tags: z.array(z.string()).default([]),
    igId: z.string().optional(),
    igUrl: z.string().optional(),
    wpUrl: z.string().optional(),
    caption: z.string().optional(),
    ai: z.boolean().optional(),
  }),
});

export const collections = { posts };
