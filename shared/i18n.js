"use strict";
// Translate UI strings only; user content and stored identifiers stay intact.
const PeaLanguage=(()=>{
 const key="mnml-language";
 let language="en";
 try{language=localStorage.getItem(key)==="it"?"it":"en";}catch{}
 const dictionary=Object.create(null);
 function add(lines){for(const line of lines.trim().split("\n")){const i=line.indexOf("|");if(i>0)dictionary[line.slice(0,i)]=line.slice(i+1);}}
 function t(value){return language==="it"&&typeof value==="string"&&Object.hasOwn(dictionary,value)?dictionary[value]:value;}
 function applyStatic(){
  document.documentElement.lang=language;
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
  localStorage.setItem(key,value);location.reload();
 }
 return {add,t,applyStatic,select,current:()=>language,locale:()=>language==="it"?"it-IT":"en-GB"};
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
Inspect connection information, latency and connection changes.|Consulta le informazioni di connessione, la latenza e i cambi di connessione.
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
CPU cluster frequency history|Cronologia frequenza cluster CPU
RAM usage history|Cronologia utilizzo RAM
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
RSS · Search|RSS · Ricerca
RSS · Settings|RSS · Impostazioni
Automatic|Automatico
Mark unread|Segna non letto
Mark read|Segna letto
Bookmark article|Salva nei preferiti
Remove bookmark|Rimuovi dai preferiti
Fetch article|Carica articolo
Media Studio sections|Sezioni Media Studio
Media Studio workspace|Area di lavoro Media Studio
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
Discard unsaved edits and leave Media Studio?|Scartare le modifiche non salvate e uscire da Media Studio?
Leave Media Studio|Esci da Media Studio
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
PeaLanguage.applyStatic();
