"use strict";
/** Translate interface labels and supply bilingual examples without changing document content. */
const PeaLanguage=(()=>{
 const key="mnml-language";
 let language="en";
 const ephemeral=typeof document!=="undefined"&&document.documentElement.hasAttribute("data-ephemeral");
 if(ephemeral)language=navigator.language?.toLowerCase().startsWith("it")?"it":"en";
 else try{language=localStorage.getItem(key)==="it"?"it":"en";}catch{}
 const dictionary=Object.create(null);
 // BEGIN GENERATED APP NAMES
 const appNames={"planner":["Planner","Planner"],"rss":["RSS","RSS"],"media":["Media","Media"],"codes":["Codes","Codici"],"nfc":["NFC","NFC"],"tools":["Tools","Strumenti"],"device":["Device","Device"],"games":["Games","Giochi"],"launcher":["mnml","mnml"],"settings":["Settings","Impostazioni"],"points":["Points","Punti"],"chance":["Chance","Chance"],"tetris":["Tetris","Tetris"]};
 // END GENERATED APP NAMES
 function appName(id){return appNames[id]?.[language==="it"?1:0]||id;}
 function add(lines){for(const line of lines.trim().split("\n")){const i=line.indexOf("|");if(i>0)dictionary[line.slice(0,i)]=line.slice(i+1);}}
 function t(value){return language==="it"&&typeof value==="string"&&Object.hasOwn(dictionary,value)?dictionary[value]:value;}
 function applyStatic(){
  document.documentElement.lang=language;
  for(const node of document.querySelectorAll("[data-app-name]")){
   const name=appName(node.dataset.appName);
   node.textContent=(node.dataset.appNameStyle==="lower"?name.toLocaleLowerCase(language):name)+(node.dataset.appSection?" · "+t(node.dataset.appSection):"");
   node.dataset.noTranslate="";
  }
  if(language!=="it")return;
  const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
  for(let n=walker.nextNode();n;n=walker.nextNode()){
   if(n.parentElement?.closest("script,style,svg,textarea,[contenteditable],[data-no-translate]"))continue;
   const source=n.nodeValue.trim(),translated=t(source);
   if(source&&translated!==source){
    const option=n.parentElement.closest("option");
    if(option&&!option.hasAttribute("value"))option.value=option.value;
    n.nodeValue=n.nodeValue.replace(source,translated);
   }
  }
  for(const node of document.querySelectorAll("[aria-label],[title],[placeholder],[alt]")){
   for(const attr of ["aria-label","title","placeholder","alt"])if(node.hasAttribute(attr))node.setAttribute(attr,t(node.getAttribute(attr)));
  }
 }
 function select(value){
  if(!["en","it"].includes(value)||value===language)return;
  if(ephemeral)return;
  localStorage.setItem(key,value);location.reload();
 }
 /** Supply paired local phrases to the optional speech classifier without exposing mutable settings. */
 function languageExamples(){return Object.entries(dictionary);}
 return {add,t,appName,applyStatic,select,languageExamples,current:()=>language,locale:()=>language==="it"?"it-IT":"en-GB"};
})();
const tr=value=>PeaLanguage.t(value);
PeaLanguage.add(`
Apps|App
Applications|Applicazioni
Open app|Apri app
Back to apps|Torna alle app
All apps|Tutte le app
Settings|Impostazioni
settings|impostazioni
Appearance|Aspetto
Language|Lingua
Base themes|Temi di base
More base themes|Altri temi
apps|app
Apply the previewed base theme.|Applica il tema di base visualizzato.
Save the image, visibility and selected apps together.|Salva insieme immagine, visibilità e app selezionate.
Save the background and accent colors together.|Salva insieme sfondo e colore di risalto.
Unable to save appearance.|Impossibile salvare l’aspetto.
Unable to save language.|Impossibile salvare la lingua.
Choose which color to edit in this draft.|Scegli il colore da modificare nella bozza.
Apply this theme immediately. Your custom colors and wallpaper remain saved.|Applica subito il tema. I colori personalizzati e lo sfondo restano salvati.
Select or clear every app in this draft.|Seleziona o deseleziona tutte le app nella bozza.
Remove the image from this draft. Apply to save the change.|Rimuovi l’immagine dalla bozza. Applica per salvare.
Select a local image for the wallpaper.|Scegli un’immagine locale per lo sfondo.
Restore Dark and remove the saved custom colors, base theme and wallpaper.|Ripristina Scuro e rimuovi i colori personalizzati, il tema di base e lo sfondo salvati.
Edit background and accent colors together, then apply.|Modifica insieme sfondo e colore di risalto, poi applica.
Compare the additional base themes before applying one.|Confronta gli altri temi di base prima di applicarne uno.
Preview this base theme before applying it.|Visualizza l’anteprima del tema prima di applicarlo.
Choose an image, visibility and the apps that show it.|Scegli un’immagine, la visibilità e le app in cui mostrarla.
Choose a base theme or edit your custom colors.|Scegli un tema di base o modifica i colori personalizzati.
Choose the language used throughout mnml.|Scegli la lingua utilizzata in mnml.
Reset to Dark and remove custom colors, saved base theme and wallpaper?|Ripristinare Scuro e rimuovere i colori personalizzati, il tema di base salvato e lo sfondo?
Reset appearance|Ripristina aspetto
Apply this base theme without changing your custom colors or wallpaper.|Applica questo tema di base senza modificare i colori personalizzati o lo sfondo.
Wallpaper is saved but inactive. Select Custom to show it.|Lo sfondo è salvato ma inattivo. Seleziona Personalizzato per mostrarlo.
Wallpaper is active in selected apps.|Lo sfondo è attivo nelle app selezionate.
No apps selected.|Nessuna app selezionata.
No wallpaper|Nessuno sfondo
Themes|Temi
Theme|Tema
Theme preview|Anteprima tema
Light|Chiaro
LIGHT|CHIARO
Dark|Scuro
Monochrome|Monocromatico
Switch theme|Cambia tema
Switch to light theme|Passa al tema chiaro
Switch to dark theme|Passa al tema scuro
Switch to monochrome theme|Passa al tema monocromatico
Switch to custom theme|Passa al tema personalizzato
Custom|Personalizzato
Custom themes|Temi personalizzati
Custom theme|Tema personalizzato
Create custom theme|Crea tema personalizzato
Edit custom theme|Modifica tema personalizzato
Remove custom theme|Rimuovi tema personalizzato
Apply custom theme|Applica tema personalizzato
Apply theme|Applica tema
Apply as your Custom theme. You can edit its colors afterward.|Applica come tema personalizzato. Potrai modificarne i colori.
No custom theme|Nessun tema personalizzato
Manual palette|Palette manuale
Manual|Manuale
Wallpaper|Sfondo
Wallpaper is part of Custom. Images stay on this device.|Lo sfondo fa parte del tema personalizzato. Le immagini restano sul dispositivo.
Wallpaper preview|Anteprima sfondo
Add wallpaper|Aggiungi sfondo
Edit wallpaper|Modifica sfondo
Remove wallpaper|Rimuovi sfondo
Apply wallpaper|Applica sfondo
Saved wallpaper|Sfondo salvato
Visibility|Visibilità
Show on|Mostra in
Show wallpaper on|Mostra sfondo in
Select all|Seleziona tutto
Clear all|Deseleziona tutto
Accent|Accento
Background|Sfondo
Edit color|Modifica colore
Hex color|Colore esadecimale
Red|Rosso
Green|Verde
Blue|Blu
Choose image|Scegli immagine
Cancel|Annulla
Close|Chiudi
Close menu|Chiudi menu
Close options|Chiudi opzioni
Done|Fatto
Confirm|Conferma
Apply|Applica
Save|Salva
Save PNG|Salva PNG
Delete|Elimina
DELETE|ELIMINA
Remove|Rimuovi
Edit|Modifica
EDIT|MODIFICA
Rename|Rinomina
RENAME|RINOMINA
Back|Indietro
Start|Avvia
Stop|Ferma
Pause|Pausa
Play|Riproduci
Next|Successivo
Previous|Precedente
Ready|Pronto
Clear|Cancella
Clear content|Cancella contenuto
New|Nuovo
Add|Aggiungi
Name|Nome
Title|Titolo
Content|Contenuto
Text|Testo
File|File
Image|Immagine
Images|Immagini
Videos|Video
Audios|Audio
Search|Cerca
Search cards|Cerca tessere
Search articles, sources and content|Cerca articoli, fonti e contenuti
Folder|Cartella
Folders|Cartelle
All folders|Tutte le cartelle
New folder|Nuova cartella
Add folder|Aggiungi cartella
Folder name|Nome cartella
Events|Eventi
Arrows move the crop. Control plus arrows resizes it. Shift increases the step to ten pixels.|Le frecce spostano il ritaglio. Ctrl e frecce lo ridimensionano. Maiusc aumenta il passo a dieci pixel.
Left and right move, up rotates, down lowers, Space drops and C holds.|Sinistra e destra spostano, su ruota, giù abbassa, Spazio fa cadere e C mette da parte.
Retry|Riprova
Cached results|Risultati in cache
Unable to load notes.|Impossibile caricare le note.
Unable to open note.|Impossibile aprire la nota.
Copy saved. Newer edits are still unsaved.|Copia salvata. Le modifiche successive non sono ancora salvate.
Rename folder|Rinomina cartella
Delete folder|Elimina cartella
Folder actions|Azioni cartella
Categories|Categorie
Category|Categoria
Subcategories|Sottocartelle
Category actions|Azioni categoria
Parent folder|Cartella superiore
Move to|Sposta in
Unfiled|Senza cartella
Uncategorized|Senza categoria
Options|Opzioni
Format|Formato
Low|Basso
Medium|Medio
High|Alto
Normal|Normale
Fast|Veloce
Slow|Lento
Large|Grande
Small|Piccolo
Extra large|Molto grande
Import|Importa
Export|Esporta
Restore|Ripristina
Restore backup|Ripristina backup
Export backup|Esporta backup
Backup and restore|Backup e ripristino
Data|Dati
Copy|Copia
Copy content|Copia contenuto
Copy result|Copia risultato
Copy link|Copia link
Copied.|Copiato.
Undo|Annulla modifica
Redo|Ripeti
Reset|Ripristina
Refresh|Aggiorna
Refresh feeds|Aggiorna feed
Refresh feed|Aggiorna feed
REFRESH|AGGIORNA
↻ REFRESH|↻ AGGIORNA
History|Cronologia
More|Altro
MORE|ALTRO
Open|Apri
Open original|Apri originale
Enable notifications|Attiva notifiche
Test notification|Notifica di prova
Notification settings|Impostazioni notifiche
Connecting…|Connessione…
Unavailable|Non disponibile
Unknown|Sconosciuto
Loading…|Caricamento…
No results|Nessun risultato
No results.|Nessun risultato.
Overview|Panoramica
Android sensor|Sensore Android
Vendor-specific|Specifico del produttore
Derived / fused|Derivato / fusione
Physical measurement|Misura fisica
Sensor class|Classe del sensore
Maximum nominal rate|Frequenza nominale massima
Observed rate|Frequenza effettiva
now|ora
Security|Sicurezza
Operating system|Sistema operativo
Hardware|Hardware
Unable to save preference.|Impossibile salvare la preferenza.
Start or pause Internet latency probes. Probes contact the displayed Cloudflare target only while the latency view is active.|Avvia o sospendi le misure della latenza Internet. Le misure contattano il server Cloudflare indicato solo mentre la vista Latenza è attiva.
Inspect the supporting measurements and technical information.|Consulta le misure complementari e le informazioni tecniche.
Review recent changes in network connection.|Consulta i cambi recenti della connessione di rete.
Measure Internet round-trip time when enabled.|Misura il tempo di andata e ritorno su Internet quando attivato.
Show the current connection and network addresses.|Mostra la connessione attuale e gli indirizzi di rete.
Inspect the device hardware, operating system and security information.|Consulta hardware, sistema operativo e informazioni di sicurezza del dispositivo.
Inspect current connection information and live latency.|Consulta le informazioni sulla connessione attuale e la latenza in tempo reale.
Inspect current CPU cluster frequencies and recent history.|Consulta le frequenze attuali dei gruppi CPU e la cronologia recente.
Inspect used, available and reserved filesystem capacity.|Consulta lo spazio utilizzato, disponibile e riservato del file system.
Inspect RAM usage, recent history and swap.|Consulta l’utilizzo della RAM, la cronologia recente e lo swap.
Inspect battery level and charging measurements.|Consulta il livello della batteria e le misure di ricarica.
Show the device identity and key readings.|Mostra l’identità del dispositivo e le letture principali.
Clear all temporary RAM, CPU, latency and connection history for this session.|Cancella tutta la cronologia temporanea di RAM, CPU, latenza e connessione della sessione.
Clear all temporary device history?|Cancellare tutta la cronologia temporanea del dispositivo?
No connection changes|Nessun cambio di connessione
changes|cambi
change|cambio
Clear history|Cancella cronologia
Storage capacity|Capacità di archiviazione
Latency details|Dettagli latenza
CPU details|Dettagli CPU
Storage details|Dettagli archiviazione
Memory details|Dettagli memoria
Battery details|Dettagli batteria
Latency|Latenza
Battery|Batteria
Battery level|Livello batteria
BATTERY|BATTERIA
RAM used|RAM utilizzata
RAM USED|RAM UTILIZZATA
Disk used|Spazio utilizzato
DISK USED|SPAZIO UTILIZZATO
Memory|Memoria
Storage|Archiviazione
Connection|Connessione
System|Sistema
Sections|Sezioni
Clear connection history|Cancella cronologia connessioni
CLEAR HISTORY|CANCELLA CRONOLOGIA
PAUSE|PAUSA
Pause ping|Sospendi ping
Internet latency|Latenza Internet
Connection changes|Cambi di connessione
Close explanation|Chiudi spiegazione
Live CPU cluster frequencies|Frequenze dei cluster CPU in tempo reale
Live RAM usage|Utilizzo RAM in tempo reale
Recent ping round-trip times|Tempi di risposta ping recenti
Tools|Strumenti
instruments|strumenti
All instruments|Tutti gli strumenti
Sensors|Sensori
Permission|Autorizzazione
Allow physical activity|Consenti attività fisica
Allow step readings|Consenti conteggio passi
Close sensor|Chiudi sensore
Pause sensors|Sospendi sensori
Recent sensor samples|Campioni recenti del sensore
Instrument visualization|Visualizzazione strumento
Calibrate|Calibra
Calibrate sound level|Calibra livello sonoro
Set reference|Imposta riferimento
Zero|Azzera
Definition|Definizione
Purpose|Scopo
Interpretation|Interpretazione
Status|Stato
Level|Livello
Temperature|Temperatura
Voltage|Tensione
Current|Corrente
Average current|Corrente media
Charge remaining|Carica residua
Health status|Stato batteria
Power source|Alimentazione
Charge cycles|Cicli di carica
Used %|Utilizzo %
Total RAM|RAM totale
Used (estimate)|Utilizzata (stima)
Available|Disponibile
Swap total|Swap totale
Swap used|Swap utilizzata
Swap used %|Swap utilizzata %
Data filesystem capacity|Capacità filesystem dati
Used|Utilizzato
Reserved|Riservato
Logical cores|Core logici
Architecture|Architettura
Interface|Interfaccia
Frequency|Frequenza
Channel|Canale
Wi-Fi link speed|Velocità collegamento Wi-Fi
Wi-Fi signal|Segnale Wi-Fi
Battery status|Stato batteria
CPU cores|Core CPU
Uptime|Tempo di attività
Manufacturer|Produttore
Device|Dispositivo
API level|Livello API
Security patch|Patch di sicurezza
Locked|Bloccato
Unlocked|Sbloccato
Not charging|Non in carica
Charging|In carica
Discharging|In scarica
Full|Carica completa
Good|Buono
Unplugged|Scollegato
Probe status|Stato sonda
Probe target|Destinazione sonda
RAM history|Cronologia RAM
Shows up to 15 minutes of live samples while this view is open. Samples are discarded when you leave.|Mostra fino a 15 minuti di campioni in tempo reale mentre questa vista è aperta. I campioni vengono eliminati all’uscita.
Shows up to 15 minutes of live frequency samples while this view is open. Samples are discarded when you leave.|Mostra fino a 15 minuti di campioni di frequenza in tempo reale mentre questa vista è aperta. I campioni vengono eliminati all’uscita.
Shows up to 15 minutes of live probes while this view is open. Samples are discarded when you leave or pause.|Mostra fino a 15 minuti di misure in tempo reale mentre questa vista è aperta. I campioni vengono eliminati all’uscita o alla pausa.
CPU history|Cronologia CPU
CPU clusters|Cluster CPU
Ping history|Cronologia ping
Device model|Modello dispositivo
Platform|Piattaforma
Update status|Stato aggiornamento
Average RTT|RTT medio
Median (p50)|Mediana (p50)
Minimum|Minimo
Maximum|Massimo
Packet loss|Perdita pacchetti
Replies / probes|Risposte / sonde
Above chart scale|Oltre scala grafico
Live|In diretta
Stale|Non aggiornato
Compass|Bussola
Magnetic field|Campo magnetico
Magnetometer|Magnetometro
Orientation|Orientamento
Altimeter|Altimetro
Motion|Movimento
Environment|Ambiente
Activity|Attività
Sound|Suono
Spectrum|Spettro
Vibration|Vibrazione
Acceleration|Accelerazione
Accelerometer|Accelerometro
Gyroscope|Giroscopio
Gravity|Gravità
Linear acceleration|Accelerazione lineare
Pressure|Pressione
Proximity|Prossimità
Rotation|Rotazione
Rotation rate|Velocità di rotazione
Game rotation|Rotazione per giochi
Geomagnetic rotation|Rotazione geomagnetica
Steps|Passi
Step detector|Rilevatore passi
Advanced|Avanzato
Accuracy|Precisione
Heading|Direzione
Altitude|Altitudine
Speed|Velocità
Distance|Distanza
Humidity|Umidità
Ambient temperature|Temperatura ambiente
Relative humidity|Umidità relativa
Illuminance|Illuminamento
Reference|Riferimento
Peak|Picco
Vertical speed|Velocità verticale
Cadence|Cadenza
Satellite|Satellite
Satellites|Satelliti
Latitude|Latitudine
Longitude|Longitudine
`);
PeaLanguage.add(`
Notes|Note
notes|note
Back to notes|Torna alle note
All notes|Tutte le note
+ Note|+ Nota
+ Reminder|+ Promemoria
New note|Nuova nota
New reminder|Nuovo promemoria
Add block|Aggiungi blocco
＋ Block|＋ Blocco
Page|Pagina
Page actions|Azioni pagina
Page blocks|Blocchi pagina
Page information|Informazioni pagina
Adjacent notes|Note adiacenti
More notes|Altre note
Navigation|Navigazione
Insert and edit|Inserisci e modifica
Text formatting|Formattazione testo
Bold|Grassetto
Italic|Corsivo
Strikethrough|Barrato
Focus mode|Modalità concentrazione
Exit focus|Esci dalla concentrazione
Pin|Fissa
PIN|FISSA
Unpin|Sblocca
Pinned|Fissate
Pinned note|Nota fissata
Pinned notes|Note fissate
Unfiled notes|Note senza cartella
Duplicate|Duplica
Delete permanently|Elimina definitivamente
Tags|Tag
Templates|Modelli
Save as template|Salva come modello
Save as copy|Salva come copia
SAVE AS COPY|SALVA COME COPIA
Retry sync|Riprova sincronizzazione
RETRY SYNC|RIPROVA SINCRONIZZAZIONE
Title (optional)|Titolo (facoltativo)
Optional title|Titolo facoltativo
Comma separated|Separati da virgola
Title, text or tags|Titolo, testo o tag
Sort|Ordina
Sort notes|Ordina note
Oldest|Meno recenti
Newest|Più recenti
Recently edited|Modificate di recente
Organize|Organizza
Text size|Dimensione testo
Note data|Dati note
Manage note data|Gestisci dati note
Recording|Registrazione
Recording duration (s)|Durata registrazione (s)
Recording size (MiB)|Dimensione registrazione (MiB)
Reminders|Promemoria
Reminder|Promemoria
Reminder title|Titolo promemoria
Description (optional)|Descrizione (facoltativa)
Precise alarms|Sveglie precise
Save reminder|Salva promemoria
No date|Nessuna data
Disabled|Disattivato
Daily|Ogni giorno
Weekly|Ogni settimana
Monthly|Ogni mese
Selected weekdays|Giorni selezionati
Custom interval|Intervallo personalizzato
Previous month|Mese precedente
Next month|Mese successivo
Hour (24h)|Ora (24h)
Minute|Minuto
Repeat|Ripeti
Does not repeat|Non ripetere
Every day|Ogni giorno
Every week|Ogni settimana
Every month|Ogni mese
Repeat every (minutes)|Ripeti ogni (minuti)
Ends|Termina
Never|Mai
On a date|In una data
After occurrences|Dopo un numero di ripetizioni
End date|Data finale
Occurrences|Ripetizioni
Mon|Lun
Tue|Mar
Wed|Mer
Thu|Gio
Fri|Ven
Sat|Sab
Sun|Dom
Paste image|Incolla immagine
Block actions and drag|Azioni e trascinamento blocco
Delete block|Elimina blocco
Collapse toggle|Comprimi sezione
Expand toggle|Espandi sezione
Load linked image|Carica immagine collegata
Flip card|Gira carta
Play video|Riproduci video
Play recording|Riproduci registrazione
Pause playback|Sospendi riproduzione
Stop playback|Ferma riproduzione
Playback unavailable|Riproduzione non disponibile
Delete voice note|Elimina nota vocale
Transcribe audio|Trascrivi audio
Cancel transcription|Annulla trascrizione
Stop transcription|Ferma trascrizione
Transcribing locally…|Trascrizione locale…
Transcript added below|Trascrizione aggiunta sotto
No speech detected|Nessun parlato rilevato
Transcription cancelled|Trascrizione annullata
Transcription failed|Trascrizione non riuscita
Finishing transcript…|Completamento trascrizione…
Microphone permission required|Autorizzazione microfono necessaria
Recording cancelled|Registrazione annullata
Recording interrupted|Registrazione interrotta
Record again|Registra di nuovo
No recording saved|Nessuna registrazione salvata
Review or save|Controlla o salva
Recording…|Registrazione…
Listening…|Ascolto…
Dictate|Detta
Stop dictation|Ferma dettatura
Dictated text|Testo dettato
Stop and insert|Termina e inserisci
Insert text|Inserisci testo
Cancel dictation|Annulla dettatura
Dictation interrupted|Dettatura interrotta
Another transcription is running|È già in corso una trascrizione
Microphone permission denied|Autorizzazione microfono negata
Microphone unavailable|Microfono non disponibile
Text too long for this field|Testo troppo lungo per questo campo
Speak to insert text on this device. No audio is saved.|Parla per inserire il testo su questo dispositivo. L’audio non viene salvato.
Recovered unsaved recording|Registrazione non salvata recuperata
Recording recovery unavailable|Recupero registrazione non disponibile
RSS views|Viste RSS
Move blocks|Sposta blocchi
Turn into|Converti in
Web URL (empty removes link)|URL web (vuoto rimuove il link)
Invalid link URL|URL del link non valido
Inline link|Link nel testo
Bookmark card|Scheda link
Paste text|Incolla testo
Match destination|Adatta alla destinazione
Keep source formatting|Mantieni formattazione originale
Selection too large for safe undo. Delete in smaller groups.|Selezione troppo grande per annullare in sicurezza. Elimina gruppi più piccoli.
Permanently delete this note and its history? This cannot be undone.|Eliminare definitivamente questa nota e la cronologia? Impossibile annullare.
Save note|Salva nota
Saving note|Salvataggio nota
Save note — changes pending|Salva nota — modifiche in attesa
Save note — no changes|Salva nota — nessuna modifica
Save the note first using the circle.|Salva prima la nota usando il cerchio.
Tap the circle to save changes without leaving. A filled circle means there are changes. Local recovery keeps unsaved writing safe.|Tocca il cerchio per salvare senza uscire. Un cerchio pieno indica modifiche. Il recupero locale protegge il testo non salvato.
Start writing…|Inizia a scrivere…
Find block type|Cerca tipo di blocco
More block types|Altri tipi di blocco
Select blocks|Seleziona blocchi
Duplicate block|Duplica blocco
Duplicate blocks|Duplica blocchi
Selected blocks|Blocchi selezionati
selected|selezionati
Indent|Aumenta rientro
Outdent|Riduci rientro
Dismiss keyboard|Chiudi tastiera
Insert web link|Inserisci link web
More selection actions|Altre azioni selezione
Select entire note|Seleziona tutta la nota
Copy selection|Copia selezione
Cut selection|Taglia selezione
Delete selection|Elimina selezione
Delete selected blocks|Elimina blocchi selezionati
Move / Turn into|Sposta / Converti
Clear selection|Annulla selezione
Remove recordings individually.|Rimuovi le registrazioni singolarmente.
Recordings, reminders and subpages need individual actions.|Registrazioni, promemoria e sottopagine richiedono azioni individuali.
Clipboard unavailable|Appunti non disponibili
Plain text|Testo semplice
Paste URL|Incolla URL
Media preview|Anteprima multimediale
Transcribe speech locally while recording.|Trascrivi la voce localmente durante la registrazione.
Enable or disable this reminder without deleting it.|Attiva o disattiva il promemoria senza eliminarlo.
Choose the local time of day in 24-hour format.|Scegli l'ora locale nel formato 24 ore.
note|nota
reminder|promemoria
reminders|promemoria
Sample note text|Testo di esempio della nota
Recording size|Dimensione registrazione
Repeat interval|Intervallo di ripetizione
Date|Data
Time|Ora
Discard changes?|Scartare le modifiche?
Notification diagnostics|Diagnostica notifiche
Hold for contextual actions|Tieni premuto per le azioni contestuali
Browse all saved notes.|Sfoglia tutte le note salvate.
Browse notes by folder or tag.|Sfoglia le note per cartella o tag.
Find notes by title, text or tags.|Cerca note per titolo, testo o tag.
Review upcoming, overdue and completed reminders.|Consulta i promemoria in arrivo, scaduti e completati.
Change editor preferences and manage backups.|Modifica le preferenze dell'editor e gestisci i backup.
Show only pinned notes.|Mostra solo le note fissate.
Show notes that do not belong to a folder.|Mostra le note senza cartella.
Create a note with a scheduled reminder.|Crea una nota con un promemoria programmato.
Open a new note in the current folder.|Apri una nuova nota nella cartella corrente.
Return to Folders.|Torna alle cartelle.
Choose the ordering of notes.|Scegli l'ordinamento delle note.
Create a folder for organizing notes.|Crea una cartella per organizzare le note.
Load the next group of notes.|Carica il gruppo successivo di note.
Show notification testing controls.|Mostra i controlli per provare le notifiche.
Request a test notification without changing reminders.|Richiedi una notifica di prova senza modificare i promemoria.
Export Notes, Points and saved measurements.|Esporta Note, Punti e misurazioni salvate.
Restore Notes and, if included, Points and saved measurements after confirmation.|Ripristina Note e, se inclusi, Punti e misurazioni dopo conferma.
Return to the originating notes view.|Torna alla vista di origine delle note.
Open commands and information for this note.|Apri comandi e informazioni della nota.
Insert a new block in this note.|Inserisci un nuovo blocco nella nota.
Focus mode / Exit focus|Modalità concentrazione / Esci
Hide or restore editor chrome.|Nascondi o ripristina i controlli dell'editor.
Pin / Unpin|Fissa / Rimuovi fissaggio
Keep this note in the pinned collection or remove its pin.|Fissa la nota o rimuovila dalle note fissate.
Create a separate copy of the note.|Crea una copia separata della nota.
Inspect earlier saved versions of this note.|Consulta le versioni salvate precedenti.
Save the current note as a reusable template.|Salva la nota corrente come modello riutilizzabile.
Undo the last document edit.|Annulla l'ultima modifica al documento.
Redo an undone document edit.|Ripeti una modifica annullata.
Insert an image from a local file.|Inserisci un'immagine da un file locale.
Insert an image from the clipboard.|Inserisci un'immagine dagli appunti.
Find text in this note and optionally replace it.|Cerca testo nella nota e, se necessario, sostituiscilo.
Find another note to link.|Cerca un'altra nota da collegare.
Delete this note permanently after confirmation.|Elimina definitivamente la nota dopo conferma.
Limit the duration or size of browser voice recordings.|Limita la durata o dimensione delle registrazioni vocali nel browser.
Change the text size in the note editor.|Modifica la dimensione del testo nell'editor delle note.
Repeat after this elapsed duration, rather than at a fixed calendar time.|Ripeti dopo questo intervallo di tempo anziché a un'ora fissa.
Stop after this many occurrences.|Termina dopo questo numero di occorrenze.
Choose the local calendar date of the first occurrence.|Scegli la data locale della prima occorrenza.
Choose whether and how the reminder repeats.|Scegli se e come ripetere il promemoria.
Choose when a repeating reminder stops.|Scegli quando termina un promemoria ricorrente.
Choose the final calendar date of recurrence.|Scegli la data finale della ricorrenza.
Choose how long before the scheduled time to notify.|Scegli quanto prima dell'orario previsto inviare la notifica.
Insert a new block below the active block.|Inserisci un blocco sotto quello attivo.
Choose a different type for this block.|Scegli un altro tipo per questo blocco.
Toggle bold on the selected text.|Attiva o disattiva il grassetto sul testo selezionato.
Toggle italic on the selected text.|Attiva o disattiva il corsivo sul testo selezionato.
Toggle strikethrough on the selected text.|Attiva o disattiva il barrato sul testo selezionato.
Choose a background color for this block.|Scegli un colore di sfondo per il blocco.
Open actions for the active block.|Apri le azioni del blocco attivo.
Delete the active block after confirmation.|Elimina il blocco attivo dopo conferma.
Start or pause playback of this recording.|Avvia o metti in pausa la riproduzione della registrazione.
Stop playback and return to the beginning.|Interrompi la riproduzione e torna all'inizio.
Permanently remove this recording from the note and its history after confirmation.|Rimuovi definitivamente la registrazione dalla nota e dalla cronologia dopo conferma.
Transcribe audio / Cancel transcription|Trascrivi audio / Annulla trascrizione
Create a local transcript of this recording, or cancel the current transcription.|Crea una trascrizione locale della registrazione o annulla quella corrente.
Start recording after microphone permission is granted.|Avvia la registrazione dopo aver concesso il permesso per il microfono.
Finish recording and prepare a playback preview.|Termina la registrazione e prepara l'anteprima di riproduzione.
Save this recording and any transcript into the note.|Salva la registrazione e l'eventuale trascrizione nella nota.
While open|Da aperto
While closed|Da chiuso
Off|Disattivato
min|min
hour|ora
hours|ore
day|giorno
days|giorni
Delete unbookmarked after|Elimina non salvati dopo
Image cache|Cache immagini
Settings sections|Sezioni impostazioni
Previous preset|Valore precedente
Next preset|Valore successivo
Not saved|Non salvato
Choose when feeds refresh and which conditions apply.|Scegli quando aggiornare i feed e quali condizioni applicare.
Choose article appearance and reading behavior.|Scegli l'aspetto degli articoli e il comportamento di lettura.
Manage article retention and the local image cache.|Gestisci la conservazione degli articoli e la cache locale delle immagini.
Manage rules that hide, highlight or notify about articles.|Gestisci le regole per nascondere, evidenziare o notificare gli articoli.
Export, restore or transfer RSS data and subscriptions.|Esporta, ripristina o trasferisci dati RSS e iscrizioni.
Refresh interval while browsing RSS. Off disables automatic refresh while open.|Intervallo di aggiornamento durante la lettura RSS. Disattivato impedisce l'aggiornamento automatico da aperto.
Refresh when RSS is closed. Android background checks run no more often than every 15 minutes and may be delayed.|Aggiorna quando RSS è chiuso. I controlli Android in background avvengono al massimo ogni 15 minuti e possono subire ritardi.
Limit the number of unbookmarked articles retained per feed. Bookmarked articles are protected.|Limita gli articoli non salvati conservati per feed. Gli articoli nei preferiti sono protetti.
Remove older unbookmarked articles during refresh. Never disables the age limit.|Rimuovi gli articoli non salvati più vecchi durante l'aggiornamento. Mai disattiva il limite di età.
Maximum disk space for downloaded images. Zero disables the image cache.|Spazio massimo su disco per le immagini scaricate. Zero disattiva la cache.
Check quiet feeds less often, without going below the chosen interval.|Controlla meno spesso i feed inattivi, senza scendere sotto l'intervallo scelto.
Allow background refresh only on Wi-Fi.|Consenti l'aggiornamento in background solo tramite Wi-Fi.
Allow background refresh only while charging.|Consenti l'aggiornamento in background solo durante la carica.
Try to load the full article when opening it. Off uses the feed content until requested.|Prova a caricare l'articolo completo all'apertura. Disattivato usa il contenuto del feed finché non richiesto.
Show one entry when several feeds contain the same article URL.|Mostra una sola voce quando più feed contengono lo stesso URL.
Load remote article images and feed icons. Off reduces network use.|Carica immagini remote e icone dei feed. Disattivato riduce l'uso della rete.
This limit can delete older unbookmarked articles during refresh. Bookmarked articles are kept. Continue?|Questo limite può eliminare gli articoli non salvati più vecchi durante l'aggiornamento. I preferiti vengono conservati. Continuare?
Article title|Titolo articolo
Article summary|Riepilogo articolo
Show a wide image above the article title and summary.|Mostra un'immagine larga sopra il titolo e il riepilogo.
Show a smaller image beside the article title and summary.|Mostra un'immagine più piccola accanto al titolo e al riepilogo.
Rule actions|Azioni regola
Hold for rule actions|Tieni premuto per le azioni della regola
rule|regola
rules|regole
Background refresh on|Aggiornamento in background attivo
Background refresh off|Aggiornamento in background disattivato
Return to the parent folder without changing its articles or subscriptions.|Torna alla cartella superiore senza modificare articoli o iscrizioni.
Create a rule to hide, highlight or notify about matching articles.|Crea una regola per nascondere, evidenziare o notificare gli articoli corrispondenti.
Export subscriptions, articles, bookmarks, settings and rules to a backup file.|Esporta iscrizioni, articoli, preferiti, impostazioni e regole in un file di backup.
Choose a backup file to restore RSS data after confirmation.|Scegli un file di backup per ripristinare i dati RSS dopo la conferma.
Export the subscription list and folder structure as an OPML file.|Esporta l'elenco delle iscrizioni e la struttura delle cartelle in un file OPML.
Import subscriptions and folders from an OPML file.|Importa iscrizioni e cartelle da un file OPML.
Allow Android to show notifications for matching RSS rules.|Consenti ad Android di mostrare le notifiche per le regole RSS corrispondenti.
Show the previous group of articles in the current list.|Mostra il gruppo precedente di articoli nell'elenco corrente.
Load more articles or open the next group in the current list.|Carica altri articoli o apri il gruppo successivo nell'elenco corrente.
Save the subscription URL, name and selected folder.|Salva l'URL, il nome e la cartella selezionata dell'iscrizione.
Bookmark article / Remove bookmark|Salva nei preferiti / Rimuovi dai preferiti
Save this article for later in Bookmarks, or remove it from Bookmarks.|Salva l'articolo nei preferiti per leggerlo in seguito oppure rimuovilo dai preferiti.
Mark read / Mark unread|Segna letto / Segna non letto
Change whether this article is counted as unread and shown by the unread filter.|Cambia se l'articolo è conteggiato come non letto e mostrato dal filtro dei non letti.
Try to load the full article from its source without opening an external browser.|Prova a caricare l'articolo completo dalla fonte senza aprire un browser esterno.
Share article|Condividi articolo
Share the original article link using the system share menu.|Condividi il link originale dell'articolo tramite il menu di sistema.
Copy the original article URL to the clipboard.|Copia l'URL originale dell'articolo negli appunti.
Save to Notes|Salva in Note
Create a note containing the article title and original link.|Crea una nota con il titolo e il link originale dell'articolo.
Previous article|Articolo precedente
Open the preceding article in the originating reading list.|Apri l'articolo precedente nell'elenco di lettura di origine.
Next article|Articolo successivo
Open the following article in the originating reading list.|Apri l'articolo successivo nell'elenco di lettura di origine.
Play / Pause|Riproduci / Pausa
Start or pause playback of this media.|Avvia o metti in pausa la riproduzione di questo contenuto.
Stop playback and release the media source.|Interrompi la riproduzione e libera la risorsa multimediale.
Fullscreen|Schermo intero
Show the playing video in fullscreen.|Mostra il video in riproduzione a schermo intero.
Open this stream in the native media player.|Apri questo flusso nel lettore multimediale nativo.
Widevine|Widevine
Enter an HTTPS license URL to play a protected stream.|Inserisci l'URL HTTPS della licenza per riprodurre un flusso protetto.
Save this filter rule with its selected scope, match and action.|Salva la regola di filtro con l'ambito, la corrispondenza e l'azione selezionati.
Remove this filter rule after confirmation.|Rimuovi questa regola di filtro dopo la conferma.
Hold for folder actions|Tieni premuto per le azioni della cartella
Browse your feeds by folder and open a category to read its articles.|Sfoglia i feed per cartella e apri una categoria per leggere gli articoli.
Find articles by title, source or content.|Cerca articoli per titolo, fonte o contenuto.
Open articles you have saved for later.|Apri gli articoli salvati per dopo.
Revisit articles you have opened.|Rileggi gli articoli che hai aperto.
Manage refresh intervals, reading preferences, filter rules and backups.|Gestisci gli intervalli di aggiornamento, le preferenze di lettura, i filtri e i backup.
All posts / Unread only|Tutti gli articoli / Solo non letti
All posts shows every article, including ones already read. Unread only hides articles you have read. Tap to switch.|Tutti gli articoli mostra anche quelli già letti. Solo non letti nasconde gli articoli già letti. Tocca per cambiare modalità.
Check the feeds in this category for new articles.|Cerca nuovi articoli nei feed di questa categoria.
Check all subscribed feeds for new articles.|Cerca nuovi articoli in tutti i feed a cui sei iscritto.
Mark articles in this category as read after confirmation.|Segna gli articoli di questa categoria come letti dopo la conferma.
Mark all articles as read after confirmation.|Segna tutti gli articoli come letti dopo la conferma.
Create a folder here to organize your feeds.|Crea una cartella qui per organizzare i feed.
Subscribe to a website, channel or RSS feed.|Iscriviti a un sito, canale o feed RSS.
Article|Articolo
Reader|Lettore
Add feed|Aggiungi feed
Save feed|Salva feed
Available feeds|Feed disponibili
Website, channel or feed URL|URL di sito, canale o feed
Saved|Salvati
Bookmarks|Preferiti
Recently opened|Aperti di recente
Sort articles|Ordina articoli
Article count|Numero di articoli
Search in folder|Cerca nella cartella
Show the most recently published articles first.|Mostra prima gli articoli pubblicati più di recente.
Show the earliest published articles first.|Mostra prima gli articoli pubblicati meno di recente.
Group articles by source name, with the newest articles first within each source.|Raggruppa gli articoli per nome della fonte, mostrando prima i più recenti di ogni fonte.
Show articles in the order you last opened them, most recent first.|Mostra gli articoli nell'ordine di apertura, partendo dagli ultimi aperti.
Find articles by title, source or content within this folder. Tap again to clear the search.|Cerca articoli per titolo, fonte o contenuto in questa cartella. Tocca di nuovo per azzerare la ricerca.
UNREAD|NON LETTI
Unread only|Solo non letti
MARK READ|SEGNA LETTI
Mark all read|Segna tutti come letti
More articles|Altri articoli
Previous batch of articles|Gruppo precedente di articoli
Next batch of articles|Gruppo successivo di articoli
Reading|Lettura
Article layout|Layout articoli
Compact|Compatto
Expanded|Esteso
Fetch full articles on open|Carica articolo completo all'apertura
Hide duplicate links|Nascondi link duplicati
Remote images and icons|Immagini e icone remote
While closed (min, 0 = off)|Da chiuso (min, 0 = off)
While open (min, 0 = off)|Da aperto (min, 0 = off)
Adaptive intervals|Intervalli adattivi
Background: Wi-Fi only|In background: solo Wi-Fi
Background: charging only|In background: solo in carica
Android schedules background checks at intervals of at least 15 minutes. Battery restrictions may delay them.|Android pianifica i controlli in background almeno ogni 15 minuti. Le restrizioni della batteria possono ritardarli.
Articles per feed|Articoli per feed
Delete unbookmarked after (days, 0 = never)|Elimina non salvati dopo (giorni, 0 = mai)
Image cache (MiB)|Cache immagini (MiB)
Filter rules|Regole filtro
Add rule|Aggiungi regola
Edit rule|Modifica regola
Delete rule|Elimina regola
Save rule|Salva regola
Rule scope|Ambito regola
Scope|Ambito
General|Generale
Target|Destinazione
Choose rule option|Scegli opzione regola
Pattern|Modello di ricerca
Match|Corrispondenza
Keyword or phrase|Parola o frase
Keyword|Parola chiave
Regular expression|Espressione regolare
Field|Campo
All text|Tutto il testo
Article text|Testo articolo
Source|Fonte
Action|Azione
Hide|Nascondi
Highlight|Evidenzia
Notify|Notifica
hide|nascondi
highlight|evidenzia
notify|notifica
Hide Shorts links|Nascondi link Shorts
Prepare Hide Shorts filter|Prepara filtro Shorts
Enable RSS notifications|Attiva notifiche RSS
Feed data|Dati feed
EXPORT OPML|ESPORTA OPML
Export OPML|Esporta OPML
IMPORT OPML|IMPORTA OPML
Import OPML|Importa OPML
BACKUP DATA|BACKUP DATI
RESTORE DATA|RIPRISTINA DATI
RSS · Article|RSS · Articolo
RSS · Bookmarks|RSS · Preferiti
RSS · Categories|RSS · Categorie
RSS · Category|RSS · Categoria
RSS · History|RSS · Cronologia
RSS · Search|RSS · Cerca
RSS · Settings|RSS · Impostazioni
Automatic|Automatico
Mark unread|Segna non letto
Mark read|Segna letto
Bookmark article|Salva nei preferiti
Remove bookmark|Rimuovi dai preferiti
Fetch article|Carica articolo
Media sections|Sezioni Media
Media workspace|Area di lavoro Media
Media settings|Impostazioni media
Image actions|Azioni immagine
Image being edited|Immagine in modifica
Image editing preview|Anteprima modifica immagine
Image tools|Strumenti immagine
video tools|Strumenti video
audio tools|Strumenti audio
Open image file|Apri file immagine
Open video file|Apri file video
Open audio file|Apri file audio
Choose existing file|Scegli file esistente
Choose media source|Scegli sorgente media
Take photo|Scatta foto
Record video|Registra video
Record audio|Registra audio
Capture|Acquisisci
Close camera|Chiudi fotocamera
Close image|Chiudi immagine
Close video|Chiudi video
Close audio|Chiudi audio
Replace image|Sostituisci immagine
Replace video|Sostituisci video
Replace audio|Sostituisci audio
More image actions|Altre azioni immagine
More video actions|Altre azioni video
More audio actions|Altre azioni audio
Crop|Ritaglia
Crop aspect ratio|Proporzioni ritaglio
Aspect ratio|Proporzioni
Ratio|Proporzioni
Close ratios|Chiudi proporzioni
Free|Libero
Set ratio|Imposta proporzioni
Apply crop|Applica ritaglio
Preview zoom|Zoom anteprima
Pan|Sposta
Pan zoomed image|Sposta immagine ingrandita
Reset zoom|Reimposta zoom
Fit|Adatta
Fill|Riempi
Rotate|Ruota
Rotate code|Ruota codice
Select the next code format.|Seleziona il formato di codice successivo.
Select the previous code format.|Seleziona il formato di codice precedente.
Next format|Formato successivo
Previous format|Formato precedente
Rotate left 90°|Ruota a sinistra di 90°
Rotate right 90°|Ruota a destra di 90°
Code only|Solo codice
Turn the presentation counterclockwise by one quarter turn.|Ruota la presentazione di un quarto di giro in senso antiorario.
Turn the presentation clockwise by one quarter turn.|Ruota la presentazione di un quarto di giro in senso orario.
Switch between the whole card and the largest possible scannable code.|Passa dalla tessera intera al codice leggibile alla massima dimensione.
Present the whole card flat, with quarter-turn rotation.|Mostra la tessera intera in piano, con rotazione di 90°.
Rotate and mirror|Ruota e rifletti
Rotate left 90°|Ruota a sinistra di 90°
Rotate right 90°|Ruota a destra di 90°
Mirror horizontal|Rifletti orizzontalmente
Mirror vertical|Rifletti verticalmente
Angle|Angolo
Apply angle|Applica angolo
Adjustments|Regolazioni
Individual image adjustments|Singole regolazioni immagine
Apply adjustments|Applica regolazioni
Brightness|Luminosità
Contrast|Contrasto
Saturation|Saturazione
Exposure|Esposizione
Warmth|Temperatura colore
Tint|Tinta
Highlights|Luci
Shadows|Ombre
Hue|Tonalità
Fade|Dissolvenza
Vibrance|Vividezza
Grain|Grana
Vignette|Vignettatura
Filters|Filtri
Filter categories|Categorie filtri
Photo filters|Filtri foto
No favorites yet.|Nessun preferito.
Favorites|Preferiti
All|Tutti
Original|Originale
Film|Pellicola
Portrait|Ritratto
Landscape|Paesaggio
Street|Strada
Cinematic|Cinematografico
Add favorite|Aggiungi ai preferiti
Remove favorite|Rimuovi dai preferiti
Strength|Intensità
Apply filter|Applica filtro
Trim|Taglia
Apply trim|Applica taglio
Selection start|Inizio selezione
Selection end|Fine selezione
End|Fine
Reset selection|Reimposta selezione
Set start to playhead|Imposta inizio sul cursore
Set end to playhead|Imposta fine sul cursore
Set start to playback position|Imposta inizio sulla posizione corrente
Set end to playback position|Imposta fine sulla posizione corrente
Video timeline; arrow keys scrub|Timeline video; usa le frecce per scorrere
Audio waveform timeline; arrow keys scrub|Timeline audio; usa le frecce per scorrere
Fit entire video|Adatta video intero
Fill video preview|Riempi anteprima video
Graded video preview|Anteprima video con correzione colore
Preview position|Posizione anteprima
Play preview|Riproduci anteprima
Stop preview|Ferma anteprima
Stop audio|Ferma audio
Play audio|Riproduci audio
Stop recording|Ferma registrazione
Extract audio|Estrai audio
Save video|Salva video
Save audio|Salva audio
Subtitles|Sottotitoli
Subtitle text|Testo sottotitoli
Subtitle text…|Testo sottotitoli…
Subtitle cues|Segmenti sottotitoli
Generate subtitles automatically|Genera sottotitoli automaticamente
Auto|Auto
0 subtitles|0 sottotitoli
Set subtitle start to playhead|Imposta inizio sottotitolo sul cursore
Set subtitle end to playhead|Imposta fine sottotitolo sul cursore
Delete cue|Elimina segmento
Audio effects|Effetti audio
Apply audio effect|Applica effetto audio
Pitch|Intonazione
Echo|Eco
Volume|Volume
Fade in|Dissolvenza in entrata
Fade out|Dissolvenza in uscita
Reverse audio|Inverti audio
Censor|Censura
Censor selected audio|Censura audio selezionato
Censor type|Tipo censura
Drag across the waveform to highlight intervals.|Trascina sulla forma d'onda per selezionare intervalli.
Beep|Bip
Beep interval|Intervallo bip
Mute|Silenzia
Mute interval|Intervallo silenziato
Remove selected interval|Rimuovi intervallo selezionato
Apply censorship|Applica censura
Links|Link
Media URL|URL media
Import media from URL|Importa media da URL
Cancel import|Annulla importazione
Media file, YouTube video or public HLS (.m3u8) VOD URL.|URL di file multimediale, video YouTube o HLS (.m3u8) VOD pubblico.
Preview|Anteprima
Preview quality|Qualità anteprima
Balanced|Bilanciata
Detail|Dettagliata
Default video framing|Inquadratura video predefinita
Import and recording|Importazione e registrazione
Import size limit (MiB)|Limite importazione (MiB)
Audio recording limit (s)|Limite registrazione audio (s)
Audio recording size (MiB)|Dimensione registrazione audio (MiB)
In-app video recording limit (s)|Limite registrazione video in app (s)
Video recording size (MiB)|Dimensione registrazione video (MiB)
Waveform|Forma d'onda
Waveform duration (s)|Durata forma d'onda (s)
Waveform size (MiB)|Dimensione forma d'onda (MiB)
Waveform analysis|Analisi forma d'onda
Import video|Importa video
Import audio only|Importa solo audio
Import selected interval|Importa intervallo selezionato
Start time in minutes and seconds|Inizio in minuti e secondi
End time in minutes and seconds|Fine in minuti e secondi
Discard recording|Scarta registrazione
Codes|Codici
codes|codici
Code tools|Strumenti codici
Scan|Scansiona
Scan QR or barcode|Scansiona QR o codice a barre
Scan with camera|Scansiona con fotocamera
Camera|Fotocamera
Camera preview|Anteprima fotocamera
Scan image|Scansiona immagine
Cancel scan|Annulla scansione
Clear result|Cancella risultato
Clear result and scan again|Cancella risultato e scansiona di nuovo
Generate|Genera
Generate QR or barcode|Genera QR o codice a barre
Generated code preview|Anteprima codice generato
Code format|Formato codice
Card format|Formato tessera
Choose code format|Scegli formato codice
Choose card format|Scegli formato tessera
Close formats|Chiudi formati
QR Code|Codice QR
QR options|Opzioni QR
Error correction|Correzione errori
Cards|Tessere
Saved cards|Tessere salvate
New card|Nuova tessera
Save card|Salva tessera
Save as card|Salva come tessera
Edit card|Modifica tessera
Delete card|Elimina tessera
Copy card content|Copia contenuto tessera
Close card|Chiudi tessera
Show card|Mostra tessera
Card or folder options|Opzioni tessera o cartella
Card options|Opzioni tessera
Scannable saved code|Codice salvato scansionabile
Use content to generate a code|Usa contenuto per generare codice
Enlarge|Ingrandisci
Enlarge code|Ingrandisci codice
Enlarge card|Ingrandisci tessera
Enlarged card|Tessera ingrandita
Enlarged code|Codice ingrandito
Enlarged scannable code|Codice ingrandito scansionabile
Close enlarged code|Chiudi codice ingrandito
Representation|Rappresentazione
No cards.|Nessuna tessera.
NFC tools|Strumenti NFC
Read|Leggi
Write|Scrivi
Emulate|Emula
Library|Libreria
Scan NFC tag or card|Scansiona tag o carta NFC
Scan NFC|Scansiona NFC
Continuous scanning|Scansione continua
Identify chip only (non-NDEF / RFID)|Identifica solo chip (non NDEF / RFID)
Stop reading|Ferma lettura
Save scanned tag|Salva tag scansionato
Use NDEF in editor|Usa NDEF nell'editor
Export tag data|Esporta dati tag
Tap scan, then hold the tag still. Normal scanning includes accessible memory on supported chips.|Tocca Scansiona, poi tieni fermo il tag. La scansione normale include la memoria accessibile dei chip compatibili.
Tag not detected?|Tag non rilevato?
Try chip identification mode and hold the bracelet flat against the phone’s NFC antenna for a few seconds. Remove thick or metallic cases. The phone reads 13.56 MHz NFC, not 125 kHz RFID.|Prova la modalità di identificazione chip e tieni il braccialetto piatto sull'antenna NFC del telefono per qualche secondo. Rimuovi custodie spesse o metalliche. Il telefono legge NFC a 13,56 MHz, non RFID a 125 kHz.
Scanned tags|Tag scansionati
Tag details|Dettagli del tag
Tag information|Informazioni tag
New message|Nuovo messaggio
Import NDEF file|Importa file NDEF
Save message|Salva messaggio
Export NDEF file|Esporta file NDEF
Website URL|URL sito web
Email address|Indirizzo email
Telephone|Telefono
Location coordinates|Coordinate geografiche
Contact (vCard)|Contatto (vCard)
Add record|Aggiungi record
Cancel record edit|Annulla modifica record
Cancel edit|Annulla modifica
Replace existing message|Sostituisci messaggio esistente
Format unformatted tag|Formatta tag non formattato
Start emulation|Avvia emulazione
Type 4 NDEF · Read-only|NDEF tipo 4 · Sola lettura
Move record up|Sposta record in alto
Move record down|Sposta record in basso
Edit record|Modifica record
Remove record|Rimuovi record
Update record|Aggiorna record
Enter text|Inserisci testo
Phone number|Numero di telefono
Latitude, longitude|Latitudine, longitudine
Readable memory · hex / ASCII|Memoria leggibile · hex / ASCII
Readable tag memory|Memoria leggibile del tag
Games|Giochi
games|giochi
Back to games|Torna ai giochi
Game mode|Modalità di gioco
Choose game mode|Scegli modalità di gioco
Previous mode|Modalità precedente
Send the composed message to the selected room.|Invia il messaggio composto alla stanza selezionata.
Choose an attachment for the message.|Scegli un allegato per il messaggio.
Select the next room filter.|Seleziona il filtro stanze successivo.
Select the previous room filter.|Seleziona il filtro stanze precedente.
Start a local Bluetooth communication session.|Avvia una sessione di comunicazione Bluetooth locale.
End the communication session.|Termina la sessione di comunicazione.
Invite a trusted contact to the current room.|Invita un contatto fidato nella stanza corrente.
Inspect the room audience and membership.|Visualizza i destinatari e i membri della stanza.
Manage notifications for the active communication session.|Gestisci le notifiche della sessione di comunicazione attiva.
Choose trusted contacts for a private room.|Scegli contatti fidati per una stanza privata.
Open the contact verification options.|Apri le opzioni di verifica dei contatti.
Choose the Morse medium, direction or carrier frequency before starting.|Scegli mezzo, direzione o frequenza portante Morse prima di avviare.
Stop the current Morse session.|Termina la sessione Morse corrente.
Start sending or receiving Morse using the selected medium.|Avvia l’invio o la ricezione Morse con il mezzo selezionato.
Open this navigation tool.|Apri questo strumento di navigazione.
Pause location and direction updates.|Sospendi gli aggiornamenti di posizione e direzione.
Measure the current location and explicitly save a point.|Misura la posizione corrente e salva esplicitamente un punto.
Create a folder for saved points.|Crea una cartella per i punti salvati.
Return to the preceding view.|Torna alla vista precedente.
Estimate a magnetic source from the collected observations.|Stima una sorgente magnetica dalle osservazioni raccolte.
Save the printable reference marker.|Salva il marcatore di riferimento stampabile.
Stop the current scan.|Interrompi la scansione corrente.
Begin collecting camera-referenced magnetic samples.|Avvia la raccolta dei campioni magnetici riferiti alla fotocamera.
Export the current result and raw samples only if retained.|Esporta il risultato corrente e i campioni grezzi solo se conservati.
Delete this saved measurement after confirmation.|Elimina la misura salvata dopo la conferma.
Open previously saved measurements.|Apri le misure salvate in precedenza.
Save or export the current result.|Salva o esporta il risultato corrente.
Finish the current capture and calculate the result.|Termina l’acquisizione e calcola il risultato.
Stop the current capture.|Interrompi l’acquisizione corrente.
Begin the configured measurement.|Avvia la misura configurata.
Request access to physical activity readings.|Richiedi l’accesso alle letture dell’attività fisica.
Use current pressure as the relative baseline.|Usa la pressione corrente come riferimento relativo.
Pause or resume the selected sensor.|Sospendi o riprendi il sensore selezionato.
Remove the stored comparison reference for this session.|Rimuovi il riferimento di confronto della sessione.
Hold steady to capture the slope reference.|Mantieni fermo il dispositivo per acquisire il riferimento di pendenza.
Enter the reference measured by a calibrated sound level meter.|Inserisci il riferimento misurato con un fonometro calibrato.
Clear the current session readings and reference; resume if already measuring.|Azzera le letture e il riferimento della sessione; riprendi se la misura era attiva.
Set the current reading as reference, or clear the current calibration as applicable.|Imposta la lettura corrente come riferimento o azzera la calibrazione, se applicabile.
Start or pause live measurement. Pausing retains the last valid reading.|Avvia o sospendi la misura. La pausa conserva l’ultima lettura valida.
Choose a measurement or communication tool.|Scegli uno strumento di misura o comunicazione.
Browse the sensors exposed by this device.|Esplora i sensori esposti dal dispositivo.
Choose a measurement mode directly.|Scegli direttamente una modalità di misura.
Select the next measurement mode.|Seleziona la modalità di misura successiva.
Select the previous measurement mode.|Seleziona la modalità di misura precedente.
Sensor measurement|Misura sensore
Measurement|Misura
Setup|Configurazione
rooms|stanze
room|stanza
points|punti
point|punto
measurements|misure
measurement|misura
Next mode|Modalità successiva
Coin|Moneta
Dice|Dadi
3D dice|Dadi 3D
8 Ball|Palla 8
Individual dice|Singoli dadi
Die shape|Forma dado
Choose die shape|Scegli forma dado
Number of dice|Numero di dadi
Quantity|Quantità
1 die|1 dado
2 dice|2 dadi
3 dice|3 dadi
4 dice|4 dadi
Roll dice|Lancia dadi
Shake to roll|Scuoti per lanciare
Total|Totale
3D camera tilt|Inclinazione vista 3D
Sensitivity|Sensibilità
Score|Punteggio
Best|Record
Lines|Righe
Held piece|Pezzo in riserva
Next piece|Prossimo pezzo
Hold|Riserva
Ghost piece|Pezzo fantasma
Grid|Griglia
Game settings|Impostazioni gioco
Game statistics|Statistiche gioco
Choose projection|Scegli proiezione
Projection|Proiezione
Previous projection|Proiezione precedente
Next projection|Proiezione successiva
Start game|Avvia gioco
Restart|Ricomincia
Classic|Classico
Tetris playfield|Campo di gioco Tetris
All views: 10 × 40, wrapping sides. Switching views preserves the game.|Tutte le viste: 10 × 40, lati collegati. Cambiare vista mantiene la partita.
`);
PeaLanguage.add(`
Install app|Installa app
Link|Link
Mode|Modalità
Notes views|Viste note
Quartile|Quartile
Selection: 0:00.000|Selezione: 0:00.000
Sound level|Livello sonoro
3D orientation|Orientamento 3D
Bubble level|Livella
Magnetic north|Nord magnetico
Field strength · metal detection|Intensità campo · rilevamento metalli
Surface tilt|Inclinazione superficie
Attitude · rotation|Assetto · rotazione
Pressure · elevation change|Pressione · variazione quota
G-force · acceleration · rotation|Forza G · accelerazione · rotazione
RMS · peak · sample rate|RMS · picco · frequenza campionamento
Frequency · spectral peak|Frequenza · picco spettrale
Light · proximity · climate|Luce · prossimità · clima
Steps · significant motion|Passi · movimento significativo
Position · speed · altitude|Posizione · velocità · altitudine
RMS · peak · decibels|RMS · picco · decibel
Tilt-compensated magnetic heading. Hold the phone away from magnets and steel; rotate it in a figure-eight if accuracy is low. Not a true-north navigation instrument.|Direzione magnetica compensata per l'inclinazione. Tieni il telefono lontano da magneti e acciaio; muovilo a forma di otto se la precisione è bassa. Non è uno strumento di navigazione riferito al nord geografico.
Detects changes in the local magnetic field, including nearby ferromagnetic objects and magnets. Zero away from the object, then approach it. Cannot identify metals, detect all metals or estimate depth.|Rileva variazioni del campo magnetico locale, inclusi oggetti ferromagnetici e magneti vicini. Azzera lontano dall'oggetto, poi avvicinati. Non identifica i metalli, non rileva tutti i metalli e non ne stima la profondità.
Place the phone flat against the surface. Gravity determines tilt; movement and acceleration can disturb the reading. The phone case and sensor alignment limit precision.|Appoggia il telefono alla superficie. La gravità determina l'inclinazione; movimento e accelerazione possono alterare la misura. Custodia e allineamento del sensore limitano la precisione.
Wireframe follows the Android orientation quaternion. Magnetic orientation is north-referenced; game rotation has an arbitrary heading that can drift.|Il modello a filo segue il quaternione di orientamento Android. L'orientamento magnetico è riferito al nord; la rotazione per giochi ha una direzione arbitraria soggetta a deriva.
Pressure altitude assumes standard atmosphere (1013.25 hPa), not local sea-level pressure. Zero at a known point for relative change; weather and indoor pressure affect accuracy.|L'altitudine barometrica presume l'atmosfera standard (1013,25 hPa), non la pressione locale al livello del mare. Azzera in un punto noto per misurare variazioni relative; meteo e pressione interna influiscono sulla precisione.
Includes gravity in G-force; linear acceleration excludes gravity. Peaks are maxima of displayed samples, not guaranteed maximum instantaneous forces. No drift-prone displacement integration.|La forza G include la gravità; l'accelerazione lineare la esclude. I picchi sono i massimi dei campioni visualizzati, non necessariamente i massimi istantanei. Nessuna integrazione dello spostamento soggetta a deriva.
Measures gravity-removed acceleration over the last second using native sensor callbacks. Useful for comparing vibration on surfaces or machines; not a calibrated seismometer. Do not place the phone on hazardous moving machinery.|Misura l'accelerazione senza gravità nell'ultimo secondo usando i dati nativi del sensore. Utile per confrontare vibrazioni di superfici o macchinari; non è un sismometro calibrato. Non appoggiare il telefono su macchinari in movimento pericolosi.
Live windowed FFT of microphone samples (31 Hz–8 kHz, nominal 7.8 Hz bin spacing). Strongest spectral component, not necessarily fundamental pitch. Values are digital dBFS, not acoustic SPL. Audio is never recorded.|FFT in tempo reale con finestra sui campioni del microfono (31 Hz–8 kHz, risoluzione nominale 7,8 Hz). Mostra la componente spettrale più forte, non necessariamente la frequenza fondamentale. I valori sono dBFS digitali, non SPL acustici. L'audio non viene registrato.
Only real Android-exposed environment sensors are shown. Battery temperature is not ambient temperature; most phones lack a dedicated air thermometer or humidity sensor.|Mostra solo i sensori ambientali effettivamente esposti da Android. La temperatura della batteria non è quella ambiente; molti telefoni non hanno un termometro ambiente o sensore di umidità.
Steps since reboot are reported by Android's step counter. Session steps are the difference from the first observed count; significant motion is an event, not continuous speed.|I passi dall'avvio provengono dal contapassi Android. I passi della sessione sono la differenza dal primo conteggio osservato; il movimento significativo è un evento, non una velocità continua.
Uses the Android satellite location provider. Requires precise location permission and an outdoor sky view. Altitude is above the WGS84 ellipsoid, not necessarily mean sea level. No position history or network upload.|Usa il provider satellitare Android. Richiede il permesso di posizione precisa e una visuale del cielo all'aperto. L'altitudine è riferita all'ellissoide WGS84, non necessariamente al livello medio del mare. Nessuna cronologia posizioni né invio in rete.
Unweighted digital amplitude in dBFS (0 dBFS is full scale). Not calibrated dB SPL or dBA. Optional reference calibration gives an approximate SPL estimate for the same microphone/gain conditions; not suitable for safety or occupational noise assessments.|Ampiezza digitale non ponderata in dBFS (0 dBFS è il fondo scala). Non sono dB SPL o dBA calibrati. La calibrazione opzionale fornisce una stima SPL nelle stesse condizioni di microfono e guadagno; non è adatta a valutazioni di sicurezza o del rumore sul lavoro.
Waiting…|In attesa…
Paused|In pausa
Read aloud|Leggi ad alta voce
On device|Sul dispositivo
Preparing voice…|Preparazione voce…
Preparing audio…|Preparazione audio…
Audio interrupted|Audio interrotto
Headphones disconnected|Cuffie scollegate
No text to read|Nessun testo da leggere
Text too long to read|Testo troppo lungo da leggere
Could not read aloud|Lettura ad alta voce non disponibile
Paused · last reading|In pausa · ultima lettura
Open to measure|Apri per misurare
No sensors exposed|Nessun sensore esposto
Continuous|Continuo
On change|Su variazione
One-shot|Singolo evento
Event|Evento
Magnetic heading|Direzione magnetica
Field strength|Intensità campo
Field change|Variazione campo
Session peak|Picco sessione
Rotation speed|Velocità rotazione
Side tilt|Inclinazione laterale
Forward tilt|Inclinazione avanti
Tilt|Inclinazione
Since reboot|Dall'avvio
Session steps|Passi sessione
Detected steps|Passi rilevati
Significant motion|Movimento significativo
Ambient light|Luce ambiente
Horizontal accuracy|Precisione orizzontale
Speed accuracy|Precisione velocità
Course accuracy|Precisione rotta
Course|Rotta
Fix age|Età posizione
Heading uncertainty|Incertezza direzione
Uncalibrated rotation|Rotazione non calibrata
Sound calibration|Calibrazione sonora
Enter the reference sound pressure level (dB SPL) measured by a calibrated meter in the same sound field.|Inserisci il livello di pressione sonora di riferimento (dB SPL) misurato da un fonometro calibrato nello stesso campo sonoro.
Answer|Risposta
Result|Risultato
Ask 8 Ball|Interroga la palla 8
Flip coin|Lancia moneta
Shake to ask|Scuoti per chiedere
Shake to flip|Scuoti per lanciare
Heads|Testa
Tails|Croce
Tetrahedron|Tetraedro
Cube|Cubo
Octahedron|Ottaedro
Pentagonal trapezohedron|Trapezoedro pentagonale
Dodecahedron|Dodecaedro
Icosahedron|Icosaedro
Die|Dado
It is certain|È certo
It is decidedly so|È proprio così
Without a doubt|Senza dubbio
Yes definitely|Sì, certamente
You may rely on it|Puoi contarci
As I see it, yes|Direi di sì
Most likely|Probabile
Outlook good|Buone prospettive
Yes|Sì
Signs point to yes|I segni dicono sì
Reply hazy, try again|Incerto, riprova
Ask again later|Chiedi più tardi
Better not tell you now|Meglio non dirlo
Cannot predict now|Non prevedibile ora
Concentrate and ask again|Concentrati e riprova
Don't count on it|Non contarci
My reply is no|La risposta è no
My sources say no|Le fonti dicono no
Outlook not so good|Scarse prospettive
Very doubtful|Molto dubbio
Motion sensor unavailable. Swipe to ask.|Sensore non disponibile. Scorri per chiedere.
Motion sensor unavailable. Swipe to flip.|Sensore non disponibile. Scorri per lanciare.
Motion sensor unavailable. Swipe to roll.|Sensore non disponibile. Scorri per lanciare.
Ask a question, then shake or swipe.|Fai una domanda, poi scuoti o scorri.
Ask a question, then swipe.|Fai una domanda, poi scorri.
Shake or swipe to flip.|Scuoti o scorri per lanciare.
Swipe to flip.|Scorri per lanciare.
Shake or swipe to roll. Hold a die to change its shape.|Scuoti o scorri per lanciare. Tieni premuto un dado per cambiarne la forma.
Swipe to roll. Hold a die to change its shape.|Scorri per lanciare. Tieni premuto un dado per cambiarne la forma.
Game over|Partita terminata
Resume|Riprendi
Play again|Gioca ancora
No notes.|Nessuna nota.
No cached notes in this view.|Nessuna nota in cache in questa vista.
No templates.|Nessun modello.
No previous versions.|Nessuna versione precedente.
No folders.|Nessuna cartella.
No reminders. Add a Reminder block to a note.|Nessun promemoria. Aggiungi un blocco Promemoria a una nota.
Unavailable folder|Cartella non disponibile
Untitled|Senza titolo
Voice note|Nota vocale
Audio unavailable|Audio non disponibile
Playback position|Posizione riproduzione
Record|Registra
Save recording|Salva registrazione
New|Nuovo
Salvato|Salvato
Saving|Salvataggio
Unsaved|Non salvato
Conflict|Conflitto
Draft kept|Bozza conservata
Recovered draft|Bozza recuperata
Dismiss message|Chiudi messaggio
Discard unsaved edits?|Scartare le modifiche non salvate?
Discard|Scarta
Discard unsaved image edits?|Scartare le modifiche immagine non salvate?
Discard unsaved video edits?|Scartare le modifiche video non salvate?
Discard unsaved audio edits?|Scartare le modifiche audio non salvate?
Discard unsaved edits and leave Media?|Scartare le modifiche non salvate e uscire da Media?
Leave Media|Esci da Media
Replace|Sostituisci
Replace the current image? Unsaved edits will be discarded.|Sostituire l'immagine corrente? Le modifiche non salvate verranno scartate.
Replace the current video? Unsaved edits will be discarded.|Sostituire il video corrente? Le modifiche non salvate verranno scartate.
Replace the current audio? Unsaved edits will be discarded.|Sostituire l'audio corrente? Le modifiche non salvate verranno scartate.
Replace the current video editing session?|Sostituire la sessione video corrente?
Replace the current audio editing session?|Sostituire la sessione audio corrente?
Replace the current image editing session?|Sostituire la sessione immagine corrente?
Delete this rule?|Eliminare questa regola?
Choose a folder.|Scegli una cartella.
Choose a feed.|Scegli un feed.
No folders available.|Nessuna cartella disponibile.
No feeds available.|Nessun feed disponibile.
Edit feed|Modifica feed
Edit or move feed|Modifica o sposta feed
Delete feed|Elimina feed
Back to folders|Torna alle cartelle
Native Android notifications are available in mnml.|Le notifiche native Android sono disponibili in mnml.
Enable notifications in Android.|Attiva le notifiche in Android.
Matching new articles will notify|I nuovi articoli corrispondenti verranno notificati
Open · hold for options|Apri · tieni premuto per le opzioni
Show · hold for options|Mostra · tieni premuto per le opzioni
Delete this card?|Eliminare questa tessera?
Its cards will move to Unfiled.|Le tessere verranno spostate in Senza cartella.
Card library cannot be read.|Impossibile leggere la libreria tessere.
Card library is full.|Libreria tessere piena.
Card no longer exists.|La tessera non esiste più.
Code is too large.|Il codice è troppo grande.
Unable to copy.|Impossibile copiare.
Unable to access the card library.|Impossibile accedere alla libreria tessere.
Discard the unfinished record?|Scartare il record incompleto?
Replace the current NDEF draft?|Sostituire la bozza NDEF corrente?
Complete the record first.|Completa prima il record.
Complete or cancel the record first.|Completa o annulla prima il record.
Unable to process NDEF.|Impossibile elaborare NDEF.
No identifier|Nessun identificativo
Record details|Dettagli record
Complete NDEF hex|NDEF completo in esadecimale
Camera unavailable.|Fotocamera non disponibile.
Requesting camera…|Richiesta fotocamera…
Camera or microphone permission denied.|Autorizzazione fotocamera o microfono negata.
Opening image…|Apertura immagine…
Developing RAW locally…|Sviluppo RAW locale…
Unable to open image.|Impossibile aprire l'immagine.
Unable to open this image.|Impossibile aprire questa immagine.
Unable to apply crop.|Impossibile applicare il ritaglio.
Unable to apply color edit.|Impossibile applicare la modifica colore.
Unable to transform image.|Impossibile trasformare l'immagine.
Unable to export image.|Impossibile esportare l'immagine.
Reading media locally…|Lettura locale media…
Importing media…|Importazione media…
Import cancelled.|Importazione annullata.
Unable to import media.|Impossibile importare il media.
Downloading selected clip…|Download del segmento selezionato…
Leave end blank for the full video.|Lascia vuoto il campo fine per l'intero video.
Choose a valid interval (m:ss.sss).|Scegli un intervallo valido (m:ss.sss).
Choose valid colors.|Scegli colori validi.
Invalid wallpaper.|Sfondo non valido.
Invalid wallpaper options.|Opzioni sfondo non valide.
Accent contrast must be at least 4.5:1.|Il contrasto dell'accento deve essere almeno 4,5:1.
Enter a six-digit hex color.|Inserisci un colore esadecimale di sei cifre.
Remove custom colors and wallpaper?|Rimuovere colori personalizzati e sfondo?
`);
PeaLanguage.add(`
Selection:|Selezione:
Cores|Core
hold for explanation|tieni premuto per la spiegazione
available · tap to measure|disponibili · tocca per misurare
Waiting for readings…|In attesa di misure…
Pause sensor|Sospendi sensore
Resume sensor|Riprendi sensore
Start instrument|Avvia strumento
Stop instrument|Ferma strumento
Pause instrument|Sospendi strumento
Resume instrument|Riprendi strumento
Permission required|Autorizzazione necessaria
Permission denied|Autorizzazione negata
Not available|Non disponibile
Equirectangular|Equirettangolare
Sinusoidal|Sinusoidale
Azimuthal equidistant|Azimutale equidistante
Orthographic|Ortografica
Craig retroazimuthal|Retroazimutale di Craig
Equidistant conic|Conica equidistante
Peirce quincuncial (approx.)|Quincunciale di Peirce (approx.)
Cylinder 3D|Cilindro 3D
Hemisphere 3D|Emisfero 3D
Flower Tower 3D|Torre fiore 3D
No subscriptions.|Nessuna iscrizione.
No subscriptions here.|Nessuna iscrizione qui.
No bookmarks.|Nessun preferito.
No reading history.|Nessuna cronologia di lettura.
No unread articles.|Nessun articolo non letto.
No matching articles.|Nessun articolo corrispondente.
Folder options|Opzioni cartella
Feed options|Opzioni feed
Mark folder read|Segna cartella come letta
Move up|Sposta in alto
Move down|Sposta in basso
Invalid regular expression|Espressione regolare non valida
Choose folder|Scegli cartella
Choose feed|Scegli feed
No cards.|Nessuna tessera.
No code found.|Nessun codice trovato.
No code detected.|Nessun codice rilevato.
Scanning…|Scansione…
Camera permission denied.|Autorizzazione fotocamera negata.
Unable to open image.|Impossibile aprire l'immagine.
Invalid code.|Codice non valido.
Invalid format.|Formato non valido.
Discard the unfinished record?|Scartare il record incompleto?
Write NDEF|Scrivi NDEF
Start writing|Avvia scrittura
Stop writing|Ferma scrittura
Stop emulation|Ferma emulazione
NFC unavailable.|NFC non disponibile.
No saved tags.|Nessun tag salvato.
Save tag|Salva tag
Delete tag|Elimina tag
Open tag|Apri tag
Scan again|Scansiona di nuovo
Delete template?|Eliminare il modello?
Replace the editor text with this template?|Sostituire il testo dell'editor con questo modello?
Restore this version? The current version will be kept in history.|Ripristinare questa versione? La versione corrente verrà conservata nella cronologia.
Replace all notes, folders, images and history with this backup? Export your current backup first.|Sostituire tutte le note, cartelle, immagini e cronologia con questo backup? Esporta prima il backup corrente.
Permanently delete this recording from this note and its history? This cannot be undone.|Eliminare definitivamente questa registrazione dalla nota e dalla sua cronologia? L'operazione non può essere annullata.
Discard unsaved recording?|Scartare la registrazione non salvata?
Replace unsaved recording?|Sostituire la registrazione non salvata?
Save with the current, incomplete transcript?|Salvare con la trascrizione attuale incompleta?
Could not save recording|Impossibile salvare la registrazione
Recording storage unavailable|Archiviazione registrazione non disponibile
Recording storage fell behind|Archiviazione registrazione in ritardo
WebM audio recording is unavailable in this browser.|La registrazione audio WebM non è disponibile in questo browser.
Could not finalize recording; check storage|Impossibile completare la registrazione; controlla lo spazio disponibile
Recording interrupted; review and save captured audio|Registrazione interrotta; controlla e salva l'audio acquisito
Snooze 10 min|Rimanda 10 min
RESTORE|RIPRISTINA
Version|Versione
Heading|Titolo
Text block|Blocco testo
Checklist|Elenco di controllo
Bulleted list|Elenco puntato
Numbered list|Elenco numerato
Table|Tabella
Divider|Separatore
Quote|Citazione
Toggle|Sezione espandibile
Code|Codice
Attachment|Allegato
Audio recording|Registrazione audio
Insert image|Inserisci immagine
Insert link|Inserisci link
Open original|Apri originale
More actions|Altre azioni
Server unavailable|Server non disponibile
Request failed|Richiesta non riuscita
Request timed out|Tempo di richiesta scaduto
`);
PeaLanguage.add(`
Stopped|Fermato
Paused · last readings|In pausa · ultime letture
Android instrument access unavailable|Accesso agli strumenti Android non disponibile
Precise location permission required|Autorizzazione posizione precisa necessaria
Physical activity permission required|Autorizzazione attività fisica necessaria
Sensor unavailable|Sensore non disponibile
Waiting for heading · hold top edge away from vertical|In attesa della direzione · non tenere il bordo superiore verticale
Compass sensors unavailable|Sensori bussola non disponibili
Waiting for magnetic field|In attesa del campo magnetico
Gyroscope unavailable|Giroscopio non disponibile
Magnetometer unavailable|Magnetometro non disponibile
Waiting for gravity|In attesa della gravità
Waiting for rotation|In attesa della rotazione
Barometer unavailable or waiting|Barometro non disponibile o in attesa
Waiting for linear acceleration|In attesa dell'accelerazione lineare
Waiting for readings|In attesa di misure
Waiting|In attesa
Fix|Posizione acquisita
Spectral peak|Picco spettrale
Peak amplitude|Ampiezza picco
RMS level|Livello RMS
Input|Ingresso
Clipping|Saturazione
Clipping detected|Saturazione rilevata
Peak level|Livello di picco
Estimated SPL|SPL stimato
Permission required · tap to retry|Autorizzazione necessaria · tocca per riprovare
Enter a reference from 0 to 150 dB SPL|Inserisci un riferimento da 0 a 150 dB SPL
Opening camera…|Apertura fotocamera…
Camera disconnected.|Fotocamera scollegata.
Point the camera at a code.|Inquadra un codice.
Unable to scan camera. Try an image.|Impossibile scansionare con la fotocamera. Prova con un'immagine.
Camera permission denied. Import an image instead.|Autorizzazione fotocamera negata. Importa un'immagine.
Camera unavailable. Import an image instead.|Fotocamera non disponibile. Importa un'immagine.
Reading image…|Lettura immagine…
No readable code found.|Nessun codice leggibile trovato.
Unable to read image.|Impossibile leggere l'immagine.
Write tag|Scrivi tag
Invalid scan result.|Risultato scansione non valido.
Save as|Salva come
Saved.|Salvato.
Saved to library.|Salvato nella libreria.
No saved tags or messages.|Nessun tag o messaggio salvato.
Unable to save: local storage is full or unavailable.|Impossibile salvare: memoria locale piena o non disponibile.
Replace the existing NDEF message on the next tag?|Sostituire il messaggio NDEF esistente sul prossimo tag?
Emulation supports NDEF messages up to 2048 bytes.|L'emulazione supporta messaggi NDEF fino a 2048 byte.
Scanning ·|Scansione ·
Detected ·|Rilevato ·
bytes|byte
records|record
tags|tag
Selection|Selezione
Play selection|Riproduci selezione
Pause selection|Sospendi selezione
Pause preview|Sospendi anteprima
Pause audio|Sospendi audio
Preparing video locally…|Preparazione locale video…
No video captured.|Nessun video acquisito.
Video recording unavailable.|Registrazione video non disponibile.
Unable to record video.|Impossibile registrare video.
Unable to play selection.|Impossibile riprodurre la selezione.
Unable to prepare media.|Impossibile preparare il media.
Unable to open media.|Impossibile aprire il media.
Unable to resume preview. Reopen the media.|Impossibile riprendere l'anteprima. Riapri il media.
Unable to export subtitles.|Impossibile esportare sottotitoli.
Invalid media output.|Risultato media non valido.
Local media server could not be reached. Retry the edit.|Server multimediale locale non raggiungibile. Riprova la modifica.
Media download interrupted. Retry the edit.|Download del media interrotto. Riprova la modifica.
Unable to read the selected file. Choose a locally available copy.|Impossibile leggere il file selezionato. Scegli una copia disponibile in locale.
Output:|Risultato:
`);
PeaLanguage.add(`
Another export is in progress.|È già in corso un'esportazione.
Unable to start export.|Impossibile avviare l'esportazione.
Unable to prepare export.|Impossibile preparare l'esportazione.
Unable to open export.|Impossibile aprire l'esportazione.
Unable to open the document picker.|Impossibile aprire il selettore documenti.
Export cancelled.|Esportazione annullata.
Unable to write the selected document.|Impossibile scrivere il documento selezionato.
Copy article link|Copia link articolo
Mark this category as read?|Segnare questa categoria come letta?
Mark all articles as read?|Segnare tutti gli articoli come letti?
Changing the feed URL removes articles from the old URL, including saved articles. Continue?|Cambiare l'URL del feed rimuove gli articoli del vecchio URL, inclusi quelli salvati. Continuare?
Replace the RSS database with this backup? A local recovery copy will be kept.|Sostituire il database RSS con questo backup? Verrà conservata una copia di recupero locale.
Subpage title|Titolo sottopagina
Find a note to link|Cerca una nota da collegare
Template name|Nome modello
Image URL (or leave empty to attach a file)|URL immagine (o lascia vuoto per allegare un file)
Video or YouTube URL|URL video o YouTube
Web URL|URL web
Audio title|Titolo audio
Replace current subtitles with automatic transcription?|Sostituire i sottotitoli correnti con la trascrizione automatica?
Delete this saved item?|Eliminare questo elemento salvato?
Discard the current NDEF draft?|Scartare la bozza NDEF corrente?
Format an unformatted tag? Existing data may be lost.|Formattare il tag non formattato? I dati esistenti potrebbero andare persi.
`);
PeaLanguage.add(`
Note filters|Filtri note
Read tag|Leggi tag
Subscriptions|Iscrizioni
Subscriptions (OPML)|Iscrizioni (OPML)
Tap to open · Hold for folder options|Tocca per aprire · tieni premuto per le opzioni cartella
Tap to edit · Hold for feed options|Tocca per modificare · tieni premuto per le opzioni feed
Folder actions|Azioni cartella
Feed options|Opzioni feed
Inspect saved tag|Ispeziona tag salvato
Preparing backup…|Preparazione backup…
Backup exported.|Backup esportato.
Backup download started.|Download backup avviato.
Restoring…|Ripristino…
notes restored|note ripristinate
feeds|feed
articles restored|articoli ripristinati
article|articolo
articles|articoli
unread|non letti
Resolve recovery drafts and unsaved recordings before restoring|Risolvi le bozze recuperate e le registrazioni non salvate prima del ripristino
`);
PeaLanguage.add(`
Paused · no reading|In pausa · nessuna lettura
Compass with magnetic north needle and fixed heading index|Bussola con ago del nord magnetico e indice fisso
Compass case and fixed index; heading unavailable|Cassa della bussola e indice fisso; direzione non disponibile
Level bubble, central scale ±10 degrees|Bolla della livella, scala centrale ±10 gradi
Level housing; waiting for gravity|Cassa della livella; in attesa della gravità
Phone outline; orientation unavailable|Sagoma del telefono; orientamento non disponibile
Device orientation wireframe|Modello a filo dell'orientamento del dispositivo
Spectrum axes; waiting for audio|Assi dello spettro; in attesa dell'audio
Live spectrum amplitude dBFS versus frequency|Spettro in tempo reale: ampiezza dBFS per frequenza
Accent = used in fix|Accento = usato per la posizione
Hz · logarithmic|Hz · logaritmico
Low magnetic accuracy|Precisione magnetica bassa
Relative|Relativo
Magnetic|Magnetico
Up|Alto
Open image|Apri immagine
Open video|Apri video
Open audio|Apri audio
`);
PeaLanguage.add(`
Details|Dettagli
Resume measurement|Riprendi misura
`);
PeaLanguage.add(`
Spinner|Bottiglia
Bottle|Bottiglia
Spin wheel|Gira bottiglia
Wheel sectors|Settori ruota
Slots|Settori
Fewer slots|Meno settori
More slots|Più settori
Shake to spin|Scuoti per girare
Wheel spinning|Ruota in movimento
Ready to spin|Pronta a girare
Spinning…|In rotazione…
Tap, swipe or shake to spin.|Tocca, scorri o scuoti per girare.
Tap or swipe to spin.|Tocca o scorri per girare.
Spin interrupted. Spin again.|Rotazione interrotta. Gira di nuovo.
`);
PeaLanguage.add(`
Points|Punti
Save here|Salva qui
Guide|Guida
Unnamed point|Punto senza nome
Point unavailable|Punto non disponibile
Link point|Collega punto
No points|Nessun punto
Edit point|Modifica punto
Edit folder|Modifica cartella
Delete this point?|Eliminare questo punto?
Delete folder? Points become unfiled.|Eliminare la cartella? I punti resteranno senza cartella.
Location fix expired|Posizione scaduta
Android location unavailable|Posizione Android non disponibile
Estimated accuracy|Precisione stimata
Nearby|Nelle vicinanze
Within estimated location uncertainty|Entro l’incertezza stimata della posizione
Straight-line distance|Distanza in linea d’aria
Heading unavailable|Direzione non disponibile
Tap Start to measure|Tocca Avvia per misurare
Stop recording first|Prima termina la registrazione
Includes Notes and Points.|Include Note e Punti.
`);
PeaLanguage.add(`
Compare|Confronta
Clear reference|Cancella riferimento
Use the same edge, pointing the same way.|Usa lo stesso bordo, orientato nello stesso verso.
Hold steady|Tieni fermo
Aligned|Allineato
`);
PeaLanguage.add(`
Measurements|Misure
Saved measurements|Misure salvate
Room Decay|Riverbero
Pulse|Battito
Breathing Tempo|Ritmo respiratorio
Voice Hold|Tenuta vocale
Optical pulse rate|Frequenza del battito ottico
Voiced duration · pitch|Durata della voce · frequenza
Place the phone and clap three times from the same position, only when ready.|Posiziona il telefono e batti le mani tre volte dallo stesso punto, solo quando è pronto.
Lightly cover the rear camera with a fingertip. Remove it if the phone becomes warm.|Copri delicatamente la fotocamera posteriore con un dito. Rimuovilo se il telefono si scalda.
Wait for the prompt, then sustain a comfortable vowel at a steady distance.|Attendi il segnale, poi pronuncia una vocale a lungo senza sforzo, a distanza costante.
Progress|Avanzamento
Preparing measurement|Preparazione misura
Preparing camera|Preparazione fotocamera
Measuring ambient noise|Misurazione rumore ambientale
Ready for clap|Pronto per il battito di mani
Measuring decay|Misurazione decadimento
Clap accepted|Battito accettato
Clap rejected · repeat|Battito scartato · ripeti
Insufficient decay · repeat|Decadimento insufficiente · ripeti
Insufficient accepted claps|Battiti accettati insufficienti
Ready for voice|Pronto per la voce
Sustain vowel|Mantieni la vocale
Insufficient voiced signal|Segnale vocale insufficiente
Measurement complete|Misura completata
Let exposure settle|Attendi la stabilizzazione dell’esposizione
Cover lens|Copri l’obiettivo
Hold still|Resta fermo
Measuring pulse|Misurazione battito
Insufficient optical signal|Segnale ottico insufficiente
Repeat capture|Ripeti acquisizione
Rear camera with torch required|Serve una fotocamera posteriore con torcia
Low-resolution camera unavailable|Fotocamera a bassa risoluzione non disponibile
Camera interrupted|Fotocamera interrotta
Android measurement unavailable|Misura Android non disponibile
Measurement unavailable|Misura non disponibile
Energy decay · dB|Decadimento energetico · dB
Pitch deviation · cents|Deviazione frequenza · cent
Optical pulse waveform|Forma d’onda del battito
Respiratory motion · detected cycles|Movimento respiratorio · cicli rilevati
Accepted claps|Battiti accettati
Decay curve|Curva di decadimento
Last accepted clap|Ultimo battito accettato
Voiced duration|Durata della voce
Median pitch|Frequenza mediana
Accepted cycles|Cicli accettati
midrange|frequenze medie
breaths/min|respiri/min
Finish|Termina
Include derived trace|Includi traccia derivata
Saved measurement|Misura salvata
No saved measurements|Nessuna misura salvata
Delete saved measurement?|Eliminare la misura salvata?
unprocessed_reported|ingresso dichiarato non elaborato
microphone_processed|microfono con possibile elaborazione
motion_sensor|sensore movimento
image_motion_only|solo movimento immagine
three_claps|tre battiti
yin|YIN
regional_agreement|concordanza regionale
optical_flow|flusso ottico
Includes Notes, Points and saved measurements.|Include Note, Punti e misure salvate.
Restore replaces Notes and, if included, Points and saved measurements. Export your current backup first.|Il ripristino sostituisce Note e, se inclusi, Punti e misure salvate. Esporta prima il backup corrente.
`);
PeaLanguage.add(`
Saved locations · guidance|Punti salvati · guida
True north|Nord geografico
`);
PeaLanguage.add(`
Finding position|Ricerca posizione
Move into open sky|Spostati all’aperto
Improving accuracy|Miglioramento precisione
Ready to save|Pronto per salvare
Combined estimated uncertainty|Incertezza stimata combinata
Saved point accuracy is low|Punto salvato poco preciso
`);
PeaLanguage.add(`
Magnetic localization|Localizzazione magnetica
Locate a magnetic source|Localizza una sorgente magnetica
Save marker|Salva riferimento
Marker width|Larghezza riferimento
Print the marker on paper, measure its black square and keep it fixed above the source. Move the phone slowly at two heights, keeping its angle steady.|Stampa il riferimento su carta, misura il quadrato nero e tienilo fisso sopra la sorgente. Sposta lentamente il telefono a due altezze, mantenendo lo stesso angolo.
Marker camera preview|Anteprima riferimento
Scan positions and estimated source|Posizioni rilevate e sorgente stimata
Fit source|Localizza sorgente
Camera-referenced position. Sensor offset can shift the estimate.|Posizione riferita alla fotocamera. La distanza del sensore dalla fotocamera può spostare la stima.
Place the printed marker over the scan region|Posiziona il riferimento stampato sulla zona da esplorare
Enter marker width between 50 and 200 mm|Inserisci una larghezza tra 50 e 200 mm
Keep the whole marker visible|Mantieni visibile tutto il riferimento
Keep the phone parallel to the marker|Mantieni il telefono parallelo al riferimento
Scan marker|Inquadra riferimento
Move to another position|Spostati in un altro punto
Move slowly around the marker|Muoviti lentamente attorno al riferimento
Fit source or collect more positions|Localizza o acquisisci altre posizioni
Fitting source|Calcolo sorgente
Collect more positions|Acquisisci altre posizioni
Scan wider and at two heights|Esplora una zona più ampia a due altezze
Magnetic variation too small|Variazione magnetica insufficiente
No stable magnetic source|Nessuna sorgente stabile
Source not resolved|Sorgente non localizzata
Strong fit|Buona corrispondenza
Moderate fit|Corrispondenza moderata
Depth from marker|Profondità dal riferimento
Dipole axis|Asse del dipolo
Validation residual|Residuo di validazione
Calibrated rear camera unavailable|Fotocamera posteriore calibrata non disponibile
Camera calibration unavailable|Calibrazione fotocamera non disponibile
Magnetometer unavailable|Magnetometro non disponibile
Magnetometer saturated|Magnetometro saturo
Magnetometer accuracy low|Precisione magnetometro bassa
Scan timed out|Scansione terminata
`);
PeaLanguage.add(`
Walk straight|Vai dritto
Turn right|Gira a destra
Turn left|Gira a sinistra
Turn around|Girati
Look around here|Cerca qui intorno
Heading unavailable · turn phone gently|Direzione non disponibile · ruota lentamente il telefono
Hold the phone in front of you, top edge away when flat or screen facing you when upright. Turn your body until the arrow points up. Walk straight along a safe path.|Tieni il telefono davanti a te, con il bordo superiore in avanti se è orizzontale o lo schermo verso di te se è verticale. Ruota il corpo finché la freccia punta in alto. Cammina dritto lungo un percorso sicuro.
Cover rear camera with fingertip|Copri la fotocamera posteriore con un dito
Spin|Gira
Spinning bottle|Bottiglia in rotazione
Bottle direction|Direzione bottiglia
Direction|Direzione
Magnet finder|Cerca magneti
Find changes in magnetic strength|Rileva variazioni del campo magnetico
Tap Zero away from the magnet, then sweep the phone.|Tocca Azzera lontano dal magnete, poi sposta il telefono.
Sweep slowly. Larger changes indicate a magnetic anomaly.|Muoviti lentamente. Variazioni maggiori indicano un’anomalia magnetica.
Find a source in 3D using known scan positions. For a quick sweep, use Magnet finder.|Localizza una sorgente in 3D usando posizioni note. Per una ricerca rapida, usa Cerca magneti.
Reference size|Dimensione riferimento
Reference size · 100 mm|Dimensione riferimento · 100 mm
The camera tracks where the phone is. The measured square converts image size to centimetres. Change only if the printed square is not 100 mm.|La fotocamera rileva la posizione del telefono. Il quadrato misurato converte l’immagine in centimetri. Modifica solo se il quadrato stampato non misura 100 mm.
Print at 100% scale. Place the paper over the area. Keep the whole square visible and scan slowly at two heights.|Stampa in scala 100%. Posiziona il foglio sulla zona. Inquadra tutto il quadrato e spostati lentamente a due altezze.
3D source position · camera reference|Posizione 3D · riferimento visivo
`);
PeaLanguage.add(`
Magnetics|Magnetismo
Field · Finder · AC · Locate|Campo · Ricerca · CA · Localizza
Magnetic modes|Modalità magnetiche
Field|Campo
Finder|Ricerca
AC|CA
Locate|Localizza
AC field RMS|Campo alternato RMS
Collecting magnetic samples|Acquisizione campioni magnetici
Insufficient magnetic sampling rate|Frequenza di campionamento insufficiente
Hold still near the area to scan.|Tieni fermo il telefono vicino alla zona da esplorare.
AC magnetic field at 50 and 60 Hz|Campo magnetico alternato a 50 e 60 Hz
Relative magnetic field|Campo magnetico relativo
Absolute magnetic field vector in phone coordinates.|Vettore del campo magnetico assoluto negli assi del telefono.
Measures 50/60 Hz magnetic field, not electrical current. A low reading does not establish that a wire is safe.|Misura il campo magnetico a 50/60 Hz, non la corrente elettrica. Una lettura bassa non indica che un cavo sia sicuro.
Find a source in 3D using known scan positions. For a quick sweep, use Finder.|Localizza una sorgente in 3D usando posizioni note. Per una ricerca rapida, usa Ricerca.
`);
PeaLanguage.add(`
Navigation|Navigazione
Compass · GPS · Points|Bussola · GPS · Punti
Absolute|Assoluta
Absolute · Compare · 3D|Assoluta · Confronto · 3D
Acceleration · Rotation · Vibration|Accelerazione · Rotazione · Vibrazione
Acoustics|Acustica
Level · Spectrum · Room Decay|Livello · Spettro · Riverbero
Voice|Voce
Hold · Pitch|Tenuta · Frequenza
Speak or sing a steady note.|Parla o canta una nota stabile.
Waiting for stable pitch|In attesa di una frequenza stabile
Fundamental frequency|Frequenza fondamentale
Fundamental frequency · Hz|Frequenza fondamentale · Hz
`);
PeaLanguage.add(`
Heart|Cuore
Chest vibrations · heart rate|Vibrazioni del torace · frequenza cardiaca
Phone resting on chest|Telefono appoggiato sul torace
Lie on your back. Rest the phone on your sternum, screen up, top toward your head. Release your hands and breathe normally.|Sdraiati sulla schiena. Appoggia il telefono sullo sterno con lo schermo in alto e il bordo superiore verso la testa. Lascia libere le mani e respira normalmente.
Settling|Stabilizzazione
Accelerometer unavailable|Accelerometro non disponibile
Sensor capture interrupted|Acquisizione sensori interrotta
Sampling limit reached|Limite campioni raggiunto
Heart analysis failed|Analisi cardiaca non riuscita
Insufficient cardiac signal|Segnale cardiaco insufficiente
Cardiac signals disagree|Segnali cardiaci discordanti
Reposition and retry|Riposiziona e riprova
Strong mechanical signal|Buon segnale meccanico
Usable mechanical signal|Segnale meccanico utilizzabile
Recording duration|Durata registrazione
Accelerometer sample rate|Frequenza accelerometro
Gyroscope sample rate|Frequenza giroscopio
Timestamp anomalies|Anomalie temporali
Usable recording|Registrazione utilizzabile
Reference sensor|Sensore di riferimento
Sensor agreement|Concordanza sensori
Single sensor|Sensore singolo
Accepted intervals|Intervalli accettati
Uncertain intervals|Intervalli incerti
Mean beat interval|Intervallo medio tra battiti
Linear vibration|Vibrazione lineare
Rotational vibration|Vibrazione rotazionale
Mechanical waveform and detected beats|Traccia meccanica e battiti rilevati
Mechanical beat estimate. No ECG comparison has been established for this instrument.|Stima meccanica dei battiti. Il confronto con ECG non è ancora stato eseguito per questo strumento.
Export recording|Esporta registrazione
`);
PeaLanguage.add(`
Mechanical · Optical · Acoustic|Meccanico · Ottico · Acustico
Mechanical|Meccanico
Optical|Ottico
Acoustic|Acustico
Heart sounds|Suoni cardiaci
Rest the microphone opening gently against your chest. Keep still and breathe normally.|Appoggia delicatamente l’apertura del microfono al torace. Resta fermo e respira normalmente.
Heart sounds recorded|Suoni registrati
Weak acoustic signal|Segnale acustico debole
Insufficient recording|Registrazione insufficiente
Heart sound envelope · RMS|Inviluppo dei suoni cardiaci · RMS
Listening band|Banda di ascolto
Analysis band|Banda di analisi
Audio sample rate|Frequenza audio
Filtered microphone recording. Cardiac phase timing is not calculated.|Registrazione filtrata del microfono. I tempi delle fasi cardiache non vengono calcolati.
Export audio|Esporta audio
Keep raw samples for next capture|Conserva i campioni grezzi per la prossima acquisizione
Export result|Esporta risultato
Invalid recording|Registrazione non valida
`);
PeaLanguage.add(`
Comms|Comunicazioni
Bluetooth · Morse|Bluetooth · Morse
Bluetooth mesh · Offline messages|Mesh Bluetooth · Messaggi offline
One anonymous offline room. Exchange fresh public keys with every participant before joining.|Una stanza anonima offline. Scambia nuove chiavi pubbliche con ogni partecipante prima di entrare.
Create session|Crea sessione
End session|Termina sessione
Your public key|La tua chiave pubblica
Your key fingerprint|Impronta della tua chiave
Participant public key|Chiave pubblica del partecipante
Paste public key|Incolla chiave pubblica
Copy public key|Copia chiave pubblica
Share by NFC|Condividi via NFC
Receive by NFC|Ricevi via NFC
Verify key|Verifica chiave
Trust public key|Considera attendibile la chiave pubblica
Trusted public keys|Chiavi pubbliche attendibili
Compare this fingerprint with the other phone through a trusted channel.|Confronta questa impronta con l'altro telefono tramite un canale fidato.
For NFC, one phone shares and the other receives. Swap roles for the return tap. Keep both screens unlocked.|Per NFC, un telefono condivide e l'altro riceve. Inverti i ruoli per il secondo tocco. Mantieni entrambi gli schermi sbloccati.
No names or saved history. Delivery is not confirmed. Messages expire locally after 15 minutes. The session ends after one hour or when you leave.|Nessun nome o cronologia salvata. La consegna non è confermata. I messaggi scadono localmente dopo 15 minuti. La sessione termina dopo un'ora o quando esci.
Join room|Entra nella stanza
Room|Stanza
Generating ephemeral key…|Generazione chiave effimera…
Unable to generate public key|Impossibile generare la chiave pubblica
Exchange public keys|Scambia chiavi pubbliche
Public key trusted|Chiave pubblica attendibile
Public key copied|Chiave pubblica copiata
Compare the fingerprint before trusting.|Confronta l'impronta prima di confermare.
Invalid public key|Chiave pubblica non valida
Unsupported public key|Chiave pubblica non supportata
Invalid public key certification|Certificazione della chiave pubblica non valida
Public key changed|Chiave pubblica modificata
This is your own public key|Questa è la tua chiave pubblica
Room member limit reached|Limite di partecipanti raggiunto
Import a public key first|Importa prima una chiave pubblica
Session expired. Create a new key.|Sessione scaduta. Crea una nuova chiave.
Try again shortly|Riprova tra poco
Tap Create session|Tocca Crea sessione
Create a session first|Crea prima una sessione
Ready to share. Tap the receiving phone.|Pronto a condividere. Avvicina il telefono ricevente.
Ready to receive. Tap the sharing phone.|Pronto a ricevere. Avvicina il telefono che condivide.
Public key received. Verify and import.|Chiave pubblica ricevuta. Verifica e importa.
Not a communicator public key|Non è una chiave pubblica di Comunicatore
NFC exchange timed out|Tempo per lo scambio NFC scaduto
NFC exchange unavailable|Scambio NFC non disponibile
Stop NFC|Ferma NFC
Enable NFC|Attiva NFC
Enable Bluetooth|Attiva Bluetooth
On one phone select Share by NFC; on the other select Receive by NFC. Keep both unlocked and touch their NFC areas. Compare fingerprints, then trust. Repeat with the roles reversed for private messages.|Su un telefono seleziona Condividi via NFC, sull’altro Ricevi via NFC. Mantienili sbloccati e avvicina le aree NFC. Confronta le impronte digitali, poi conferma la fiducia. Inverti i ruoli per i messaggi privati.
No compatible key received. Reposition both phones and retry.|Nessuna chiave compatibile ricevuta. Riposiziona entrambi i telefoni e riprova.
Session expired. Join again.|Sessione scaduta. Entra di nuovo.
nearby devices detected|dispositivi vicini rilevati
nearby device detected|dispositivo vicino rilevato
Recent Bluetooth exchange completed|Scambio Bluetooth completato di recente
Searching for nearby devices|Ricerca dispositivi vicini
Bluetooth session active|Sessione Bluetooth attiva
Enable location for Bluetooth discovery|Attiva la posizione per la ricerca Bluetooth
Bluetooth LE unavailable|Bluetooth LE non disponibile
Unable to start communicator|Impossibile avviare Comunicatore
Bluetooth connection interrupted|Connessione Bluetooth interrotta
Bluetooth advertising unavailable|Trasmissione Bluetooth non disponibile
Bluetooth discovery unavailable|Ricerca Bluetooth non disponibile
Room active|Stanza attiva
Message queued|Messaggio in coda
Room message limit reached|Limite messaggi raggiunto
Message too long|Messaggio troppo lungo
You|Tu
Message|Messaggio
Send|Invia
`);
PeaLanguage.add(`
One offline room with a random group key and temporary usernames. Persistent contact keys are only used for private messages.|Una stanza offline con una chiave di gruppo casuale e nomi temporanei. Le chiavi permanenti dei contatti sono utilizzate solo per i messaggi privati.
Temporary username|Nome temporaneo
First exchange group public keys with every participant. Then one participant creates the group key and sends an encrypted invitation to each other participant.|Scambia prima le chiavi pubbliche di gruppo con ogni partecipante. Poi un partecipante crea la chiave di gruppo e invia un invito cifrato a ciascuno degli altri.
Exchange type|Tipo di scambio
Temporary group public key|Chiave pubblica temporanea di gruppo
Encrypted group invitation|Invito di gruppo cifrato
Persistent private contact key|Chiave permanente per contatti privati
Invitation recipient|Destinatario dell'invito
Generate invitation|Genera invito
Accept invitation|Accetta invito
Encrypted invitation|Invito cifrato
Your persistent public key|La tua chiave pubblica permanente
Received invitation|Invito ricevuto
Contact public key|Chiave pubblica del contatto
Paste encrypted invitation|Incolla invito cifrato
Saved private contacts|Contatti privati salvati
Remove contact|Rimuovi contatto
Create group key|Crea chiave di gruppo
Group key ready. Membership is locked.|Chiave di gruppo pronta. I partecipanti sono bloccati.
Group key not yet established.|Chiave di gruppo non ancora stabilita.
Trusted group keys|Chiavi di gruppo attendibili
Send to|Invia a
Entire room|Tutta la stanza
Private|Privato
Only the selected contact can read this private message. The contact must be in this room.|Solo il contatto selezionato può leggere questo messaggio privato. Deve essere nella stanza.
No saved chat history. Delivery is not confirmed. Messages expire locally after 15 minutes. The session ends after one hour or when you leave.|Nessuna cronologia salvata. La consegna non è confermata. I messaggi scadono localmente dopo 15 minuti. La sessione termina dopo un'ora o quando esci.
Share your persistent identity only with contacts you trust. It is not broadcast in the room.|Condividi la tua identità permanente solo con contatti fidati. Non viene trasmessa nella stanza.
The host generates a separate encrypted invitation for each verified group member.|L'ospitante genera un invito cifrato separato per ogni membro verificato del gruppo.
Group public keys and usernames change each session.|Le chiavi pubbliche e i nomi di gruppo cambiano a ogni sessione.
Group key created. Share invitations.|Chiave di gruppo creata. Condividi gli inviti.
Unable to create group key|Impossibile creare la chiave di gruppo
Group invitation ready|Invito di gruppo pronto
Unable to create invitation|Impossibile creare l'invito
Group invitation accepted|Invito di gruppo accettato
Invalid invitation or group roster mismatch|Invito non valido o elenco del gruppo non corrispondente
Invalid group invitation|Invito di gruppo non valido
Group key required|È necessaria la chiave di gruppo
Group membership locked|Partecipanti del gruppo bloccati
Contact limit reached|Limite di contatti raggiunto
Contact removed|Contatto rimosso
Unable to save contacts|Impossibile salvare i contatti
Unable to load or generate identity|Impossibile caricare o generare l'identità
Unknown contact|Contatto sconosciuto
Unable to send message|Impossibile inviare il messaggio
Generate and send every invitation before joining.|Genera e invia ogni invito prima di entrare.
Copied|Copiato
Setup retained for a short text exchange.|Configurazione conservata per un breve scambio di testo.
Setup expired. Create a new session.|Configurazione scaduta. Crea una nuova sessione.
`);

PeaLanguage.add(`
Everyone|Tutti
Join Everyone|Entra in Tutti
Tap Join Everyone|Tocca Entra in Tutti
Ready to join public room|Pronto per la stanza pubblica
Join Everyone to chat with nearby Communicator users. Public messages are not confidential. Tap phones to unlock private rooms and groups.|Entra in Tutti per chattare con gli utenti di Comunicatore nelle vicinanze. I messaggi pubblici non sono riservati. Avvicina i telefoni per sbloccare stanze e gruppi privati.
Touch devices|Avvicina dispositivi
One phone shares its contact key and the other receives. Compare fingerprints, confirm, then swap roles and tap again.|Un telefono condivide la chiave di contatto e l'altro la riceve. Confronta le impronte, conferma, poi inverti i ruoli e avvicina di nuovo i telefoni.
Your persistent key fingerprint|Impronta della tua chiave permanente
Trust touched contact|Conferma contatto NFC
Touched contact trusted|Contatto NFC attendibile
NFC verification expired|Verifica NFC scaduta
New touched group|Nuovo gruppo NFC
Choose at least two touched contacts. Each gets an encrypted invitation.|Scegli almeno due contatti NFC. Ognuno riceve un invito cifrato.
Create group|Crea gruppo
Group invitations|Inviti di gruppo
Invited by|Invitato da
Decline|Rifiuta
New group invitation|Nuovo invito di gruppo
Group created; invitations queued|Gruppo creato; inviti in coda
Select at least two touched contacts|Seleziona almeno due contatti NFC
Unable to accept invitation|Impossibile accettare l'invito
Invitation declined|Invito rifiutato
Leave group|Esci dal gruppo
Leave group?|Uscire dal gruppo?
Group left|Gruppo abbandonato
Forget contact|Dimentica contatto
Forget contact and leave its groups?|Dimenticare il contatto e lasciare i relativi gruppi?
Public room: anyone nearby can read and join.|Stanza pubblica: chiunque nelle vicinanze può leggere e partecipare.
Private room: encrypted to this touched contact.|Stanza privata: cifrata per questo contatto NFC.
Touched group: only holders of this group's key can read.|Gruppo NFC: solo chi possiede la chiave del gruppo può leggere.
No saved chat history. Delivery is not confirmed. Messages expire locally after 15 minutes; group keys are discarded at session end.|Nessuna cronologia salvata. La consegna non è confermata. I messaggi scadono localmente dopo 15 minuti; le chiavi dei gruppi vengono eliminate alla fine della sessione.
`);
PeaLanguage.add(`
Join Everyone to chat with nearby Communicator users over encrypted Bluetooth. Anyone who joins can read Everyone. Touch devices for private rooms and groups.|Entra in Tutti per chattare con gli utenti di Comunicatore nelle vicinanze tramite Bluetooth cifrato. Chiunque entri può leggere Tutti. Avvicina i dispositivi per stanze e gruppi privati.
Your temporary key fingerprint|Impronta della tua chiave temporanea
Everyone: encrypted Bluetooth links; anyone who joins can read.|Tutti: collegamenti Bluetooth cifrati; chiunque entri può leggere.
Nothing is saved by Communicator. Keys, contacts, rooms, drafts and chat history are discarded when the session ends or the app is backgrounded. Delivery is not confirmed.|Comunicatore non salva nulla. Chiavi, contatti, stanze, bozze e cronologia vengono eliminati al termine della sessione o quando l'app passa in secondo piano. La consegna non è confermata.
Unable to generate session keys|Impossibile generare le chiavi di sessione
Unable to remove old Communicator storage|Impossibile rimuovere i vecchi dati di Comunicatore
Unable to trust contact|Impossibile confermare il contatto
`);
PeaLanguage.add(`
All my rooms|Tutte le mie stanze
Private and groups|Private e gruppi
My groups|I miei gruppi
No joined rooms|Nessuna stanza attiva
No joined rooms. Choose All my rooms to see invitations.|Nessuna stanza attiva. Scegli Tutte le mie stanze per vedere gli inviti.
`);
PeaLanguage.add(`
Room filters|Filtri stanze
Rooms|Stanze
Open nearby room|Stanza aperta nelle vicinanze
NFC-verified contact|Contatto verificato via NFC
Members|Partecipanti
No messages|Nessun messaggio
Privacy|Privacy
`);
PeaLanguage.add(`
Offline Bluetooth chat.|Chat Bluetooth offline.
Open room|Stanza aperta
End-to-end encrypted|Cifratura end-to-end
Online|Online
Queued|In coda
Share, receive, verify. Swap roles and repeat.|Condividi, ricevi, verifica. Inverti i ruoli e ripeti.
Your fingerprint|La tua impronta
Select two or more contacts.|Seleziona almeno due contatti.
RAM only. Everyone is open to participants; private rooms are end-to-end encrypted. Messages expire after 15 minutes. End session or leave the app to erase the session. Delivery is not confirmed.|Solo RAM. Tutti è aperta ai partecipanti; le stanze private sono cifrate end-to-end. I messaggi scadono dopo 15 minuti. Termina la sessione o esci dall'app per cancellarla. Consegna non confermata.
`);
PeaLanguage.add(`
Unread|Non letti
Verify fingerprint|Verifica impronta
New direct message|Nuovo messaggio privato
`);
PeaLanguage.add(`
Contact added|Contatto aggiunto
Group created|Gruppo creato
Joined|Entrato
`);
PeaLanguage.add(`
Room details|Dettagli stanza
New messages|Nuovi messaggi
Session ends when you leave the app.|La sessione termina quando esci dall'app.
End session?|Terminare la sessione?
Choose image file|Scegli file immagine
Paste image URL|Incolla URL immagine
`);
PeaLanguage.add(`
Attach|Allega
Reply|Rispondi
Cancel reply|Annulla risposta
Delete for me|Elimina per me
Remove attachment|Rimuovi allegato
Attachment unavailable|Allegato non disponibile
Send attachment or text|Invia allegato o testo
`);
PeaLanguage.add(`
New private room|Nuova stanza privata
Create room|Crea stanza
Add member|Aggiungi membro
Member invited|Membro invitato
Unable to create room|Impossibile creare la stanza
`);
PeaLanguage.add(`
New room|Nuova stanza
Alerts|Avvisi
`);
PeaLanguage.add(`
Finish recording|Termina registrazione
Discard recording|Scarta registrazione
Recording unavailable|Registrazione non disponibile
Attachment too large|Allegato troppo grande
`);
PeaLanguage.add(`
GNSS sky hemisphere|Emisfero GNSS
`);
PeaLanguage.add(`
Morse|Morse
Receive|Ricevi
Sending|Invio
Sent|Inviato
Listening|Ascolto
Too bright|Troppa luce
Torch unavailable|Torcia non disponibile
`);
PeaLanguage.add(`
Morse medium|Mezzo Morse
Audio signal|Segnale audio
Light signal|Segnale luminoso
Preparing microphone|Preparazione microfono
Audio unavailable|Audio non disponibile
`);
PeaLanguage.add(`
Calibrating|Calibrazione
`);
PeaLanguage.add(`
Media unavailable|Media non disponibile
Return to the article list.|Torna all’elenco degli articoli.
Open original article|Apri l’articolo originale
Translate to English|Traduci in inglese
Translate to Italian|Traduci in italiano
Watch on YouTube|Guarda su YouTube
Seek|Posizione
`);
PeaLanguage.add(`
Open stream|Apri stream
Stream unavailable|Stream non disponibile
Widevine license URL|URL licenza Widevine
Use an HTTPS license URL|Usa un URL HTTPS per la licenza
`);
PeaLanguage.add(`
Magnetic world|Riferimento magnetico
Local world|Riferimento locale
Phone axes|Assi del telefono
Phone field axes|Campo negli assi del telefono
Magnetic field viewed from the phone; world reference when available, without position tracking.|Campo magnetico visto dal telefono; riferimento spaziale quando disponibile, senza rilevamento della posizione.
Magnetic reference|Riferimento magnetico
Local reference|Riferimento locale
`);
PeaLanguage.add(`
Down|Basso
`);
PeaLanguage.add(`
Screen inclination|Inclinazione rispetto allo schermo
`);
PeaLanguage.add(`
Transcript|Trascrizione
Block background|Sfondo blocco
No color|Nessun colore
Note block limit reached|Limite blocchi della nota raggiunto
Column block limit reached|Limite blocchi della colonna raggiunto
Image insertion target changed|Destinazione immagine modificata
Insertion target changed|Destinazione di inserimento modificata
Remove column item|Rimuovi elemento dalla colonna
Add table column|Aggiungi colonna tabella
Ungroup columns|Separa colonne
Insert below column group|Inserisci sotto il gruppo di colonne
Tap for block actions. Hold and drag to reorder the active block.|Tocca per le azioni del blocco. Tieni premuto e trascina per riordinare il blocco attivo.
Convert to paragraphs|Converti in paragrafi
Remove empty column|Rimuovi colonna vuota
Column|Colonna
columns|colonne
Columns|Colonne
Column layout is too large to change safely.|Layout delle colonne troppo grande per una modifica sicura.
Choose one, two or three columns without losing content.|Scegli una, due o tre colonne senza perdere il contenuto.
column|colonna
Column layout|Layout colonne
Finish or discard unsaved recordings before restoring|Completa o scarta le registrazioni non salvate prima del ripristino
Note changed in another view. Save as copy or reopen the saved note.|Nota modificata in un'altra vista. Salva come copia o riapri la nota salvata.
Note status|Stato nota
Save failed|Salvataggio non riuscito
Unsaved changes|Modifiche non salvate
Discard unsaved changes?|Scartare le modifiche non salvate?
Tap the circle to save changes without leaving. A filled circle means there are unsaved changes.|Tocca il cerchio per salvare senza uscire. Un cerchio pieno indica modifiche non salvate.
No matching block types|Nessun tipo di blocco corrispondente
Fewer block types|Meno tipi di blocco
None|Nessuno
Grey|Grigio
Pink|Rosa
Peach|Pesca
Yellow|Giallo
Lavender|Lavanda
Light grey|Grigio chiaro
Pastel pink|Rosa pastello
Pastel peach|Pesca pastello
Pastel yellow|Giallo pastello
Pastel green|Verde pastello
Pastel blue|Blu pastello
Pastel lavender|Lavanda pastello
`);
PeaLanguage.add(`
Find and replace|Trova e sostituisci
Find|Trova
Replace with|Sostituisci con
Match case|Maiuscole/minuscole
Show match|Mostra risultato
Replace all|Sostituisci tutto
No matches|Nessun risultato
Replacement too large|Sostituzione troppo grande
Block actions|Azioni blocco
Delete this note permanently?|Eliminare definitivamente questa nota?
`);
PeaLanguage.add(`
Color|Colore
Change block type|Cambia tipo di blocco
Insert below|Inserisci sotto
`);
PeaLanguage.add(`
Saved item actions|Azioni elemento salvato
Cancelled.|Annullato.
Cancelling…|Annullamento…
`);
PeaLanguage.add(`
Reset measurement|Azzera misurazione
`);
PeaLanguage.add(`
card|tessera
cards|tessere
item|elemento
items|elementi
folder|cartella
folders|cartelle
Card library data|Dati tessere
Name ascending|Nome crescente
Name descending|Nome decrescente
No matching cards.|Nessuna tessera corrispondente.
Export cards|Esporta tessere
Restore cards|Ripristina tessere
Invalid card library.|Archivio tessere non valido.
Invalid card folder.|Cartella tessere non valida.
Invalid saved card.|Tessera salvata non valida.
Invalid card backup.|Backup tessere non valido.
Card backup is too large.|Backup tessere troppo grande.
Content changed. Save again.|Contenuto modificato. Salva di nuovo.
Card changed in another view. Reopen it before saving.|Tessera modificata in un'altra vista. Riaprila prima di salvare.
Card library changed. Retry restore.|Archivio tessere modificato. Riprova il ripristino.
Replace all saved cards and folders with this backup?|Sostituire tutte le tessere e le cartelle con questo backup?
Unsupported or unreadable image header. Use PNG, JPEG, WebP, GIF or BMP.|Intestazione immagine non supportata o illeggibile. Usa PNG, JPEG, WebP, GIF o BMP.
Read a QR code or barcode using the camera.|Leggi un codice QR o a barre con la fotocamera.
Read a QR code or barcode from a local image.|Leggi un codice QR o a barre da un'immagine locale.
Stop scanning and release the camera.|Interrompi la scansione e libera la fotocamera.
Clear the current result.|Cancella il risultato corrente.
Copy the decoded content without saving a card.|Copia il contenuto decodificato senza salvare una tessera.
Open the generator with this content.|Apri il generatore con questo contenuto.
Open a card editor. Nothing is stored until you save.|Apri l'editor della tessera. Nulla viene memorizzato prima del salvataggio.
Choose the QR error correction level.|Scegli il livello di correzione degli errori QR.
Clear the generator input and preview.|Cancella il contenuto e l'anteprima del generatore.
Show the scannable code in a full-screen view.|Mostra il codice leggibile a schermo intero.
Export the current code as a PNG image.|Esporta il codice corrente come immagine PNG.
Compare actual encoded samples and select a format.|Confronta esempi di codici reali e seleziona un formato.
Rotate the enlarged display without changing the saved code.|Ruota la vista ingrandita senza modificare il codice salvato.
Return to the previous preview.|Torna all'anteprima precedente.
Close the QR options.|Chiudi le opzioni QR.
Read a QR code or barcode using the camera or an image.|Leggi un codice QR o a barre con la fotocamera o un'immagine.
Create a code from your content.|Crea un codice dal tuo contenuto.
Browse saved cards and folders.|Sfoglia tessere e cartelle salvate.
Return to the card collection.|Torna alla raccolta di tessere.
Export or explicitly replace the saved card library using a JSON backup.|Esporta o sostituisci esplicitamente l'archivio tessere tramite backup JSON.
Sort by name from A to Z.|Ordina per nome dalla A alla Z.
Sort by name from Z to A.|Ordina per nome dalla Z alla A.
Search the current folder, or all cards from the root. Tap again to clear and close.|Cerca nella cartella corrente o in tutte le tessere dalla raccolta. Tocca di nuovo per cancellare e chiudere.
Create a card in the current folder.|Crea una tessera nella cartella corrente.
Create a folder for saved cards.|Crea una cartella per le tessere salvate.
Validate and store the edited card.|Convalida e salva la tessera modificata.
Close the card editor without saving.|Chiudi l'editor della tessera senza salvare.
Show the saved code in full screen.|Mostra il codice salvato a schermo intero.
Return to the card list.|Torna all'elenco delle tessere.
Close the contextual actions.|Chiudi le azioni contestuali.
`);
PeaLanguage.add(`
Unable to decode image. Retry.|Impossibile decodificare l’immagine. Riprova.
Image scan timed out.|Tempo limite scansione immagine superato.
`);
PeaLanguage.add(`
Low: least redundancy, more room for content.|Bassa: meno ridondanza, più spazio per il contenuto.
Medium: balanced error correction.|Media: correzione degli errori bilanciata.
Quartile: stronger error correction, less room for content.|Quartile: correzione più forte, meno spazio per il contenuto.
High: most redundancy, least room for content.|Alta: massima ridondanza, minimo spazio per il contenuto.
The equivalent UPC-A and EAN-13 representations differ by a leading zero.|Le rappresentazioni equivalenti UPC-A ed EAN-13 differiscono per uno zero iniziale.
Choose where the card will be stored when saved.|Scegli dove salvare la tessera.
`);
PeaLanguage.add(`
Change the app theme.|Cambia il tema dell’app.
`);
PeaLanguage.add(`
Instruments|Strumenti di misura
No instruments yet|Nessuno strumento
Back to categories|Torna alle categorie
Motion & mechanics|Moto e meccanica
Space & geometry|Spazio e geometria
Magnetism|Magnetismo
Optics & imaging|Ottica e immagini
Radio & signals|Radio e segnali
Electricity & energy|Elettricità ed energia
Time & frequency|Tempo e frequenza
Statistics & information|Statistica e informazione
Multivariate analysis|Analisi multivariata
`);
PeaLanguage.add(`
Interaction|Interazione
System state|Stato del sistema
Base measurements|Misure di base
No base measurements|Nessuna misura di base
Back to measurements|Torna alle misure
Catalog ID|ID catalogo
Unit|Unità
Output type|Tipo di risultato
Recognition operation|Operazione di riconoscimento
Comparison operation|Operazione di confronto
Measurement operation|Operazione di misura
Validity conditions|Condizioni di validità
Definition status|Stato della definizione
Representation rule|Regola di rappresentazione
`);
PeaLanguage.add(`
Live measurement|Misura in tempo reale
No live acquisition method|Nessun metodo di acquisizione in tempo reale
Open in the Android app to measure|Apri nell'app Android per misurare
Source unavailable on this device|Sorgente non disponibile su questo dispositivo
Waiting for reading|In attesa della lettura
No reading for this field|Nessuna lettura per questo campo
Event received|Evento ricevuto
Acquisition interrupted|Acquisizione interrotta
Live method|Metodo di acquisizione
`);
PeaLanguage.add(`
Temporal measurements|Misure temporali
Source measurement|Misura sorgente
Monotonic timebase|Base dei tempi monotona
Required parameters|Parametri richiesti
Maximum gap (s)|Intervallo massimo (s)
Threshold|Soglia
Insufficient covered observations|Osservazioni coperte insufficienti
Incomplete event coverage|Copertura degli eventi incompleta
Session history limit reached|Limite della cronologia raggiunto
Covered time|Tempo coperto
Invalid temporal parameters|Parametri temporali non validi
`);
PeaLanguage.add(`
Latest sample age|Età dell'ultimo campione
Last covered result|Ultimo risultato coperto
`);

PeaLanguage.add(`
Convert to image|Converti in immagine
Invalid image URL|URL immagine non valido
Unable to download a supported image (PNG, JPEG, WebP or GIF, up to 8 MiB)|Impossibile scaricare un’immagine supportata (PNG, JPEG, WebP o GIF, fino a 8 MiB)
`);

PeaLanguage.add(`
Image size|Dimensione immagine
Image fit|Adattamento immagine
Cover|Riempi ritagliando
Stretch|Deforma
`);

PeaLanguage.add(`
Compass · GPS · Distance · Points|Bussola · GPS · Distanza · Punti
Straight-line distance · Distance travelled|Distanza in linea d’aria · Distanza percorsa
Distance travelled|Distanza percorsa
Set start|Imposta partenza
Reset distance|Azzera distanza
Start accuracy|Precisione alla partenza
Combined position uncertainty|Incertezza di posizione combinata
Waiting for accurate fix|In attesa di una posizione precisa
Start and current position|Partenza e posizione attuale
Capture the current accurate GPS fix as the starting position.|Acquisisci la posizione GPS precisa attuale come partenza.
Clear this temporary distance measurement.|Cancella questa misura temporanea della distanza.
Estimates horizontal distance from satellite fixes on a spherical Earth. Set start outdoors with a good fix. Travelled distance sums movements larger than combined position uncertainty; small movements may be missed. Paused intervals, poor fixes and gaps over five seconds are excluded. This is not a surveyed distance or a road route. The session is temporary and stays on the device.|Stima la distanza orizzontale dalle posizioni satellitari su una Terra sferica. Imposta la partenza all’aperto con una posizione precisa. La distanza percorsa somma gli spostamenti superiori all’incertezza combinata; quelli piccoli possono sfuggire. Esclude pause, posizioni imprecise e intervalli oltre cinque secondi. Non è una misura topografica né un percorso stradale. La sessione è temporanea e resta sul dispositivo.
`);

PeaLanguage.add(`
Path|Percorso
Add point|Aggiungi punto
Edit points|Modifica punti
Remove point|Rimuovi punto
Close path|Chiudi percorso
Open path|Apri percorso
Clear path|Azzera percorso
Saved points|Punti salvati
No saved points|Nessun punto salvato
Current position|Posizione attuale
Total distance|Distanza totale
Perimeter|Perimetro
Area|Area
Area unavailable|Area non disponibile
Closing segment|Segmento di chiusura
Measured path|Percorso misurato
Capture the current position or select a saved point.|Acquisisci la posizione attuale o seleziona un punto salvato.
Inspect segment distances, reorder or remove points.|Controlla le distanze dei segmenti, riordina o rimuovi i punti.
Connect the last point to the first to measure perimeter and area.|Collega l’ultimo punto al primo per misurare perimetro e area.
Clear the temporary path without deleting saved points.|Cancella il percorso temporaneo senza eliminare i punti salvati.
`);

PeaLanguage.add(`
Add up to 100 current or saved positions. Segment lengths and perimeter are horizontal spherical distances. Area is estimated only for non-crossing boundaries with every vertex within 100 km of the first point. Saved positions keep their original uncertainty. Distance uncertainty and area sensitivity are illustrative estimates, not guaranteed error bounds. The path is temporary; the Points library is unchanged.|Aggiungi fino a 100 posizioni attuali o salvate. Le lunghezze dei segmenti e il perimetro sono distanze sferiche orizzontali. L’area è stimata solo per contorni senza intersezioni, con tutti i vertici entro 100 km dal primo punto. Le posizioni salvate conservano la loro incertezza originale. L’incertezza della distanza e la sensibilità dell’area sono stime indicative, non limiti di errore garantiti. Il percorso è temporaneo; la raccolta Punti resta invariata.
`);

PeaLanguage.add(`
Precision|Precisione
Precision ready|Precisione pronta
Hold still for precision|Tieni fermo per la precisione
Receiver accuracy|Precisione del ricevitore
Precision samples|Campioni di precisione
Precision duration|Durata della misura di precisione
Stationary estimate|Stima a dispositivo fermo
Used constellations|Costellazioni utilizzate
Observed frequency groups|Gruppi di frequenze osservati
Median used signal|Segnale mediano dei satelliti utilizzati
Estimated distance uncertainty|Incertezza stimata della distanza
Area sensitivity|Sensibilità dell’area
Bearing uncertainty|Incertezza della direzione
Position uncertainty too high|Incertezza della posizione troppo elevata
Hold the phone still for at least 15 seconds. Capture uses a weighted stationary satellite estimate, with conservative uncertainty.|Tieni fermo il telefono per almeno 15 secondi. L’acquisizione utilizza una stima satellitare pesata da fermo, con incertezza prudente.
Hold the phone still for at least 15 seconds. Turn off Precision to capture a live fix instead.|Tieni fermo il telefono per almeno 15 secondi. Disattiva Precisione per acquisire la posizione in diretta.
`);

PeaLanguage.add(`
Receiver position estimate|Stima di posizione del ricevitore
`);

PeaLanguage.add(`
Inertial|Inerziale
Barometrics|Barometria
Thermal|Termica
Optics|Ottica
Imaging|Imaging
Radio|Radio
GNSS|GNSS
Contact|Contatto
Electrical|Elettrica
Actuators|Attuatori
streams|flussi
references|riferimenti
Hardware reference|Riferimento hardware
Reference only|Solo riferimento
Capability|Capacità
Kind|Tipologia
Hardware without a direct stream is documented separately.|L’hardware senza flusso diretto è documentato separatamente.
Documented hardware · no direct measurement stream integrated.|Hardware documentato · nessun flusso di misura diretto integrato.
Browse measurement streams and documented hardware by scientific family.|Esplora i flussi di misura e l’hardware documentato per famiglia scientifica.
`);

PeaLanguage.add(`
No direct stream|Nessun flusso diretto
Related measurement streams (not equivalent to this capability)|Flussi di misura correlati (non equivalenti a questa capacità)
Documented capability|Capacità documentata
Polled telemetry|Telemetria interrogata
API polling|Interrogazione API
Poll interval|Intervallo di interrogazione
Polling time is not the hardware acquisition time. The API may return cached measurements.|L’ora di interrogazione non è l’ora di acquisizione hardware. L’API può restituire misure memorizzate.
Battery Fuel Gauge|Indicatore di carica
Battery Voltage|Tensione batteria
Battery Current|Corrente batteria
Battery Average Current|Corrente media batteria
Battery Charge Counter|Carica residua batteria
Battery Energy Counter|Energia residua batteria
Battery Temperature|Temperatura batteria
Wi-Fi RSSI|RSSI Wi-Fi
Wi-Fi Frequency|Frequenza Wi-Fi
Wi-Fi TX Link Rate|Velocità link TX Wi-Fi
Wi-Fi RX Link Rate|Velocità link RX Wi-Fi
`);

PeaLanguage.add(`
API measurement|Misura API
Allow measurement|Consenti misura
Touch this area|Tocca quest’area
Touch the measurement area|Tocca l’area di misura
Press a hardware key|Premi un tasto fisico
`);

PeaLanguage.add(`
Test output|Prova uscita
Run output test|Esegui prova uscita
Measuring response|Misura della risposta
Torch unavailable|Torcia non disponibile
`);

PeaLanguage.add(`
Vector|Vettore
Device frame|Riferimento dispositivo
Device-coordinate vector|Vettore nelle coordinate del dispositivo
Device axes · equal scale|Assi del dispositivo · scala uniforme
full scale|fondo scala
`);

PeaLanguage.add(`
Measurement|Misura
Measure|Misura
Ready to measure|Pronto per misurare
Measuring|Misurazione
On-demand measurement|Misura su richiesta
No direct measurement|Nessuna misura diretta
Documented hardware · no direct measurement integrated.|Hardware documentato · nessuna misura diretta integrata.
Related measurements (not equivalent to this capability)|Misure correlate (non equivalenti a questa capacità)
No classified flicker|Nessuno sfarfallio classificato
Reader detected|Lettore rilevato
No measurement received|Nessuna misura ricevuta
`);

PeaLanguage.add(`
Measure once|Misura una volta
Measurement complete|Misura completata
measurements|misure
Hardware without a direct measurement is documented separately.|L’hardware senza misura diretta è documentato separatamente.
`);

PeaLanguage.add(`
Device attitude|Assetto dispositivo
Relative world frame|Riferimento relativo
World frame|Riferimento assoluto
Reported heading · not an independent north reference|Direzione indicata · non è un riferimento nord indipendente
Proximity detection|Rilevamento prossimità
Reported distance · may be a binary near/far value|Distanza indicata · può essere un valore binario vicino/lontano
Absolute pressure|Pressione assoluta
Pressure scale · history shows change from reference|Scala pressione · cronologia rispetto al riferimento
Battery-associated temperature|Temperatura associata alla batteria
Reported temperature|Temperatura indicata
Illuminance|Illuminamento
Logarithmic lux scale · zero is dark|Scala logaritmica in lux · zero indica assenza di luce rilevata
State of charge|Stato di carica
Relative humidity|Umidità relativa
Net battery current|Corrente netta della batteria
− Discharging · + Charging|− Scarica · + Carica
Digital signal level|Livello segnale digitale
Received signal level|Livello segnale ricevuto
0 dBFS = full scale · not SPL|0 dBFS = fondo scala · non SPL
Carrier-to-noise density|Rapporto portante-densità di rumore
Reported radio power · not distance|Potenza radio indicata · non distanza
Satellite sky|Cielo satellitare
Horizon outside · zenith at centre|Orizzonte all’esterno · zenit al centro
Contact geometry|Geometria del contatto
Last contact · window coordinates · not force|Ultimo contatto · coordinate finestra · non forza
Camera image and face geometry|Immagine e geometria del volto
Same capture timestamp · geometry in sensor coordinates|Stesso timestamp di acquisizione · geometria nelle coordinate del sensore
Camera image|Immagine fotocamera
Sensor geometry|Geometria sensore
Measure to capture|Misura per acquisire
Fingerprint acquisition|Acquisizione impronta
Reader feedback · no fingerprint image|Riscontro lettore · nessuna immagine impronta
Waiting for finger|In attesa del dito
Measure to begin|Misura per iniziare
Partial contact|Contatto parziale
Insufficient quality|Qualità insufficiente
Reader needs cleaning|Pulire il lettore
Movement too fast|Movimento troppo rapido
Movement too slow|Movimento troppo lento
Acquisition feedback|Riscontro acquisizione
Authenticated|Autenticato
Not matched|Non corrispondente
Authentication ended|Autenticazione terminata
Fingerprint unavailable|Impronta non disponibile
Raw optical codes|Codici ottici grezzi
Color correction gains|Guadagni correzione colore
Uncorrected digital numbers · not a spectrum|Valori digitali non corretti · non uno spettro
Processing coefficients · not optical power|Coefficienti di elaborazione · non potenza ottica
Stabilization shift|Spostamento stabilizzazione
Camera-reported image shift · pixels|Spostamento immagine indicato · pixel
`);

PeaLanguage.add(`
Native face detection|Rilevamento volto nativo
Camera2 landmarks · same capture timestamp|Punti Camera2 · stesso timestamp di acquisizione
Score|Punteggio
L / R: eyes · M: mouth|L / R: occhi · M: bocca
Overlay alignment unavailable|Allineamento sovrapposizione non disponibile
Camera image unavailable|Immagine fotocamera non disponibile
`);

PeaLanguage.add(`
Stream|Flusso
Camera stream|Flusso fotocamera
Single measurement|Misura singola
Sampled Y codes · not calibrated luminance|Codici Y campionati · non luminanza calibrata
Waiting for image|In attesa dell’immagine
`);

PeaLanguage.add(`
Screen-facing device axes|Assi del dispositivo visti dallo schermo
Front view · +Z toward screen viewer|Vista frontale · +Z verso chi guarda lo schermo
Device axes · +X right · +Y top · +Z toward viewer|Assi dispositivo · +X destra · +Y alto · +Z verso chi guarda
Front|Fronte
`);

PeaLanguage.add(`
Phone front · natural orientation · +Z out of screen|Fronte del telefono · orientamento naturale · +Z uscente dallo schermo
`);

PeaLanguage.add(`
Audio|Audio
Choose the preview resolution and processing update rate; exported media retains its actual output quality.|Scegli risoluzione e frequenza di aggiornamento dell’anteprima; l’esportazione mantiene la qualità effettiva del risultato.
Fill crops only the preview to cover the stage. Fit shows the whole frame.|Riempi ritaglia solo l’anteprima per occupare lo spazio disponibile. Adatta mostra l’intero fotogramma.
Maximum size accepted for one imported media file.|Dimensione massima di un file multimediale importato.
Maximum duration of an in-app audio recording.|Durata massima di una registrazione audio nell’app.
Maximum duration of an in-app video recording.|Durata massima di una registrazione video nell’app.
Maximum size of an in-app audio recording.|Dimensione massima di una registrazione audio nell’app.
Maximum size of an in-app video recording.|Dimensione massima di una registrazione video nell’app.
Maximum audio duration eligible for waveform analysis.|Durata audio massima analizzabile per la forma d’onda.
Maximum media size eligible for waveform analysis.|Dimensione massima del file analizzabile per la forma d’onda.
Enable or disable waveform analysis. Saved size and duration limits are retained while disabled.|Attiva o disattiva l’analisi della forma d’onda. I limiti di dimensione e durata salvati vengono conservati.
Configure the size and framing of the editing preview.|Configura risoluzione e inquadratura dell’anteprima.
Configure file size and in-app recording limits.|Configura i limiti di dimensione dei file e delle registrazioni nell’app.
Configure waveform analysis and its resource limits.|Configura l’analisi della forma d’onda e i relativi limiti.
Unable to save media preferences.|Impossibile salvare le preferenze multimediali.
Invalid setting.|Impostazione non valida.
Import size limit|Limite dimensione importazione
Audio recording limit|Limite registrazione audio
In-app video recording limit|Limite registrazione video nell’app
Audio recording size|Dimensione registrazione audio
Video recording size|Dimensione registrazione video
Waveform duration|Durata forma d’onda
Waveform size|Dimensione forma d’onda
This action is currently unavailable.|Questa azione non è attualmente disponibile.
The current value is at this end of the available range.|Il valore corrente si trova a questo estremo dell’intervallo disponibile.
Open the image editor; import or capture a photo, then crop, transform or grade it.|Apri l’editor di immagini; importa o scatta una foto, poi ritagliala, trasformala o regola i colori.
Open the video editor; import or capture video, trim, grade or edit subtitles.|Apri l’editor video; importa o registra video, taglia, regola i colori o modifica i sottotitoli.
Open the audio editor; import or record audio, trim, apply effects or censor intervals.|Apri l’editor audio; importa o registra audio, taglia, applica effetti o censura intervalli.
Import a supported media file or video from a URL.|Importa un file multimediale o video supportato da un URL.
Configure preview, import, recording and waveform preferences.|Configura anteprima, importazione, registrazione e forma d’onda.
Switch between the available application themes.|Passa tra i temi disponibili dell’app.
Select a region of the image; apply removes pixels outside it.|Seleziona un’area dell’immagine; applicando il ritaglio elimini i pixel esterni.
Rotate or mirror the image. Applied transformations can be undone.|Ruota o rifletti l’immagine. Le trasformazioni applicate possono essere annullate.
Preview individual color and tone adjustments before applying them.|Visualizza le singole regolazioni di colore e tono prima di applicarle.
Choose a visual look and adjust its strength before applying it.|Scegli un filtro e regolane l’intensità prima di applicarlo.
Switch between moving the crop selection and panning the zoomed preview.|Alterna lo spostamento della selezione di ritaglio e lo scorrimento dell’anteprima ingrandita.
Restore the fitted preview without changing image pixels.|Ripristina l’anteprima adattata senza modificare i pixel dell’immagine.
Choose the proportions of the crop, including Free and Custom.|Scegli le proporzioni del ritaglio, anche libere o personalizzate.
Commit the selected crop to the working image.|Applica il ritaglio selezionato all’immagine in lavorazione.
Set the crop proportions using the entered width and height.|Imposta le proporzioni del ritaglio usando larghezza e altezza inserite.
Rotate the working image counterclockwise by 90 degrees.|Ruota l’immagine di 90 gradi in senso antiorario.
Rotate the working image clockwise by 90 degrees.|Ruota l’immagine di 90 gradi in senso orario.
Reflect the working image horizontally.|Rifletti l’immagine orizzontalmente.
Reflect the working image vertically.|Rifletti l’immagine verticalmente.
Apply the entered rotation angle to the working image.|Applica all’immagine l’angolo di rotazione inserito.
Commit the previewed adjustments to the working image.|Applica all’immagine le regolazioni visualizzate.
Commit the selected look and strength to the working image.|Applica all’immagine il filtro e l’intensità selezionati.
Add or remove the current look from Favorites.|Aggiungi o rimuovi il filtro corrente dai preferiti.
Select the interval to keep from the current video.|Seleziona l’intervallo da conservare del video corrente.
Rotate or mirror the current video.|Ruota o rifletti il video corrente.
Preview individual video color and tone adjustments.|Visualizza le singole regolazioni di colore e tono del video.
Preview a color look on the video and set its strength.|Visualizza un filtro sul video e regolane l’intensità.
Generate and edit timed subtitles for the current video.|Genera e modifica i sottotitoli temporizzati del video corrente.
Switch between filling the preview and fitting the entire video; does not crop exported pixels.|Alterna anteprima a riempimento e video intero; non ritaglia i pixel esportati.
Play or pause the video preview.|Riproduci o metti in pausa l’anteprima video.
Stop playback and return to the start.|Ferma la riproduzione e torna all’inizio.
Rotate the video counterclockwise by 90 degrees.|Ruota il video di 90 gradi in senso antiorario.
Rotate the video clockwise by 90 degrees.|Ruota il video di 90 gradi in senso orario.
Reflect the video horizontally.|Rifletti il video orizzontalmente.
Reflect the video vertically.|Rifletti il video verticalmente.
Apply the entered rotation angle to the video.|Applica al video l’angolo di rotazione inserito.
Commit video color and tone adjustments.|Applica le regolazioni di colore e tono del video.
Commit the selected video look and strength.|Applica il filtro video e l’intensità selezionati.
Generate timed subtitles from the current video's audio.|Genera sottotitoli temporizzati dall’audio del video corrente.
Delete the selected subtitle cue after confirmation.|Elimina il sottotitolo selezionato dopo conferma.
Select the interval to keep from the current audio.|Seleziona l’intervallo da conservare dell’audio corrente.
Preview and apply an audio processing effect.|Ascolta in anteprima e applica un effetto audio.
Select intervals to mute or replace with a beep.|Seleziona gli intervalli da silenziare o sostituire con un segnale acustico.
Play or pause the audio preview.|Riproduci o metti in pausa l’anteprima audio.
Apply the selected audio effect to the working audio.|Applica l’effetto audio selezionato all’audio in lavorazione.
Replace selected intervals with a censor tone.|Sostituisci gli intervalli selezionati con un segnale di censura.
Replace selected intervals with silence.|Sostituisci gli intervalli selezionati con silenzio.
Remove the selected censor interval from the draft.|Rimuovi l’intervallo di censura selezionato dalla bozza.
Commit the selected censor intervals to the audio.|Applica gli intervalli di censura selezionati all’audio.
Extract the current video's audio into the audio editor.|Estrai l’audio del video corrente nell’editor audio.
Import media from the entered supported URL.|Importa i media dall’URL supportato inserito.
Cancel the pending URL import.|Annulla l’importazione da URL in corso.
Choose a file using the system file picker.|Scegli un file tramite il selettore di sistema.
Import the selected interval as video.|Importa l’intervallo selezionato come video.
Import only the audio from the selected interval.|Importa solo l’audio dell’intervallo selezionato.
Import the chosen interval and media type.|Importa l’intervallo e il tipo di media scelti.
Capture a new photograph.|Scatta una nuova foto.
Record a new video.|Registra un nuovo video.
Record new audio.|Registra nuovo audio.
Take a photo or start or stop recording video.|Scatta una foto oppure avvia o ferma la registrazione video.
Finish the recording and open it in the audio editor.|Termina la registrazione e aprila nell’editor audio.
Choose an existing image file from the device.|Scegli un file immagine esistente sul dispositivo.
Choose an existing video file from the device.|Scegli un file video esistente sul dispositivo.
Choose an existing audio file from the device.|Scegli un file audio esistente sul dispositivo.
Capture a new photo for editing.|Scatta una nuova foto da modificare.
Record video for editing.|Registra un video da modificare.
Record audio for editing.|Registra audio da modificare.
Replace the current image; unsaved edits require confirmation.|Sostituisci l’immagine corrente; le modifiche non salvate richiedono conferma.
Replace the current video; unsaved edits require confirmation.|Sostituisci il video corrente; le modifiche non salvate richiedono conferma.
Replace the current audio; unsaved edits require confirmation.|Sostituisci l’audio corrente; le modifiche non salvate richiedono conferma.
Close the current image; unsaved edits require confirmation.|Chiudi l’immagine corrente; le modifiche non salvate richiedono conferma.
Close the current video; unsaved edits require confirmation.|Chiudi il video corrente; le modifiche non salvate richiedono conferma.
Close the current audio; unsaved edits require confirmation.|Chiudi l’audio corrente; le modifiche non salvate richiedono conferma.
Undo the most recent working edit or pending change.|Annulla l’ultima modifica applicata o in sospeso.
Restore the next undone working edit.|Ripristina la successiva modifica annullata.
Export the current working image to a file.|Esporta l’immagine in lavorazione in un file.
Export the current working video to a file.|Esporta il video in lavorazione in un file.
Export the current working audio to a file.|Esporta l’audio in lavorazione in un file.
Restore the full selection without modifying the source.|Ripristina l’intera selezione senza modificare la sorgente.
Keep the selected interval and commit the trim.|Conserva l’intervallo selezionato e applica il taglio.
Set the selection start to the current playhead.|Imposta l’inizio della selezione alla posizione di riproduzione.
Set the selection end to the current playhead.|Imposta la fine della selezione alla posizione di riproduzione.
Set the selected interval start to the playhead.|Imposta l’inizio dell’intervallo selezionato alla posizione di riproduzione.
Set the selected interval end to the playhead.|Imposta la fine dell’intervallo selezionato alla posizione di riproduzione.
Open contextual actions for the current media.|Apri le azioni contestuali per il media corrente.
Close the source chooser without replacing the current media.|Chiudi il selettore senza sostituire il media corrente.
Cancel importing the chosen media interval.|Annulla l’importazione dell’intervallo scelto.
Close the camera and discard the unfinished capture.|Chiudi la fotocamera e scarta la cattura non terminata.
Discard the current recording and close the recorder.|Scarta la registrazione corrente e chiudi il registratore.
Close the crop ratio chooser without selecting another ratio.|Chiudi il selettore delle proporzioni senza sceglierne altre.
Adjust overall brightness.|Regola la luminosità complessiva.
Increase or decrease the separation of dark and bright tones.|Aumenta o riduci la separazione tra toni scuri e chiari.
Adjust overall color intensity.|Regola l’intensità complessiva dei colori.
Adjust exposure compensation in EV.|Regola la compensazione dell’esposizione in EV.
Shift the color balance between cool and warm.|Sposta il bilanciamento del colore tra freddo e caldo.
Shift the color balance between green and magenta.|Sposta il bilanciamento del colore tra verde e magenta.
Adjust brighter regions.|Regola le aree più luminose.
Adjust darker regions.|Regola le aree più scure.
Rotate the color hue in degrees.|Ruota la tonalità cromatica in gradi.
Lift dark tones and reduce contrast.|Schiarisci i toni scuri e riduci il contrasto.
Adjust less saturated colors preferentially.|Regola soprattutto i colori meno saturi.
Add simulated grain.|Aggiungi grana simulata.
Adjust shading toward the edges.|Regola l’ombreggiatura verso i bordi.
Filter the available looks by category.|Filtra i filtri disponibili per categoria.
Reverse the sample order of the current audio.|Inverti l’ordine dei campioni dell’audio corrente.
`);

PeaLanguage.add(`
Media file, YouTube or HLS (VOD).|File multimediale, YouTube o HLS (VOD).
Import a media file, YouTube video or public HLS (.m3u8) video-on-demand URL. The imported media opens in its editor.|Importa un file multimediale, un video YouTube o un URL HLS (.m3u8) pubblico on demand. Il contenuto si apre nel suo editor.
`);

PeaLanguage.add(`
Read NFC tags and inspect their accessible data.|Leggi i tag NFC e ispeziona i dati accessibili.
Compose an NDEF message and write it to a compatible tag.|Componi un messaggio NDEF e scrivilo su un tag compatibile.
Present the composed message as a read-only Type 4 NDEF tag.|Presenta il messaggio composto come tag NDEF di tipo 4 in sola lettura.
Browse saved tags and NDEF messages. Hold an item for its actions.|Consulta tag e messaggi NDEF salvati. Tieni premuto un elemento per le sue azioni.
Move this record one position earlier in the message.|Sposta questo record una posizione prima nel messaggio.
Move this record one position later in the message.|Sposta questo record una posizione dopo nel messaggio.
Edit the contents of this NDEF record.|Modifica il contenuto di questo record NDEF.
Remove this record from the draft message.|Rimuovi questo record dalla bozza del messaggio.
Open the saved tag for inspection without scanning again.|Apri il tag salvato per ispezionarlo senza una nuova scansione.
Load the saved NDEF message into the editor.|Carica il messaggio NDEF salvato nell’editor.
Export the saved NDEF message or readable tag information to a file.|Esporta il messaggio NDEF salvato o le informazioni leggibili del tag in un file.
Remove the selected saved item after confirmation.|Rimuovi l’elemento salvato selezionato dopo conferma.
Dismiss the current dialog without changing data.|Chiudi il dialogo corrente senza modificare i dati.
Start reading NFC data. Continuous scanning and chip identification follow the selected options.|Avvia la lettura dei dati NFC. Scansione continua e identificazione chip seguono le opzioni selezionate.
Stop the active NFC reader.|Ferma il lettore NFC attivo.
Copy the selected tag information and NDEF content.|Copia le informazioni del tag selezionato e il contenuto NDEF.
Save the selected scan to the local library.|Salva la scansione selezionata nella libreria locale.
Load the selected tag's NDEF message into the editor.|Carica il messaggio NDEF del tag selezionato nell’editor.
Export the selected message as NDEF or its readable information as text.|Esporta il messaggio selezionato in formato NDEF oppure le informazioni leggibili come testo.
Clear the temporary scan history without deleting saved tags.|Cancella la cronologia temporanea delle scansioni senza eliminare i tag salvati.
Start a new NDEF draft after confirming discarded edits.|Inizia una nuova bozza NDEF dopo aver confermato l’annullamento delle modifiche.
Open a local NDEF file in the editor.|Apri un file NDEF locale nell’editor.
Save the composed NDEF message to the local library.|Salva il messaggio NDEF composto nella libreria locale.
Export the complete composed NDEF message to a file.|Esporta il messaggio NDEF composto completo in un file.
Add or update the current record in the draft message.|Aggiungi o aggiorna il record corrente nella bozza del messaggio.
Discard the unfinished record edit.|Annulla la modifica non completata del record.
Write the message to a compatible tag or start read-only Type 4 emulation according to the current view.|Scrivi il messaggio su un tag compatibile oppure avvia l’emulazione di tipo 4 in sola lettura secondo la vista corrente.
Stop the active NFC write or emulation operation.|Ferma la scrittura o l’emulazione NFC attiva.
Keep scanning after detection until stopped. Off reads one tag.|Continua la scansione dopo il rilevamento fino all’arresto. Disattivata, legge un solo tag.
Identify the chip without NDEF inspection. Off reads the accessible message and supported public memory.|Identifica il chip senza ispezionare NDEF. Disattivata, legge il messaggio accessibile e la memoria pubblica supportata.
Allow replacement of existing NDEF only after confirmation. Off protects an existing message.|Consenti la sostituzione di NDEF esistente solo dopo conferma. Disattivata, protegge il messaggio esistente.
Allow initialization of a compatible unformatted tag only after confirmation. Off never initializes a tag.|Consenti l’inizializzazione di un tag compatibile non formattato solo dopo conferma. Disattivata, non inizializza il tag.
record|record
records|record
byte|byte
bytes|byte
tag|tag
tags|tag
`);

PeaLanguage.add(`
Planner|Planner
Planner sections|Sezioni Planner
Affected notes|Note interessate
Affected projects|Progetti interessati
Forecast dates|Date previste
Deadline overrun|Ritardo sulla scadenza
Forecast dates rounded to calendar days|Date previste arrotondate a giorni di calendario
Create a note, task or project.|Crea una nota, un’attività o un progetto.
Task|Attività
Tasks|Attività
Project|Progetto
Projects|Progetti
Calendar|Calendario
Calendar view|Vista calendario
Month|Mese
Week|Settimana
Agenda|Agenda
Task view|Vista attività
Board|Bacheca
To do|Da fare
In progress|In corso
No items|Nessun elemento
No records|Nessun elemento
No entries|Nessuna voce
Add item|Aggiungi elemento
Edit item|Modifica elemento
Add task|Aggiungi attività
New task|Nuova attività
Remove task|Rimuovi attività
Dependency|Dipendenza
Predecessor|Predecessore
Successor|Successore
Dates and duration|Date e durata
Start date|Data di inizio
Deadline|Scadenza
Optimistic days|Giorni ottimistici
Most likely days|Giorni più probabili
Pessimistic days|Giorni pessimistici
Plain Gantt|Solo Gantt
Baseline forecast|Previsione di base
Parallel work assumed|Attività in parallelo
Forecast incomplete|Previsione incompleta
Forecast|Previsione
Float|Margine
Critical|Critico
Overdue|Scaduto
After|Dopo
Show on Calendar|Mostra nel calendario
Holidays|Festività
Add event|Aggiungi evento
Event|Evento
Holiday|Festività
Holiday coverage unavailable|Festività non disponibili per questo periodo
Task changes save immediately.|Le modifiche all’attività vengono salvate subito.
Save the note to activate this block.|Salva la nota per attivare questo blocco.
Record no longer editable|Elemento non più modificabile
Record unavailable|Elemento non disponibile
Record unavailable offline|Elemento non disponibile offline
Delete this record? Linked blocks will become unavailable.|Eliminare questo elemento? I blocchi collegati non saranno più disponibili.
Edit dates|Modifica date
Too many occurrences; narrow the range|Troppe occorrenze: riduci l’intervallo
Remove dependency?|Rimuovere la dipendenza?
Delete this item?|Eliminare questo elemento?
Record changed in another view|Elemento modificato in un’altra vista
Enter all three durations or leave all blank|Inserisci tutte e tre le durate o lascia tutti i campi vuoti
note|nota
task|attività
event|evento
reminder|promemoria
snooze|posticipato
holiday|festività
entries|voci
`);

PeaLanguage.add(`
Includes Planner and Points.|Include Planner e Punti.
Restore replaces Planner records and, if included, Points. Export your current backup first.|Il ripristino sostituisce i dati di Planner e, se inclusi, i Punti. Esporta prima il backup corrente.
Export Planner and Points.|Esporta Planner e Punti.
Restore Planner and, if included, Points after confirmation.|Ripristina Planner e, se inclusi, i Punti dopo conferma.
`);

PeaLanguage.add(`
Reminder enabled|Promemoria attivo
Reminder disabled|Promemoria disattivato
Edit reminder|Modifica promemoria
Delete reminder|Elimina promemoria
Delete reminder?|Eliminare il promemoria?
Reopen the work before enabling its reminder|Riapri l’attività prima di attivare il promemoria
Event schedule|Programmazione evento
Timed event|Evento con orario
Duration (minutes)|Durata (minuti)
End recurrence on|Termina ripetizione il
GERT model|Modello GERT
Build a structured model using task IDs. Each task appears once; repeat nodes model rework.|Crea un modello strutturato usando gli ID delle attività. Ogni attività appare una volta; i nodi repeat rappresentano rilavorazioni.
Planning mode|Metodo di pianificazione
Random seed|Seme casuale
Simulation trials|Prove di simulazione
Completion rate|Tasso di completamento
Success|Successo
Failure|Fallimento
Truncated|Troncato
Successful trials only|Solo prove riuscite
Mean|Media
Median|Mediana
Criticality|Criticità
Example critical path|Esempio di percorso critico
No successful trials|Nessuna prova riuscita
Clear GERT model to change project membership?|Eliminare il modello GERT per modificare le attività del progetto?
PERT uses only explicit dependencies, not GERT alternatives or loops. Continue?|PERT usa solo dipendenze esplicite, non alternative o cicli GERT. Continuare?
Laptop access|Accesso da laptop
Session duration|Durata della sessione
Session duration (minutes)|Durata della sessione (minuti)
Laptop visibility|Visibilità sul laptop
Hidden from laptop|Nascosto al laptop
Hide from laptop browser|Nascondi dal browser del laptop
Trusted HTTPS and fingerprint-only approval are not configured|HTTPS attendibile e approvazione esclusivamente con impronta digitale non configurati
Showing this project may reveal its visible tasks to a future paired browser.|Mostrare il progetto può rendere visibili le sue attività a un futuro browser associato.
Hiding this project also hides its tasks from a future paired browser.|Nascondere il progetto nasconde anche le sue attività a un futuro browser associato.
`);

PeaLanguage.add(`
Kanban|Kanban
Task actions|Azioni attività
Item actions|Azioni elemento
Project actions|Azioni progetto
Record actions|Azioni elemento
Event actions|Azioni evento
Calendar actions|Azioni calendario
Holiday actions|Azioni festività
Optional holidays|Festività opzionali
Optional holiday|Festività opzionale
Edit holiday|Modifica festività
Delete holiday|Elimina festività
Holiday rule|Regola festività
Annual|Annuale
Once|Una volta
Easter offset|Giorni da Pasqua
Italy|Italia
Milan|Milano
Brindisi + Milan|Brindisi + Milano
Go to date|Vai alla data
Save title|Salva titolo
`);

PeaLanguage.add(`
Add content before saving|Aggiungi contenuto prima di salvare
`);

PeaLanguage.add(`
Secret|Segreto
Not secret|Non segreto
Hidden from laptop browser|Nascosto al browser del laptop
Reminder views|Viste promemoria
Task views|Viste attività
Project views|Viste progetti
Scheduled time|Orario programmato
Most recent|Più recente
Active|Attivi
Completed|Completati
No reminders.|Nessun promemoria.
`);

PeaLanguage.add(`
Unsecret|Rendi visibile
Move to folder|Sposta nella cartella
Delete this reminder?|Eliminare questo promemoria?
Add examples|Aggiungi esempi
examples added|esempi aggiunti
Deleting this secret project may reveal its individually visible tasks to a future paired browser. Continue?|Eliminare questo progetto segreto potrebbe rendere visibili le sue attività a un futuro browser associato. Continuare?
`);

PeaLanguage.add(`
Connect laptop|Connetti laptop
Pair a browser over trusted HTTPS using a fingerprint on this phone.|Associa un browser tramite HTTPS attendibile usando un’impronta digitale su questo telefono.
`);

PeaLanguage.add(`
Item body|Testo dell’elemento
Write something…|Scrivi qualcosa…
Previous state|Stato precedente
Next state|Stato successivo
`);

PeaLanguage.add(`
Workflow|Flusso di lavoro
Intermediate states|Stati intermedi
To do and Done are fixed. Enter intermediate states, one per line, in their working order.|Da fare e Fatto sono fissi. Inserisci gli stati intermedi, uno per riga, nell’ordine di lavoro.
Move items in removed states to To do?|Spostare gli elementi degli stati rimossi in Da fare?
Previous task-level schedule|Pianificazione precedente dell’attività
Assign to item|Assegna a elemento
Replace this item's dates and duration with the previous task schedule?|Sostituire date e durata dell’elemento con la pianificazione precedente?
Add member|Aggiungi componente
Remove member|Rimuovi componente
`);

PeaLanguage.add(`
Nested GERT forecast unavailable|Previsione GERT annidata non disponibile
`);

PeaLanguage.add(`
Shared members are separate execution occurrences in this forecast.|I componenti condivisi sono esecuzioni distinte in questa previsione.
Build a structured model using member IDs. Each direct member appears once; repeat nodes model rework. Subprojects run their own networks.|Costruisci un modello con gli ID dei componenti. Ogni componente diretto compare una volta; i nodi di ripetizione modellano il rifacimento. I sottoprogetti eseguono le proprie reti.
`);

PeaLanguage.add(`
Adding a member to a secret project hides it from laptop access in all projects. Continue?|Aggiungere un componente a un progetto segreto lo nasconde al laptop in tutti i progetti. Continuare?
Removing this member may reveal it to a paired browser. Continue?|Rimuovere questo componente potrebbe renderlo visibile a un browser associato. Continuare?
Deleting this secret project may reveal its members to a paired browser. Continue?|Eliminare questo progetto segreto potrebbe rendere visibili i suoi componenti a un browser associato. Continuare?
Simulation work limit reached; remaining trials were truncated.|Raggiunto il limite di calcolo della simulazione; le prove rimanenti sono state interrotte.
`);

PeaLanguage.add(`
Shared work is counted once; explicit rework creates new executions.|Il lavoro condiviso viene contato una volta; le ripetizioni esplicite generano nuove esecuzioni.
Not evaluated (computation limit)|Non valutate (limite di calcolo)
Conflicting shared work dependencies|Dipendenze del lavoro condiviso incompatibili
Partial successful sample|Campione parziale delle prove riuscite
`);

PeaLanguage.add(`
Task or project|Attività o progetto
In order|In ordine
At the same time|In parallelo
Alternative paths|Percorsi alternativi
Repeat work|Ripeti lavoro
Stop without completion|Interrompi senza completare
Change operation|Cambia operazione
Operation|Operazione
Choose member|Scegli componente
Replace this part of the model?|Sostituire questa parte del modello?
Invalid model value|Valore del modello non valido
Probability (%)|Probabilità (%)
Remove operation|Rimuovi operazione
Remove this operation?|Rimuovere questa operazione?
Add alternative|Aggiungi alternativa
Add operation|Aggiungi operazione
Maximum visits|Visite massime
Repeat probability (%)|Probabilità di ripetizione (%)
When the limit is reached|Al raggiungimento del limite
Finish|Completa
Fail|Fallisci
Incomplete|Incompleto
Simulation settings|Impostazioni simulazione
Invalid simulation settings|Impostazioni simulazione non valide
Branch probabilities must sum to 100%|La somma delle probabilità dei percorsi deve essere 100%
Add dependency|Aggiungi dipendenza
Forecast details|Dettagli previsione
Unable to measure latency|Impossibile misurare la latenza
`);

PeaLanguage.add(`
Enter a title for each item|Inserisci un titolo per ogni elemento
Edit project structure on the phone|Modifica la struttura del progetto sul telefono
`);

PeaLanguage.add(`
Member details|Dettagli componenti
`);

PeaLanguage.add(`
Calculation method|Metodo di calcolo
Edit protected content on the phone|Modifica i contenuti protetti sul telefono
Start a connection on the phone.|Avvia una connessione sul telefono.
`);

PeaLanguage.add(`
When|Quando
Date and time|Data e ora
In…|Tra…
In (minutes)|Tra (minuti)
`);

PeaLanguage.add(`
Its contents will become unfiled.|I contenuti resteranno senza cartella.
Folder unavailable in this collection|Cartella non disponibile in questa raccolta
A folder with this name already exists in this collection|Esiste già una cartella con questo nome in questa raccolta
`);

PeaLanguage.add(`
Review feed source|Rivedi sorgente feed
Render JavaScript|Esegui JavaScript
Website-generated feed|Feed generato dal sito
JavaScript-generated feed|Feed generato con JavaScript
Review the generated articles, then save.|Controlla gli articoli generati, poi salva.
Rendering website…|Caricamento del sito…
No article list found. Try a page listing articles.|Nessun elenco di articoli trovato. Prova una pagina che elenca articoli.
Website layout changed or no articles found. Review the feed source.|La struttura del sito è cambiata o non ci sono articoli. Rivedi la sorgente del feed.
JavaScript rendering unavailable on this device|Rendering JavaScript non disponibile sul dispositivo
JavaScript rendering unavailable or timed out|Rendering JavaScript non disponibile o scaduto
`);

PeaLanguage.add(`
The filled funnel shows unread articles only. The outlined funnel shows all articles, including read ones. Tap to switch.|Il filtro pieno mostra solo gli articoli non letti. Il filtro vuoto mostra tutti gli articoli, anche quelli già letti. Tocca per cambiare.
`);

PeaLanguage.add(`No view-specific settings.|Nessuna impostazione specifica della vista
Settings unavailable|Impostazioni non disponibili
`);

PeaLanguage.add(`
New note|Nuova nota
New reminder|Nuovo promemoria
New event|Nuovo evento
New task|Nuova attività
New project|Nuovo progetto
Filter notes|Filtra note
Filter reminders|Filtra promemoria
Filter events|Filtra eventi
Filter tasks|Filtra attività
Filter projects|Filtra progetti
Sort reminders|Ordina promemoria
Sort events|Ordina eventi
Sort tasks|Ordina attività
Sort projects|Ordina progetti
Search notes|Cerca note
Search reminders|Cerca promemoria
Search events|Cerca eventi
Search tasks|Cerca attività
Search projects|Cerca progetti
New named filter|Nuovo filtro personalizzato
Delete named filter|Elimina filtro personalizzato
Filter name|Nome filtro
Delete this filter?|Eliminare questo filtro?
Earliest date|Data crescente
Latest date|Data decrescente
All events|Tutti gli eventi
All-day events|Eventi giornalieri
Timed events|Eventi con orario
Recurring events|Eventi ricorrenti
Filter calendar|Filtra calendario
No events|Nessun evento
Item state|Stato elemento
Filter items|Filtra elementi
Delete this event?|Eliminare questo evento?
`);

PeaLanguage.add(`
Without folder|Senza cartella
No folder|Nessuna cartella
Remove from folder|Rimuovi dalla cartella
Its contents will remain in the collection.|Il contenuto rimarrà nella raccolta.
Its notes will remain in Notes.|Le note rimarranno in Note.
Planner settings|Impostazioni Planner
`);

PeaLanguage.add(`
Writing actions|Azioni di scrittura
Selection actions|Azioni sulla selezione
Link note|Collega nota
Save the note first to change its pin.|Salva la nota prima di modificare il fissaggio.
Save the note first to change its laptop visibility.|Salva la nota prima di modificarne la visibilità sul computer.
`);

PeaLanguage.add(`
Underline|Sottolineato
Inline code|Codice nel testo
Clear formatting|Rimuovi formattazione
`);

PeaLanguage.add(`
Die {number} · D{sides}|Dado {number} · D{sides}
Die {number}, D{sides}. Hold or press Enter to change shape|Dado {number}, D{sides}. Tieni premuto o premi Invio per cambiare forma
Die {number}, D{sides}, result {value}. Hold or press Enter to change shape|Dado {number}, D{sides}, risultato {value}. Tieni premuto o premi Invio per cambiare forma
Ready to roll {count} dice|Pronto a lanciare {count} dadi
Ready to roll one die|Pronto a lanciare un dado
Ready to ask 8 Ball|Pronto a interrogare la palla 8
Ready to flip coin|Pronto a lanciare la moneta
Open note|Apri nota
Note settings|Impostazioni nota
Protect with fingerprint|Proteggi con impronta
Remove fingerprint protection|Rimuovi protezione con impronta
Unlock with fingerprint|Sblocca con impronta
Lock now|Blocca ora
Protected folder|Cartella protetta
Protected project|Progetto protetto
Protected task|Attività protetta
Protected note|Nota protetta
Unlock with fingerprint first|Sblocca prima con l’impronta
Unlock protected project members first|Sblocca prima gli elementi protetti del progetto
Remove fingerprint protection before exporting or restoring Planner|Rimuovi la protezione con impronta prima di esportare o ripristinare Planner
Remove folder protection before deleting it|Rimuovi la protezione della cartella prima di eliminarla
Remove note protection before duplicating it|Rimuovi la protezione della nota prima di duplicarla
Photo layout|Disposizione foto
Select cells|Seleziona celle
Align cells|Allinea celle
Align|Allinea
Align left|Allinea a sinistra
Center horizontally|Centra in orizzontale
Align right|Allinea a destra
Align top|Allinea in alto
Center vertically|Centra in verticale
Align bottom|Allinea in basso
Left|Sinistra
Center|Centro
Right|Destra
Top|Alto
Middle|Metà
Bottom|Basso
Cell|Cella
Row|Riga
Append row|Riga in fondo
Append column|Colonna in fondo
Row below|Riga sotto
Column right|Colonna a destra
Delete row|Elimina riga
Delete column|Elimina colonna
Line break in cell|A capo nella cella
Write after block|Scrivi dopo il blocco
Write beside block|Scrivi accanto al blocco
Write in column|Scrivi nella colonna
Move below columns|Sposta sotto le colonne
Move to column|Sposta nella colonna
Table limit reached|Limite della tabella raggiunto
Carousel|Carosello
Zoom photo|Ingrandisci foto
Photo group|Gruppo di foto
Equal columns|Colonne uguali
Wider left|Sinistra larga
Wider right|Destra larga
Stack|In pila
Masonry|Mosaico
Photoset|Serie di foto
Photos per row|Foto per riga
One to three per row, e.g. 1 2 3|Da una a tre per riga, es. 1 2 3
Use 1, 2 or 3 for each row and include every photo.|Usa 1, 2 o 3 per riga e includi tutte le foto.
Group consecutive images|Raggruppa immagini consecutive
Separate images|Separa immagini
Add photos|Aggiungi foto
Remove photo|Rimuovi foto
Earlier|Prima
Later|Dopo
Photo description|Descrizione della foto
Table of contents|Indice
Introduction|Introduzione
Photo|Foto
Photo width|Larghezza foto
Text width|Larghezza testo
Narrow|Stretta
Up to 40 photos per group|Fino a 40 foto per gruppo
Callout|Riquadro
Document excerpt|Estratto di documento
Sketch|Schizzo
Route|Itinerario
Citation|Citazione
Formula|Formula
Contents|Indice
Shared passage|Brano condiviso
Filtered collection|Raccolta filtrata
Place|Luogo
Tone|Tono
Call|Chiama
Email|E-mail
Open on phone|Apri sul telefono
Write before block|Scrivi prima del blocco
Group in toggle|Raggruppa in una sezione espandibile
Ungroup|Separa
Copy block link|Copia link al blocco
Select section|Seleziona sezione
Select branch|Seleziona ramo
Move item up|Sposta elemento in alto
Move item down|Sposta elemento in basso
Duplicate item|Duplica elemento
Move row up|Sposta riga in alto
Move row down|Sposta riga in basso
Move column left|Sposta colonna a sinistra
Move column right|Sposta colonna a destra
Move to note|Sposta in una nota
Copy to note|Copia in una nota
Save and move to|Salva e sposta in
Save and copy to|Salva e copia in
Choose a different destination with matching protection|Scegli un’altra destinazione con protezione compatibile
Choose independent blocks|Scegli blocchi indipendenti
Start number|Numero iniziale
Add timestamp|Aggiungi riferimento temporale
Playback speed|Velocità di riproduzione
Caption|Didascalia
Set destination|Imposta destinazione
Destination|Destinazione
Open destination|Apri destinazione
Remove link|Rimuovi link
Invalid contact|Contatto non valido
Invalid event dates|Date evento non valide
Add stop|Aggiungi tappa
Copy coordinates|Copia coordinate
Map|Mappa
Make independent copy|Crea copia indipendente
Copy this text into the current note?|Copiare il testo nella nota attuale?
Draw|Disegna
Eraser|Gomma
Copy code|Copia codice
Collection|Raccolta
Add to calendar|Aggiungi al calendario
Excerpt|Estratto
Heading depth|Livello dei titoli
Make citation|Crea citazione
Create task|Crea attività
Convert to bookmark|Converti in segnalibro
Insert as link|Inserisci come link
yes|sì
no|no
project|progetto
Less|Meno
Change type|Cambia tipo
Find / replace|Trova / sostituisci
Write above|Scrivi sopra
Write below|Scrivi sotto
Write beside|Scrivi accanto
Wrap in toggle|Raggruppa
Move outside|Sposta fuori
Insert outside|Inserisci fuori
Remove item|Rimuovi elemento
Item up|Elemento su
Item down|Elemento giù
Block up|Blocco su
Block down|Blocco giù
Row up|Riga su
Row down|Riga giù
Move left|A sinistra
Move right|A destra
Insert row|Nuova riga
Insert column|Nuova colonna
Group photos|Raggruppa foto
From device|Dal dispositivo
From URL|Da URL
Paste|Incolla
Bookmark|Segnalibro
Detach|Scollega
Point|Punto
Note link|Link a nota
Web|Web
Bullets|Elenco
Numbers|Numerazione
Gallery|Galleria
Heading 1|Titolo 1
Heading 2|Titolo 2
Heading 3|Titolo 3
Subpage|Sottopagina
Bullet list|Elenco puntato
Web link|Link web
Audio note|Nota audio
Alternative text|Testo alternativo
`);
PeaLanguage.applyStatic();
