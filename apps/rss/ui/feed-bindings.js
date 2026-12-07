'use strict';

function bindFeedEditor() {
  if ($('feed-dialog')) {
    $('add').onclick = () => form();
    $('cancel').onclick = () => {
      if (!savingFeed) $('feed-dialog').close();
    };
    $('feed-dialog').addEventListener('cancel', (e) => {
      if (savingFeed) e.preventDefault();
    });
    AppUI.urlField($('feed-url'));
    const sourceControls = [
      'save-feed',
      'cancel',
      'feed-url',
      'feed-name',
      'feed-destination',
      'discovered-feeds',
      'review-source',
      'render-source',
    ];
    function selectedFeed() {
      return (
        discovered?.feeds[Number($('discovered-feeds').value || 0)] ||
        discovered?.feeds[0]
      );
    }
    function preview() {
      const f = selectedFeed(),
        generated = f?.source_kind && f.source_kind !== 'rss';
      $('generated-preview').hidden = !generated;
      $('generated-articles').replaceChildren();
      $('render-source').hidden = !generated || f.source_kind === 'javascript';
      if (!generated) return;
      $('generated-summary').textContent =
        tr(
          f.source_kind === 'javascript'
            ? 'JavaScript-generated feed'
            : 'Website-generated feed'
        ) +
        ' · ' +
        f.count +
        ' ' +
        tr('Articles');
      for (const item of f.preview || []) {
        const li = el('li', item.title);
        $('generated-articles').append(li);
      }
    }
    function showDiscovered(url, d) {
      discovered = { input: url, feeds: d.feeds };
      $('discovered-feeds').replaceChildren(
        ...d.feeds.map((f, i) => {
          const label =
            f.source_kind && f.source_kind !== 'rss'
              ? (f.preview?.[0]?.title || f.title) +
                ' · ' +
                f.count +
                ' ' +
                tr('Articles')
              : (f.title ? f.title + ' · ' : '') + f.url;
          const o = el('option', label);
          o.value = String(i);
          return o;
        })
      );
      $('discovery-choice').hidden = d.feeds.length <= 1;
      preview();
      const confirm =
        d.feeds.length > 1 ||
        d.feeds.some((f) => f.source_kind && f.source_kind !== 'rss');
      if (confirm)
        status(
          d.feeds.some((f) => f.source_kind && f.source_kind !== 'rss')
            ? 'Review the generated articles, then save.'
            : 'Select feed'
        );
      return confirm;
    }
    async function review(mode) {
      if (savingFeed) return;
      savingFeed = true;
      for (const id of sourceControls) $(id).disabled = true;
      try {
        const url = $('feed-url').value.trim();
        status(mode === 'javascript' ? 'Rendering website…' : 'Finding feed…');
        const result = await api('discover', { url, generated: mode });
        showDiscovered(url, result);
      } catch (err) {
        status(err.message);
      } finally {
        savingFeed = false;
        for (const id of sourceControls) $(id).disabled = false;
      }
    }
    $('review-source').onclick = () => review(originalSource || 'static');
    $('render-source').onclick = () => review('javascript');
    $('discovered-feeds').onchange = preview;
    $('feed-url').oninput = () => {
      discovered = null;
      $('discovery-choice').hidden = true;
      $('generated-preview').hidden = true;
      $('generated-articles').replaceChildren();
      $('render-source').hidden = true;
      $('review-source').hidden = true;
    };

    $('feed-form').onsubmit = async (e) => {
      e.preventDefault();
      if (savingFeed) return;
      savingFeed = true;
      for (const id of sourceControls) $(id).disabled = true;
      try {
        let url = $('feed-url').value.trim(),
          name = $('feed-name').value.trim(),
          source = {};
        if (url !== originalUrl || discovered?.input === url) {
          if (!discovered || discovered.input !== url) {
            status('Finding feed…');
            const d = await api('discover', { url });
            if (showDiscovered(url, d)) return;
          }
          const f = selectedFeed();
          if (!f)
            throw Error(
              tr('No article list found. Try a page listing articles.')
            );
          url = f.url;
          name = name || f.title || '';
          source = {
            source_kind: f.source_kind || 'rss',
            source_rule: f.source_rule || '',
          };
        }
        const destination = editing
          ? JSON.parse($('feed-destination').value)
          : [feedTarget.category, feedTarget.subcategory];
        if (
          editing &&
          url !== originalUrl &&
          !(await AppUI.ask(
            'Changing the feed URL removes articles from the old URL, including saved articles. Continue?'
          ))
        )
          return;
        const d = await api('feed', {
          id: editing,
          url,
          title: name,
          category: destination[0],
          subcategory: destination[1],
          ...source,
        });
        $('feed-dialog').close();
        await load();
        if (!editing || url !== originalUrl || Object.keys(source).length)
          await refresh(data.feeds.filter((f) => f.id === d.id));
        if (!subscriptionsTarget && !editing && view === 'reader')
          location.href = categoryURL(...destination);
      } catch (err) {
        status(err.message);
      } finally {
        savingFeed = false;
        for (const id of sourceControls) $(id).disabled = false;
      }
    };
  }
}
