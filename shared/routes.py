"""Canonical local route and static asset contracts.

Browser and Android share route identities. NFC is only served by the staged
Android runtime. Compatibility aliases are explicit, and the offline cache
covers the browser shell, not live API responses.
"""
WEB={
    '/': 'apps/launcher/index.html',
    '/launcher.js': 'apps/launcher/launcher.js',
    '/launcher.css': 'apps/launcher/launcher.css',
    '/settings/': 'apps/settings/index.html',
    '/settings/settings.css': 'apps/settings/settings.css',
    '/settings/settings.js': 'apps/settings/settings.js',
    '/device/': 'apps/device/index.html',
    '/device/device.js': 'apps/device/device.js',
    '/device/battery.js': 'apps/device/battery.js',
    '/device/device.css': 'apps/device/device.css',
    '/rss/': 'apps/rss/index.html',
    '/rss/settings/': 'apps/rss/settings.html',
    '/rss/manage/': 'apps/rss/manage.html',
    '/rss/search/': 'apps/rss/search.html',
    '/rss/bookmarks/': 'apps/rss/bookmarks.html',
    '/rss/article/': 'apps/rss/article.html',
    '/rss/category/': 'apps/rss/category.html',
    '/rss/history/': 'apps/rss/history.html',
    '/rss/ui/state.js': 'apps/rss/ui/state.js',
    '/rss/ui/help.js': 'apps/rss/ui/help.js',
    '/rss/ui/article-cards.js': 'apps/rss/ui/article-cards.js',
    '/rss/ui/reader.js': 'apps/rss/ui/reader.js',
    '/rss/ui/youtube-player.js': 'apps/rss/ui/youtube-player.js',
    '/rss/ui/article.js': 'apps/rss/ui/article.js',
    '/rss/ui/subscriptions.js': 'apps/rss/ui/subscriptions.js',
    '/rss/ui/settings.js': 'apps/rss/ui/settings.js',
    '/rss/ui/feed-editor.js': 'apps/rss/ui/feed-editor.js',
    '/rss/ui/feed-bindings.js': 'apps/rss/ui/feed-bindings.js',
    '/rss/ui/settings-bindings.js': 'apps/rss/ui/settings-bindings.js',
    '/rss/rss.js': 'apps/rss/rss.js',
    '/rss/rss.css': 'apps/rss/rss.css',
    '/shared/base.css': 'shared/base.css',
    '/shared/theme.js': 'shared/theme.js',
    '/shared/ui-transfer.js': 'shared/ui-transfer.js',
    '/shared/ui-interaction.js': 'shared/ui-interaction.js',
    '/shared/ui-dialogs.js': 'shared/ui-dialogs.js',
    '/shared/ui-controls.js': 'shared/ui-controls.js',
    '/shared/ui-position.js': 'shared/ui-position.js',
    '/shared/narration.js': 'shared/narration.js',
    '/shared/narration.css': 'shared/narration.css',
    '/shared/raster.js': 'shared/raster.js',
    '/shared/ui.js': 'shared/ui.js',
    '/shared/view-settings.js': 'shared/view-settings.js',
    '/shared/planner-fields.js': 'shared/planner-fields.js',
    '/shared/icons.js': 'shared/icons.js',
    '/manifest.webmanifest': 'manifest.webmanifest',
    '/sw.js': 'sw.js',
    '/app.js': 'apps/device/device.js',
    '/apps/index.js': 'shared/theme.js',
    '/style.css': 'shared/legacy.css',
    '/shared/i18n.js': 'shared/i18n.js',
    '/tools/': 'apps/tools/index.html',
    '/points/': 'apps/points/index.html',
    '/points/points.js': 'apps/points/points.js',
    '/points/points.css': 'apps/points/points.css',
    '/tools/sensor-types.js': 'apps/tools/sensor-types.js',
    '/tools/sensor-values.js': 'apps/tools/sensor-values.js',
    '/tools/sensor-model.js': 'apps/tools/sensor-model.js',
    '/tools/sensor-vector.js': 'apps/tools/sensor-vector.js',
    '/tools/sensor-physical.js': 'apps/tools/sensor-physical.js',
    '/tools/sensor-controller.js': 'apps/tools/sensor-controller.js',
    '/tools/instrument-catalog.js': 'apps/tools/instrument-catalog.js',
    '/tools/distance-model.js': 'apps/tools/distance-model.js',
    '/tools/distance-view.js': 'apps/tools/distance-view.js',
    '/tools/instrument-model.js': 'apps/tools/instrument-model.js',
    '/tools/instrument-gauges.js': 'apps/tools/instrument-gauges.js',
    '/tools/instrument-readings.js': 'apps/tools/instrument-readings.js',
    '/tools/instrument-session.js': 'apps/tools/instrument-session.js',
    '/tools/instrument-updates.js': 'apps/tools/instrument-updates.js',
    '/tools/instrument-traces.js': 'apps/tools/instrument-traces.js',
    '/tools/instrument-graphics.js': 'apps/tools/instrument-graphics.js',
    '/tools/tools.js': 'apps/tools/tools.js',
    '/tools/sensor-catalog.js': 'apps/tools/sensor-catalog.js',
    '/tools/altimeter.js': 'apps/tools/altimeter.js',
    '/tools/heart-engine.js': 'apps/tools/heart-engine.js',
    '/tools/heart-worker.js': 'apps/tools/heart-worker.js',
    '/tools/communicator.js': 'apps/tools/communicator.js',
    '/tools/heart.js': 'apps/tools/heart.js',
    '/tools/measurements.js': 'apps/tools/measurements.js',
    '/tools/dipole.js': 'apps/tools/dipole.js',
    '/tools/magnetic-localize.js': 'apps/tools/magnetic-localize.js',
    '/shared/reading.js': 'shared/reading.js',
    '/shared/instrument-geometry.js': 'shared/instrument-geometry.js',
    '/games/': 'apps/games/index.html',
    '/planner/live-worklet.js': 'apps/planner/live-worklet.js',
    '/games/tetris/': 'apps/games/tetris.html',
    '/games/projections/': 'apps/games/tetris.html',
    '/games/projections.js': 'apps/games/projections.js',
    '/games/tetris.css': 'apps/games/tetris.css',
    '/games/tetris-engine.js': 'apps/games/tetris-engine.js',
    '/games/tetris.js': 'apps/games/tetris.js',
    '/games/chance/': 'apps/games/chance.html',
    '/games/dice.js': 'apps/games/dice.js',
    '/games/dice-engine.js': 'apps/games/dice-engine.js',
    '/games/vendor/cannon-es.js': 'apps/games/vendor/cannon-es.js',
    '/games/dice.css': 'apps/games/dice.css',
    '/codes/': 'apps/codes/index.html',
    '/codes/codes.css': 'apps/codes/codes.css',
    '/codes/codes.js': 'apps/codes/codes.js',
    '/codes/card-motion.js': 'apps/codes/card-motion.js',
    '/codes/cards.js': 'apps/codes/cards.js',
    '/codes/engine.js': 'apps/codes/engine.js',
    '/codes/vendor/zxing.min.js': 'apps/codes/vendor/zxing.min.js',
    '/codes/vendor/bwip-js.min.js': 'apps/codes/vendor/bwip-js.min.js',
    '/shared/backup.js': 'shared/backup.js',
    '/media/': 'apps/media/index.html',
    '/media/media.css': 'apps/media/media.css',
    '/media/media.js': 'apps/media/media.js',
    '/media/colors.js': 'apps/media/colors.js',
    '/media/presets.js': 'apps/media/presets.js',
    '/media/grading.js': 'apps/media/grading.js',
    '/media/timeline/transport.js': 'apps/media/timeline/transport.js',
    '/media/timeline/filmstrip.js': 'apps/media/timeline/filmstrip.js',
    '/media/timeline/audio-effects.js': 'apps/media/timeline/audio-effects.js',
    '/media/timeline/edits.js': 'apps/media/timeline/edits.js',
    '/media/timeline/importer.js': 'apps/media/timeline/importer.js',
    '/media/timeline/editor.js': 'apps/media/timeline/editor.js',
    '/media/timeline.js': 'apps/media/timeline.js',
    '/media/waveform.js': 'apps/media/waveform.js',
    '/media/audio-preview.js': 'apps/media/audio-preview.js',
    '/media/audio-worklet.js': 'apps/media/audio-worklet.js',
    '/media/subtitles.js': 'apps/media/subtitles.js',
    '/media/capture.js': 'apps/media/capture.js',
    '/media/source.js': 'apps/media/source.js',
    '/media/spool.js': 'apps/media/spool.js',
    '/planner/': 'apps/planner/index.html',
    '/planner/tasks/': 'apps/planner/planner.html',
    '/planner/projects/': 'apps/planner/planner.html',
    '/planner/calendar/': 'apps/planner/planner.html',
    '/planner/planner-controls.js': 'apps/planner/planner-controls.js',
    '/planner/planner-editors.js': 'apps/planner/planner-editors.js',
    '/planner/planner-task-view.js': 'apps/planner/planner-task-view.js',
    '/planner/planner-project-view.js': 'apps/planner/planner-project-view.js',
    '/planner/planner-records.js': 'apps/planner/planner-records.js',
    '/planner/planner-calendar.js': 'apps/planner/planner-calendar.js',
    '/planner/planner.js': 'apps/planner/planner.js',
    '/planner/planner.css': 'apps/planner/planner.css',
    '/planner/edit/': 'apps/planner/edit.html',
    '/planner/settings/': 'apps/planner/settings.html',
    '/planner/notes.js': 'apps/planner/notes.js',
    '/planner/notes.css': 'apps/planner/notes.css',
    '/planner/recording-store.js': 'apps/planner/recording-store.js',
    '/planner/offline.js': 'apps/planner/offline.js',
    '/planner/history.js': 'apps/planner/history.js',
    '/planner/media.js': 'apps/planner/media.js',
    '/planner/audio.js': 'apps/planner/audio.js',
    '/planner/writing.js': 'apps/planner/writing.js',
    '/planner/blocks.js': 'apps/planner/blocks.js',
    '/planner/reminder-editor.js': 'apps/planner/reminder-editor.js',
    '/planner/reminders/': 'apps/planner/reminders.html',
    '/planner/search/': 'apps/planner/search.html',
    '/planner/folders/': 'apps/planner/folders.html',
 }
ANDROID_ONLY={
    '/nfc/': 'apps/nfc/index.html',
    '/nfc/nfc.js': 'apps/nfc/nfc.js',
    '/nfc/nfc.css': 'apps/nfc/nfc.css',
 }
ALIASES=frozenset(("/app.js","/apps/index.js","/style.css","/sw.js"))
STATIC_CACHE=(
    '/shared/icons/icon-192.png',
    '/shared/icons/icon-512.png',
    '/shared/fonts/syne-mono-400.ttf',
    '/shared/fonts/press-start-2p-400.ttf',
    '/shared/fonts/pixelify-sans-400.ttf',
 )
def public(root,android=False):
    """Map admitted HTTP paths to source files under root, including native assets only for Android."""
    return {url:root/file for url,file in (WEB|ANDROID_ONLY if android else WEB).items()}

def pages(android=False):
    """Return the admitted HTML routes in registration order for the selected platform."""
    return tuple(url for url,file in (WEB|ANDROID_ONLY if android else WEB).items() if file.endswith(".html"))

def cache_assets():
    """Return canonical public offline assets, excluding legacy aliases."""
    return tuple(url for url in WEB if url not in ALIASES)+STATIC_CACHE

# One launcher catalog; Android-only NFC is absent from the standalone PWA.
# Everyday work and reading, code/tag utilities, device utilities, then games.
LAUNCHER=(
    ("/planner/","Planner","Planner","file-lines"),
    ("/rss/","RSS","RSS","rss"),
    ("/media/","Media","Media","file-pen"),
    ("/codes/","Codes","Codici","qrcode"),
    ("/nfc/","NFC","NFC","nfc"),
    ("/tools/","Tools","Strumenti","compass"),
    ("/device/","Device","Device","mobile-screen"),
    ("/games/","Games","Giochi","gamepad"),
)
# Display names are shared by native launcher, web headers and preferences.
APP_NAMES={row[0].strip("/"):row[1:3] for row in LAUNCHER}
APP_NAMES.update({"launcher":("mnml","mnml"),"settings":("Settings","Impostazioni"),
                  "points":("Points","Punti"),"chance":("Chance","Chance"),"tetris":("Tetris","Tetris")})

LEGACY_APP_IDS={"monitor":"device","instruments":"tools","notes":"planner","media-studio":"media"}
LEGACY_ASSETS={"/monitor/monitor.js":"/device/device.js","/monitor/monitor.css":"/device/device.css",
               "/instruments/instruments.js":"/tools/tools.js","/media-studio/media-studio.js":"/media/media.js",
               "/media-studio/media-studio.css":"/media/media.css","/games/dice/":"/games/chance/","/games/dice":"/games/chance/"}

def canonical_path(path):
    """Translate a legacy application or asset path to its canonical route without rewriting unrelated paths."""
    if path in LEGACY_ASSETS:return LEGACY_ASSETS[path]
    for old,new in LEGACY_APP_IDS.items():
        for prefix in ("/","/api/"):
            base=prefix+old
            if path==base or path.startswith(base+"/"):return prefix+new+path[len(base):]
    return path

def legacy_pages(android=False):
    """Enumerate old page addresses retained for compatibility with the selected platform."""
    result=[]
    for path in pages(android):
        for old,new in LEGACY_APP_IDS.items():
            if path.startswith("/"+new+"/"):result.append("/"+old+path[len(new)+1:])
    result.append("/games/dice/")
    return tuple(result)

def offline_aliases():
    """Map supported legacy and slashless routes to their canonical cached assets."""
    result={path.rstrip("/"):path for path in pages() if path != "/"}
    result.update({"/apps":"/","/apps/":"/","/apps/index.html":"/","/index.html":"/"})
    for path in WEB:
        for old,new in LEGACY_APP_IDS.items():
            if path.startswith("/"+new+"/"):
                legacy="/"+old+path[len(new)+1:]
                if canonical_path(legacy)==path:result[legacy]=path
                if path.endswith("/"):result[legacy.rstrip("/")]=path
    result.update({k:v for k,v in LEGACY_ASSETS.items() if v in WEB})
    return result
