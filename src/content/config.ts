import { defineCollection, z } from 'astro:content';

// 1. Посты хаба в стиле Telegram-канала
const postsCollection = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string().optional(),
    publishedAt: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    pinned: z.boolean().default(false),
    isPoem: z.boolean().default(false), // Специальный режим для поэзии с сохранением строк
    youtubeId: z.string().optional(),   // Встраивание YouTube-видео без лишнего веса
    vkVideoUrl: z.string().optional(),  // Ссылка или эмбед VK Видео
  }),
});

// 2. Вселенная и главы романа «Unison»
const unisonCollection = defineCollection({
  type: 'content',
  schema: z.object({
    part: z.number().default(1),           // Часть / Том (например, Часть 1)
    chapter: z.number(),                   // Номер главы (0 - пролог, 1, 2...)
    title: z.string(),                     // Название главы
    subtitle: z.string().optional(),       // Подзаголовок / эпиграф
    publishedAt: z.coerce.date(),
    status: z.enum(['published', 'draft', 'in_progress']).default('published'),
    readTimeMinutes: z.number().default(5),
  }),
});

// 3. Релизы: музыка, треки, стихи под музыку с ссылками на стриминги
const releasesCollection = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    artist: z.string().default('Superior.Mor'),
    type: z.enum(['single', 'album', 'ep', 'voiceover', 'soundtrack']).default('single'),
    releaseDate: z.coerce.date(),
    coverImage: z.string().optional(),
    links: z.object({
      yandex: z.string().url().optional(),
      vk: z.string().url().optional(),
      spotify: z.string().url().optional(),
      apple: z.string().url().optional(),
      youtubeMusic: z.string().url().optional(),
      zvuk: z.string().url().optional(),
      telegram: z.string().url().optional(),
    }).default({}),
  }),
});

export const collections = {
  posts: postsCollection,
  unison: unisonCollection,
  releases: releasesCollection,
};
