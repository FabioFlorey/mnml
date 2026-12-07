'use strict';

// Accept only the canonical video references emitted by media_content.youtube.
function rssYoutubeId(url) {
  try {
    const u = new URL(url);
    const id = u.searchParams.get('v') || '';
    return u.origin === 'https://www.youtube.com' &&
      u.pathname === '/watch' &&
      /^[A-Za-z0-9_-]{11}$/.test(id)
      ? id
      : '';
  } catch {
    return '';
  }
}

// Only standalone video posts change the reading order. An ordinary article
// with several embedded media blocks retains its publisher text/media order.
function primaryRssVideo(i) {
  const blocks = Array.isArray(i.blocks) ? i.blocks : [];
  const external = blocks.find(
    (b) => b.kind === 'external' && rssYoutubeId(b.url)
  );
  if (youtubeArticle(i) && external) return external;
  return (
    blocks.find(
      (b) =>
        ['video', 'hls', 'dash'].includes(b.kind) &&
        (b.url === i.url ||
          (i.video &&
            blocks.filter((x) => x.kind === b.kind).length === 1 &&
            blocks.every((x) => ['text', 'image', b.kind].includes(x.kind))))
    ) || null
  );
}

function stopRssYoutubeFrames(root) {
  for (const frame of root?.querySelectorAll('.rss-youtube-frame') || []) {
    const box = frame.closest('.rss-youtube-player');
    frame.remove();
    box.querySelector('.rss-youtube-start').hidden = false;
  }
}

function youtubeRssBlock(i, block, primary) {
  const id = rssYoutubeId(block.url);
  if (!id) return null;
  const box = el('figure', undefined, 'rss-player rss-youtube-player');
  const start = el('button', undefined, 'rss-youtube-start');
  start.type = 'button';
  start.setAttribute('aria-label', tr('Play video'));
  if (primary) {
    const poster = thumb(i, 'rss-youtube-poster');
    if (poster) start.append(poster);
  }
  start.append(AppIcons.svg('play'));
  const original = el('a', tr('Watch on YouTube'), 'rss-youtube-original');
  original.href = 'https://www.youtube.com/watch?v=' + id;
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  start.onclick = () => {
    if (!box.isConnected || detail?.id !== i.id || document.hidden) return;
    stopRssYoutubeFrames(articleBody);
    for (const m of articleBody?.querySelectorAll('audio,video') || [])
      m.pause();
    if (window.PeaNative?.rssPlayYoutube) {
      // The app WebView never embeds the remote player or exposes PeaNative.
      window.PeaNative.rssPlayYoutube(i.id, id);
      return;
    }
    const frame = el('iframe', undefined, 'rss-youtube-frame');
    frame.title = block.label || i.title || tr('Video');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.setAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-presentation'
    );
    frame.setAttribute(
      'allow',
      'autoplay; encrypted-media; fullscreen; picture-in-picture'
    );
    frame.allowFullscreen = true;
    frame.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1';
    start.hidden = true;
    start.after(frame);
  };
  box.append(start, original);
  return box;
}
