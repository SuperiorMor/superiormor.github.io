# Superior.Mor — Творческий хаб и вселенная «Unison»

Автономный сайт-хаб и расширенная версия Telegram-канала для Superior.Mor (автор, музыкант, чтец).

Стек: **Astro (SSG) + Tailwind CSS + Caddy**. Весь билд весит всего ~100 КБ, не требует Node.js на сервере и мгновенно отдаётся с VPS.

---

## 🚀 Команды разработки

```bash
# Локальный запуск сервера для предпросмотра
npm run dev

# Локальная сборка статики (в папку dist/)
npm run build

# Деплой на сервер в один клик
./deploy.sh
```

---

## ✍️ Как публиковать новый контент

### 1. Добавить пост в ленту (как в Telegram)
Создайте `.md` файл в `src/content/posts/` (например, `2026-11-20-night-thoughts.md`):

```markdown
---
title: "Название (необязательно)"
publishedAt: 2026-11-20T14:30:00Z
tags:
  - "мысли"
  - "unison"
pinned: false            # true, если нужно закрепить наверху ленты
isPoem: false            # true для стихов (сохраняет переносы строк и включает курсив)
youtubeId: "dQw4w9WgXcQ" # ID видео с YouTube (необязательно)
---

Текст заметки... Можно вставлять ссылки, списки, цитаты.
```

### 2. Опубликовать новую главу романа «Unison»
Создайте `.md` файл в `src/content/unison/` (например, `chapter-2.md`):

```markdown
---
part: 1                  # Номер части / тома
chapter: 2               # Номер главы (0 - Пролог)
title: "Глава 2: Название главы"
subtitle: "Эпиграф или краткая цитата"
publishedAt: 2026-11-20T12:00:00Z
status: "published"      # published или draft
readTimeMinutes: 7       # Примерное время чтения
---

Текст главы... Автоматически форматируется книжной типографикой Literata.
```

### 3. Добавить релиз со ссылками на стриминги
Создайте `.md` файл в `src/content/releases/` (например, `new-track.md`):

```markdown
---
title: "Название трека / альбома"
artist: "Superior.Mor"
type: "single"           # single | album | ep | voiceover | soundtrack
releaseDate: 2026-11-20T00:00:00Z
links:
  yandex: "https://music.yandex.ru/..."
  vk: "https://vk.com/music/..."
  spotify: "https://open.spotify.com/..."
  apple: "https://music.apple.com/..."
  youtubeMusic: "https://music.youtube.com/..."
  zvuk: "https://zvuk.com/..."
  telegram: "https://t.me/..."
---

Краткое описание релиза или текст песни.
```

---

## 🌐 Маршрутизация на сервере

- **`superiormor.ru`** — Главный хаб (ТГ-лента, виджет «Unison», музыка, об авторе).
- **`unison.superiormor.ru`** — Выделенная витрина книги (аннотация, оглавление и ридер глав).
- Сконфигурированный файл Caddy находится в `server/Caddyfile` и размещается на сервере по пути `/opt/caddy/Caddyfile`.
