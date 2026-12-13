'use strict';

let originalSource = null;
function form(f, target = currentFolder) {
  if (!ready || savingFeed || $('feed-dialog').open) return;
  if (busy) {
    status('Refresh in progress.');
    return;
  }
  const current = target;
  if (
    !f &&
    current.category &&
    !data.categories.some((c) => sameFolder(c, current))
  ) {
    status('Folder no longer exists.');
    return;
  }
  editing = f?.id || null;
  originalUrl = f?.url || '';
  originalSource =
    f?.source_kind && f.source_kind !== 'rss' ? f.source_kind : null;
  discovered = null;
  $('discovery-choice').hidden = true;
  $('generated-preview').hidden = true;
  $('generated-articles').replaceChildren();
  $('review-source').hidden = !originalSource;
  $('render-source').hidden = true;
  $('form-title').textContent = tr(f ? 'Edit feed' : 'Add feed');
  feedTarget = f
    ? { category: f.category, subcategory: f.subcategory }
    : {
        category: current.category || 'Uncategorized',
        subcategory: current.subcategory,
      };
  $('feed-url').value = f?.url || AppUI.urlPrefix;
  $('feed-name').value = f?.title || '';
  $('feed-name-row').hidden = false;
  $('feed-location').textContent = folderPath(feedTarget);
  $('feed-location').hidden = !!f;
  $('feed-destination-row').hidden = !f;
  const choices = data.categories.slice();
  if (!choices.some((c) => c.category === 'Uncategorized' && !c.subcategory))
    choices.push({ category: 'Uncategorized', subcategory: '' });
  const select = $('feed-destination');
  select.replaceChildren(
    ...choices.map((c) => {
      const option = el('option', folderPath(c));
      option.value = JSON.stringify([c.category, c.subcategory]);
      return option;
    })
  );
  select.value = JSON.stringify([feedTarget.category, feedTarget.subcategory]);
  $('feed-status').textContent = '';
  document.body.append($('feed-dialog'));
  $('feed-dialog').showModal();
  $('feed-url').focus();
}
