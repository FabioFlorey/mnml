'use strict';

function bindRssSettings() {
  if (view === 'settings') {
    $('export').onclick = async () => {
      try {
        const d = await api('export', {});
        await AppUI.download(
          new Blob([d.xml], { type: 'text/x-opml' }),
          'subscriptions.opml'
        );
      } catch (e) {
        status(e.message);
      }
    };
    const ruleDialog = $('rule-dialog'),
      ruleAlerts = $('rss-alert-controls');
    let savingRule = false;
    const initialScope = params.get('rule_scope'),
      initialTarget = Number(params.get('rule_target'));
    if (Object.hasOwn(RULE_SCOPES, initialScope)) ruleScopeView = initialScope;
    let initialPreset =
      initialScope === ruleScopeView && initialTarget > 0
        ? { scope: initialScope, target: initialTarget }
        : null;
    $('new-rule').onclick = () =>
      openRuleEditor(
        null,
        initialPreset?.scope === ruleScopeView ? initialPreset : null
      );
    for (const button of $('rule-scopes').children)
      button.onclick = () => {
        ruleScopeView = button.dataset.scope;
        initialPreset = null;
        renderRules();
      };
    for (const id of Object.keys(RULE_CHOICES)) {
      document.querySelector('[data-choice="' + id + '"]').onclick = () =>
        openRuleChoice(id);
      $(id).onchange = () => {
        if (id === 'rule-scope') updateRuleTargets('');
        else syncRuleChoices();
      };
    }
    $('close-rule').onclick = () => {
      if (!savingRule) ruleDialog.close();
    };
    ruleDialog.addEventListener('cancel', (e) => {
      if (savingRule) e.preventDefault();
    });
    ruleDialog.addEventListener('close', () => {
      if (!ruleDialog.open) {
        $('manage-rules').append(ruleAlerts);
        ruleEditId = null;
        alertControls();
      }
    });
    $('hide-shorts').onclick = async () => {
      try {
        $('rule-word').value =
          '^https?://(?:[a-z0-9-]+[.])*youtube[.]com/shorts/';
        $('rule-kind').value = 'regex';
        $('rule-field').value = 'link';
        $('rule-mode').value = 'hide';
        syncRuleChoices();
        $('rule-word').focus();
      } catch (e) {
        status(e.message);
      }
    };
    $('rss-notification-enable').onclick = () =>
      window.PeaNative?.requestRssNotifications?.();
    $('rule-form').onsubmit = async (e) => {
      e.preventDefault();
      if (savingRule) return;
      savingRule = true;
      const fields = [
        ...e.target.querySelectorAll('input,select,button'),
        $('close-rule'),
        $('hide-shorts'),
      ];
      const scope = $('rule-scope').value,
        target = Number($('rule-target').value);
      if (scope !== 'general' && (!Number.isInteger(target) || target <= 0)) {
        savingRule = false;
        status('Choose a ' + scope + '.');
        return;
      }
      const rule = {
        keyword: $('rule-word').value,
        kind: $('rule-kind').value,
        field: $('rule-field').value,
        mode: $('rule-mode').value,
        scope,
        folder_id: scope === 'folder' ? target : null,
        feed_id: scope === 'feed' ? target : null,
        ...(ruleEditId === null ? {} : { id: ruleEditId }),
      };
      for (const field of fields) field.disabled = true;
      try {
        await api('rule', rule);
        ruleScopeView = scope;
        e.target.reset();
        ruleDialog.close();
        await load();
      } catch (err) {
        status(err.message);
      } finally {
        savingRule = false;
        for (const field of fields) field.disabled = false;
      }
    };
    let workingBackup = false;
    const backupBusy = (value) => {
      workingBackup = value;
      $('backup').disabled =
        $('restore').disabled =
        $('export').disabled =
        $('import').disabled =
          value;
    };
    const backupReport = (text) => {
      const out = $('data-status');
      out.textContent = tr(text);
      out.hidden = !text;
    };
    $('backup').onclick = async () => {
      if (workingBackup) return;
      try {
        backupBusy(true);
        await preferenceQueue;
        backupReport('Preparing backup…');
        const saved = await LocalBackup.save('RSS');
        backupReport(
          saved
            ? window.PeaNative?.beginExport
              ? 'Backup exported.'
              : 'Backup download started.'
            : 'Export cancelled.'
        );
      } catch (e) {
        backupReport(e.message);
      } finally {
        backupBusy(false);
      }
    };
    $('restore').onclick = () => {
      if (!workingBackup) $('backup-file').click();
    };
    $('backup-file').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f || workingBackup) return;
      backupBusy(true);
      try {
        await preferenceQueue;
        if (
          !(await AppUI.ask(
            'Replace the RSS database with this backup? A local recovery copy will be kept.',
            null,
            { title: 'Restore backup', confirmLabel: 'Restore' }
          ))
        )
          return;
        backupReport('Restoring…');
        const d = await LocalBackup.restore('RSS', f);
        await load();
        backupReport(
          d.feeds +
            ' ' +
            tr('feeds') +
            ' · ' +
            d.articles +
            ' ' +
            tr('articles restored')
        );
      } catch (err) {
        backupReport(err.message);
      } finally {
        backupBusy(false);
        e.target.value = '';
      }
    };
    $('import').onclick = () => $('opml-file').click();
    $('opml-file').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        if (f.size > 1024 * 1024) throw Error('OPML must be under 1 MiB');
        const d = await api('import', { xml: await f.text() });
        await load();
        status(
          d.added +
            ' added · ' +
            d.existing +
            ' existing · ' +
            d.skipped +
            ' skipped'
        );
      } catch (err) {
        status(err.message);
      } finally {
        e.target.value = '';
      }
    };
  }
}
