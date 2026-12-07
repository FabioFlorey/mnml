{# Reusable RSS feed editor markup; RSS feed editor bindings own validation and persistence. -#}
<dialog id="feed-dialog" aria-labelledby="form-title"><div class="app-dialog-head"><h2 id="form-title">Add feed</h2><button type="button" id="cancel" data-fa="xmark" data-fa-label="Cancel">Cancel</button></div>
<form id="feed-form">
<p id="feed-location" class="rss-empty"></p>
<label>URL<input aria-label="Website, channel or feed URL" id="feed-url" type="text" inputmode="url" pattern="[Hh][Tt][Tt][Pp][Ss]?://\S+" value="https://" placeholder="https://…" required maxlength="2048"></label>
<div id="discovery-choice" hidden><label>Available feeds<select id="discovered-feeds"></select></label></div>
<div id="generated-preview" hidden><p id="generated-summary" class="rss-empty"></p><ol id="generated-articles"></ol></div>
<div class="rss-source-actions action-group"><button type="button" id="review-source" data-fa="arrows-rotate" data-fa-label="Review feed source" hidden>Review feed source</button><button type="button" id="render-source" data-fa="code" data-fa-label="Render JavaScript" hidden>Render JavaScript</button></div>
<label id="feed-name-row">Name<input id="feed-name" maxlength="160" placeholder="Automatic" autocomplete="off"></label>
<label id="feed-destination-row" hidden>Move to<select id="feed-destination"></select></label>
<p id="feed-status" role="status" class="rss-empty"></p>
<div class="rss-actions action-group"><button type="submit" id="save-feed" data-fa="check" data-fa-label="Save feed">Save</button></div>
</form></dialog>
