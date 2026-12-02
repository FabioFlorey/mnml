"use strict";
const sensorTypes={
 accelerometer:["Acceleration","m/s²","X Y Z","Acceleration including gravity, along the phone's three natural axes.","Motion and orientation detection.","Stationary magnitude is about 9.81 m/s²; individual axes depend on orientation. Movement changes the values. A stationary phone does not normally report zero on all three axes."],
 magnetic_field:["Magnetic field","µT","X Y Z","Calibrated magnetic field along three device axes.","Compass and orientation.","Earth's field is roughly 25–65 µT in magnitude away from metal and magnets. Local interference can make readings much larger or distort direction."],
 orientation:["Orientation","°","Azimuth Pitch Roll","Legacy Android orientation angles: azimuth, pitch and roll.","Describes device attitude; modern apps generally use rotation vectors.","Angles depend on position. Azimuth wraps at 360°; there is no preferred direction."],
 gyroscope:["Rotation rate","rad/s","X Y Z","Angular velocity around the three natural device axes.","Measures how fast the phone rotates.","Near zero when still; positive and negative rotation while moving are normal. Persistent offset when still may reflect sensor bias."],
 light:["Ambient light","lx","","Illuminance at the phone's light sensor in lux.","Automatic screen brightness and ambient-light detection.","Near zero in darkness, roughly 100–500 lx indoors, and thousands or more outdoors. Values depend on sensor placement and lighting, not device health."],
 pressure:["Air pressure","hPa","","Ambient atmospheric pressure, in hectopascals.","Altitude changes and weather-related measurements.","Around 1013 hPa is standard sea-level pressure; altitude and weather cause normal variation. A single value is not a weather forecast."],
 temperature:["Temperature","°C","","Legacy device temperature sensor reported by Android.","Reports a device-dependent temperature.","Compare similar conditions; this may not be the battery or room temperature."],
 proximity:["Proximity","cm","","Distance to a nearby object, or a binary near/far reading expressed in centimetres.","Used to turn off the screen near the face during calls.","Many phones report only a near value and the sensor maximum for far; it is not a precision distance meter."],
 gravity:["Gravity","m/s²","X Y Z","Estimated gravity vector relative to the device axes.","Separates orientation from movement.","Magnitude near 9.81 m/s² at rest is typical; individual components vary with tilt."],
 linear_acceleration:["Linear acceleration","m/s²","X Y Z","Estimated acceleration after gravity is removed.","Detects movement independently of phone orientation.","Near zero when motionless; changes with movement. Small residual offsets and noise are normal."],
 rotation_vector:["Rotation vector","","X Y Z W Error","Orientation encoded as quaternion components; the optional last component estimates heading uncertainty in radians.","Combines motion and magnetic data for orientation.","Quaternion components are normally between −1 and 1; when all four are present their squared sum is near one. Heading error is smaller when more certain; −1 means unavailable."],
 relative_humidity:["Humidity","%","","Relative humidity of surrounding air.","Environmental monitoring.","0–100% relative humidity is the ordinary physical range. Humidity depends on the environment, not the phone's health."],
 ambient_temperature:["Ambient temperature","°C","","Temperature of the surrounding air as reported by a dedicated sensor.","Environmental monitoring.","Depends on surroundings and sensor heating. It is not necessarily the battery temperature."],
 magnetic_field_uncalibrated:["Uncalibrated magnetic field","µT","X Y Z Bias-X Bias-Y Bias-Z","Magnetic field before hard-iron bias correction, with estimated biases.","Calibration and magnetic-interference diagnosis.","Compare with the calibrated field. Bias and local magnets can change the values; no universal ideal per axis."],
 game_rotation_vector:["Game rotation vector","","X Y Z W","Orientation quaternion derived without magnetic north correction.","Smooth relative orientation for games.","Components are normally between −1 and 1; the reference heading may drift, which is expected."],
 gyroscope_uncalibrated:["Uncalibrated rotation rate","rad/s","X Y Z Bias-X Bias-Y Bias-Z","Angular velocity without drift compensation, followed by estimated biases.","Shows raw rotation measurements and calibration estimates.","Near stationary bias when still; rotation changes the axes. Some offset is normal."],
 significant_motion:["Significant motion","","","One-shot event indicating movement significant enough to change location.","Power-efficient motion detection.","No live numeric quality range. The last event is retained until another arrives; no event while still is normal."],
 step_detector:["Step detector","","","Event emitted when a step is detected.","Activity tracking.","Each detected step typically reports 1. No event while stationary is normal."],
 step_counter:["Step counter","steps","","Cumulative steps reported since reboot while the sensor is activated.","Counts walking activity.","Normally increases with steps; it is not necessarily today's total. No universal good or bad count."],
 geomagnetic_rotation_vector:["Geomagnetic rotation vector","","X Y Z W Error","Orientation quaternion derived primarily from accelerometer and magnetometer; optional heading error in radians.","Lower-power orientation tracking.","Quaternion components are normally between −1 and 1. Magnetic interference can reduce heading accuracy."],
 heart_rate:["Heart rate","bpm","","Heart rate reported by a dedicated Android sensor.","Fitness or wellness monitoring.","Depends on the person and activity; a phone sensor is not a diagnosis. Unreliable/no-contact readings should not be interpreted."],
 tilt_detector:["Tilt detector","","","Event reporting a significant change in device tilt.","Gesture and orientation awareness.","Event-driven, not a continuous angle or health score."],
 wake_gesture:["Wake gesture","","","One-shot event intended to wake a device.","Gesture-based wake.","Waiting without a gesture is normal; it is not a continuous measurement."],
 glance_gesture:["Glance gesture","","","One-shot event indicating a glance-like gesture.","Context-aware display behavior.","Event-only; no universal numeric quality range."],
 pick_up_gesture:["Pick-up gesture","","","One-shot event indicating the phone was picked up.","Lift-to-wake and context detection.","No event when untouched is normal."],
 wrist_tilt_gesture:["Wrist tilt","","","Event indicating a wrist-tilt gesture.","Wearable display wake.","No continuous angle or good/bad range."],
 device_orientation:["Device orientation","","","Discrete orientation state relative to the phone's natural orientation.","Screen rotation decisions.","Typically 0–3 for the four orientations; a changing state while rotating is normal."],
 pose_6dof:["Six-axis pose","","","Position and orientation estimate with vendor/framework-defined pose components.","Motion tracking in three-dimensional space.","No universal good/bad vector; position depends on the reference frame."],
 stationary_detect:["Stationary detection","","","Event indicating the device has become stationary.","Power-aware context detection.","No event during movement is normal."],
 motion_detect:["Motion detection","","","Event indicating movement.","Power-aware context detection.","No continuous value; waiting while stationary is normal."],
 heart_beat:["Heartbeat","","","Heartbeat event with confidence reported by the sensor.","Beat detection, not a continuous heart-rate reading.","Confidence is sensor-dependent; this is not a medical assessment."],
 low_latency_offbody_detect:["Off-body detection","","","Reports whether a wearable is detected on or off the body.","Wearable context and power management.","State depends on whether the device is worn."],
 accelerometer_uncalibrated:["Uncalibrated acceleration","m/s²","X Y Z Bias-X Bias-Y Bias-Z","Acceleration including gravity before bias correction, followed by estimated biases.","Calibration and motion diagnosis.","At rest, corrected magnitude should be near gravity; raw axes and biases vary with orientation and calibration."],
 hinge_angle:["Hinge angle","°","","Angle of a foldable device's hinge.","Adapts UI to folded and unfolded positions.","Depends on hinge position and supported range; neither folded nor unfolded is inherently bad."],
 head_tracker:["Head tracker","","","Head orientation and angular velocity supplied by a compatible sensor.","Spatial-audio orientation tracking.","Values depend on reference frame and movement; no universal preferred angle."],
 accelerometer_limited_axes:["Limited-axis acceleration","","","Acceleration on supported axes, with axis-support flags.","Motion sensing on devices that lack all three axes.","Only supported axes are meaningful; no universal preferred value."],
 gyroscope_limited_axes:["Limited-axis rotation","","","Angular velocity on supported axes, with axis-support flags.","Rotation sensing on devices that lack all three axes.","Near zero on supported axes when still; flags describe capabilities."],
 accelerometer_limited_axes_uncalibrated:["Limited-axis raw acceleration","","","Uncalibrated acceleration, bias and supported-axis information.","Motion calibration on limited-axis hardware.","Only supported axes are meaningful; no universal preferred value."],
 gyroscope_limited_axes_uncalibrated:["Limited-axis raw rotation","","","Uncalibrated angular velocity, bias and supported-axis information.","Rotation calibration on limited-axis hardware.","Only supported axes are meaningful; no universal preferred value."],
 heading:["Heading","°","Heading Error","Heading and estimated heading accuracy in degrees.","Direction estimation.","Heading wraps around 360°; smaller estimated error is better. Direction itself has no good/bad value."],
 dynamic_sensor_meta:["Dynamic sensor metadata","","","Framework metadata about dynamic sensor availability.","Identifies sensor connections and disconnections.","Not a physical measurement; some devices do not expose event data to ordinary apps."]
};
const sensorDescriptionsIT={
 accelerometer:["Accelerazione, inclusa la gravità, lungo i tre assi naturali del telefono.","Rilevamento di movimento e orientamento.","A riposo il modulo è circa 9,81 m/s²; i singoli assi dipendono dall'orientamento. Il movimento modifica i valori. Un telefono fermo normalmente non indica zero su tutti e tre gli assi."],
 magnetic_field:["Campo magnetico calibrato lungo i tre assi del dispositivo.","Bussola e orientamento.","Il campo terrestre ha un modulo di circa 25–65 µT lontano da metalli e magneti. Le interferenze locali possono aumentare i valori o alterare la direzione."],
 orientation:["Angoli di orientamento Android meno recenti: azimut, beccheggio e rollio.","Descrive l'assetto del dispositivo; le app moderne usano generalmente vettori di rotazione.","Gli angoli dipendono dalla posizione. L'azimut si ripete ogni 360°; non esiste una direzione preferibile."],
 gyroscope:["Velocità angolare attorno ai tre assi naturali del dispositivo.","Misura la rapidità di rotazione del telefono.","Vicino a zero a riposo; valori positivi e negativi durante il movimento sono normali. Uno scostamento persistente a riposo può dipendere dal sensore."],
 light:["Illuminamento sul sensore di luce del telefono, in lux.","Luminosità automatica dello schermo e rilevamento della luce ambiente.","Quasi zero al buio, circa 100–500 lx al chiuso e migliaia all'aperto. Dipende da posizione del sensore e illuminazione, non dallo stato del dispositivo."],
 pressure:["Pressione atmosferica ambiente, in ettopascal.","Variazioni di quota e misure meteorologiche.","Circa 1013 hPa è la pressione standard al livello del mare; quota e meteo causano variazioni normali. Un solo valore non è una previsione meteorologica."],
 temperature:["Temperatura del dispositivo fornita dal sensore Android meno recente.","Indica una temperatura dipendente dal dispositivo.","Confrontare condizioni simili; potrebbe non essere la temperatura della batteria o dell'ambiente."],
 proximity:["Distanza da un oggetto vicino oppure lettura binaria vicino/lontano in centimetri.","Spegne lo schermo quando il telefono è vicino al viso durante le chiamate.","Molti telefoni indicano solo un valore vicino e il massimo del sensore per lontano; non è un distanziometro di precisione."],
 gravity:["Vettore di gravità stimato rispetto agli assi del dispositivo.","Separa l'orientamento dal movimento.","A riposo è tipico un modulo vicino a 9,81 m/s²; le componenti variano con l'inclinazione."],
 linear_acceleration:["Accelerazione stimata dopo aver sottratto la gravità.","Rileva il movimento indipendentemente dall'orientamento.","Vicino a zero da fermo; varia con il movimento. Piccoli scostamenti residui e rumore sono normali."],
 rotation_vector:["Orientamento codificato in componenti di un quaternione; l'ultima componente opzionale stima l'incertezza della direzione in radianti.","Combina dati di movimento e magnetici per l'orientamento.","Le componenti del quaternione sono normalmente tra −1 e 1; con quattro componenti la somma dei quadrati è circa uno. Un errore di direzione minore indica maggiore certezza; −1 significa non disponibile."],
 relative_humidity:["Umidità relativa dell'aria circostante.","Monitoraggio ambientale.","L'intervallo fisico ordinario è 0–100%. Dipende dall'ambiente, non dallo stato del telefono."],
 ambient_temperature:["Temperatura dell'aria misurata da un sensore dedicato.","Monitoraggio ambientale.","Dipende dall'ambiente e dal riscaldamento del sensore. Non è necessariamente la temperatura della batteria."],
 magnetic_field_uncalibrated:["Campo magnetico prima della correzione della polarizzazione magnetica, con le stime degli scostamenti.","Calibrazione e diagnosi di interferenze magnetiche.","Confrontare con il campo calibrato. Scostamenti e magneti locali possono modificare i valori; non esiste un valore ideale universale per asse."],
 game_rotation_vector:["Quaternione di orientamento senza correzione rispetto al nord magnetico.","Orientamento relativo fluido per i giochi.","Le componenti sono normalmente tra −1 e 1. La direzione di riferimento può derivare nel tempo."],
 gyroscope_uncalibrated:["Velocità angolare senza compensazione della deriva, seguita dalle stime degli scostamenti.","Mostra rotazione grezza e stime di calibrazione.","A riposo è vicino allo scostamento del sensore; la rotazione modifica gli assi. Un certo scostamento è normale."],
 significant_motion:["Evento singolo che indica un movimento sufficiente a cambiare posizione.","Rilevamento del movimento a basso consumo.","Non esiste un intervallo numerico di qualità. L'ultimo evento resta fino al successivo; nessun evento a riposo è normale."],
 step_detector:["Evento emesso quando viene rilevato un passo.","Monitoraggio dell'attività.","Ogni passo rilevato indica normalmente 1. Nessun evento da fermo è normale."],
 step_counter:["Passi cumulativi dall'avvio riportati mentre il sensore è attivo.","Conteggio dell'attività di camminata.","Normalmente aumenta con i passi; non è necessariamente il totale giornaliero. Non esiste un conteggio universalmente buono o cattivo."],
 geomagnetic_rotation_vector:["Quaternione di orientamento ricavato soprattutto da accelerometro e magnetometro; errore di direzione opzionale in radianti.","Orientamento a minor consumo.","Le componenti sono normalmente tra −1 e 1. Le interferenze magnetiche possono ridurre la precisione della direzione."],
 heart_rate:["Frequenza cardiaca fornita da un sensore Android dedicato.","Monitoraggio di attività fisica o benessere.","Dipende dalla persona e dall'attività; il sensore del telefono non fornisce una diagnosi. Non interpretare misure inaffidabili o senza contatto."],
 tilt_detector:["Evento che indica una variazione significativa dell'inclinazione del dispositivo.","Rilevamento di gesti e orientamento.","È un evento, non un angolo continuo o un indicatore di salute."],
 wake_gesture:["Evento singolo destinato a risvegliare il dispositivo.","Risveglio tramite gesto.","L'attesa senza un gesto è normale; non è una misura continua."],
 glance_gesture:["Evento che indica un gesto simile a uno sguardo.","Visualizzazione sensibile al contesto.","Solo eventi; nessun intervallo numerico di qualità universale."],
 pick_up_gesture:["Evento singolo che indica che il telefono è stato sollevato.","Attivazione al sollevamento e rilevamento del contesto.","Nessun evento quando non viene toccato è normale."],
 wrist_tilt_gesture:["Evento che indica un gesto di inclinazione del polso.","Attivazione dello schermo di un dispositivo indossabile.","Nessun angolo continuo o intervallo di qualità."],
 device_orientation:["Stato discreto relativo all'orientamento naturale del telefono.","Decisioni sulla rotazione dello schermo.","Tipicamente 0–3 per i quattro orientamenti; è normale che lo stato cambi ruotando."],
 pose_6dof:["Stima di posizione e orientamento con componenti definite dal produttore o dal sistema.","Tracciamento del movimento nello spazio tridimensionale.","Nessun vettore ideale universale; la posizione dipende dal sistema di riferimento."],
 stationary_detect:["Evento che indica che il dispositivo è diventato stazionario.","Rilevamento del contesto a basso consumo.","Nessun evento durante il movimento è normale."],
 motion_detect:["Evento che indica movimento.","Rilevamento del contesto a basso consumo.","Nessun valore continuo; l'attesa da fermo è normale."],
 heart_beat:["Evento di battito cardiaco con confidenza riportata dal sensore.","Rilevamento di battiti, non frequenza cardiaca continua.","La confidenza dipende dal sensore; non è una valutazione medica."],
 low_latency_offbody_detect:["Indica se un dispositivo indossabile è rilevato sul corpo o fuori dal corpo.","Gestione del contesto e del consumo.","Lo stato dipende dall'uso del dispositivo indossabile."],
 accelerometer_uncalibrated:["Accelerazione inclusa la gravità prima della correzione degli scostamenti, seguita dalle stime degli scostamenti.","Calibrazione e diagnosi del movimento.","A riposo il modulo corretto dovrebbe essere vicino alla gravità; assi grezzi e scostamenti dipendono da orientamento e calibrazione."],
 hinge_angle:["Angolo della cerniera di un dispositivo pieghevole.","Adatta l'interfaccia alla posizione aperta o chiusa.","Dipende dalla cerniera e dal campo supportato; né aperto né chiuso è intrinsecamente negativo."],
 head_tracker:["Orientamento della testa e velocità angolare da un sensore compatibile.","Tracciamento dell'orientamento per audio spaziale.","Dipende dal riferimento e dal movimento; nessun angolo preferibile universale."],
 accelerometer_limited_axes:["Accelerazione sugli assi supportati, con indicatori degli assi disponibili.","Rilevamento del movimento su dispositivi privi di tutti e tre gli assi.","Solo gli assi supportati sono significativi; nessun valore preferibile universale."],
 gyroscope_limited_axes:["Velocità angolare sugli assi supportati, con indicatori degli assi disponibili.","Rilevamento del movimento su dispositivi privi di tutti e tre gli assi.","Vicino a zero a riposo sugli assi supportati; gli indicatori descrivono le capacità."],
 accelerometer_limited_axes_uncalibrated:["Accelerazione non calibrata, scostamenti e informazioni sugli assi supportati.","Calibrazione del movimento su hardware ad assi limitati.","Solo gli assi supportati sono significativi; nessun valore preferibile universale."],
 gyroscope_limited_axes_uncalibrated:["Velocità angolare non calibrata, scostamenti e informazioni sugli assi supportati.","Calibrazione della rotazione su hardware ad assi limitati.","Solo gli assi supportati sono significativi; nessun valore preferibile universale."],
 heading:["Direzione e precisione stimata della direzione in gradi.","Stima della direzione.","La direzione si ripete ogni 360°; un errore stimato minore è preferibile. La direzione non ha un valore buono o cattivo."],
 dynamic_sensor_meta:["Metadati del sistema sulla disponibilità dei sensori dinamici.","Identifica connessioni e disconnessioni dei sensori.","Non è una misura fisica; alcuni dispositivi non espongono eventi alle app ordinarie."]
};
const italianMeasurement=()=>typeof PeaLanguage!=="undefined"&&PeaLanguage.current()==="it";
const measurementLabels={
 "Right":"a destra","Left":"a sinistra","Forward tilt direction":"in avanti","Backward":"indietro","GNSS sky plot: horizon outside, zenith at centre":"Mappa del cielo GNSS: orizzonte esterno, zenit al centro","Relative barometric altitude":"Quota barometrica relativa","Digital microphone amplitude, dBFS":"Ampiezza digitale microfono, dBFS","Magnetic field direction relative to phone axes":"Direzione del campo magnetico rispetto agli assi del telefono","Sensor":"Sensore","Relative yaw":"Imbardata relativa","Azimuth":"Azimut","Error":"Errore","Yaw":"Imbardata","Light":"Luce","Reading":"Misurazione","In use":"In uso","GPS position":"Posizione GPS","Lateral tilt":"Inclinazione laterale","Microphone":"Microfono","Heading":"Direzione","Magnetic":"Nord magnetico","Magnetic heading":"Direzione magnetica","Gravity + magnetometer":"Gravità + magnetometro",
 "now":"Ora","Low magnetic accuracy":"Precisione bassa","Level":"Livella","Relative":"Relativo","Side":"Laterale","Forward":"Longitudinale",
 "Face up":"Schermo in alto","Face down":"Schermo in basso","Type":"Tipo","Mode":"Modalità","Range":"Campo di misura","Resolution":"Risoluzione","Nominal power":"Consumo nominale","Samples":"Campioni",
 "No contact":"Nessun contatto","Unreliable":"Inaffidabile","Low":"Bassa","Medium":"Media","High":"Alta","Magnitude":"Modulo",
 "G-force":"Forza G","Field axes":"Assi del campo","Elevation change":"Variazione di quota","Pressure altitude":"Quota barometrica","Relative altitude":"Quota relativa","Estimate":"Stima",
 "Azimuth / relative yaw":"Azimut / imbardata relativa","Azimuth / yaw":"Azimut / imbardata","Pitch":"Beccheggio","Roll":"Rollio","Angular velocity":"Velocità angolare","Calibrated":"Calibrata","Uncalibrated":"Non calibrata",
 "Peak G-force":"Picco forza G","Peak linear acceleration":"Picco accelerazione lineare","Peak rotation speed":"Picco velocità di rotazione","Acceleration axes":"Assi accelerazione","Vibration RMS":"RMS vibrazione","Vibration peak":"Picco vibrazione","Sample rate":"Frequenza di campionamento",
 "Air temperature":"Temperatura dell’aria","Position":"Posizione","Position uncertainty":"Incertezza di posizione","Horizontal":"Orizzontale","Vertical":"Verticale","Vertical accuracy":"Precisione verticale","GPS altitude":"Quota GPS","Ellipsoid height":"Altezza ellissoidica","Visible":"Visibili","Used":"Usati","Sound amplitude":"Ampiezza sonora","Strongest bin":"Componente più intensa","Unprocessed":"Non elaborato",
 "Waiting for satellite fix":"In attesa della posizione satellitare","Stale fix":"Posizione non aggiornata","Enable device location":"Attiva la posizione del dispositivo","GPS unavailable":"GPS non disponibile","Microphone unavailable":"Microfono non disponibile","Microphone interrupted":"Microfono interrotto","No signal or muted":"Nessun segnale o microfono silenziato","Waiting for event":"In attesa di un evento","Android sensor access unavailable":"Accesso ai sensori Android non disponibile","Unavailable / waiting":"Non disponibile / in attesa","Event-driven":"Su evento","No":"No","recent 20 seconds":"Ultimi 20 secondi","Resume measurement":"Riprendi misura","Stopped · resume to measure":"Fermo · riprendi per misurare","Primary reading":"Misura principale","Details":"Dettagli",
 "Session steps count observed increases while measuring. Paused intervals are excluded. Android reports a cumulative counter, not a daily total.":"Conta gli aumenti osservati durante la misura, escludendo le pause. Android fornisce un contatore cumulativo, non il totale giornaliero.","Value":"Valore","Calibration":"Calibrazione","Input changed; recalibrate":"Ingresso cambiato; ricalibra","Sound level":"Livello sonoro","Slope difference":"Differenza di inclinazione","Reference slope":"Inclinazione di riferimento","Current slope":"Inclinazione attuale","Relative level bubble":"Bolla della livella a confronto","Aligned":"Allineato","Higher":"più alto","Lower":"più basso","Hold steady":"Tieni fermo","Microphone level":"Livello del microfono","Pressure change":"Variazione di pressione","Pressure change since opening":"Variazione di pressione dal riferimento","Reference":"Riferimento","Field direction · phone axes":"Direzione del campo · assi del telefono","(est.)":"(stima)","Manufacturer":"Produttore","Max range":"Campo massimo","Wake-up sensor":"Sensore di risveglio","Reported accuracy":"Precisione indicata","Unknown":"Sconosciuto","Unavailable":"Non disponibile","Recent sensor samples":"Campioni recenti del sensore","Steps":"Passi","Session steps":"Passi della sessione","Total":"Totale","Peak":"Picco","Calibrate sound level":"Calibra livello sonoro",
 "Acceleration":"Accelerazione","Rotation rate":"Velocità di rotazione","Air pressure":"Pressione atmosferica","Rotation vector":"Vettore di rotazione","Game rotation vector":"Vettore di rotazione relativo","Geomagnetic rotation vector":"Vettore di rotazione geomagnetica","Uncalibrated acceleration":"Accelerazione non calibrata","Uncalibrated magnetic field":"Campo magnetico non calibrato","Uncalibrated rotation rate":"Velocità di rotazione non calibrata","Step counter":"Contapassi","Step detector":"Rilevatore di passi","Temperature":"Temperatura","Humidity":"Umidità","Ambient temperature":"Temperatura ambiente","Device orientation":"Orientamento dispositivo","Significant motion":"Movimento significativo","Tilt detector":"Rilevatore di inclinazione","Wake gesture":"Gesto di risveglio","Glance gesture":"Gesto di sguardo","Pick-up gesture":"Gesto di sollevamento","Wrist tilt":"Inclinazione del polso","Six-axis pose":"Posa a sei assi","Stationary detection":"Rilevamento stazionarietà","Motion detection":"Rilevamento movimento","Heartbeat":"Battito cardiaco","Off-body detection":"Rilevamento fuori dal corpo","Hinge angle":"Angolo cerniera","Head tracker":"Tracciamento della testa","Limited-axis acceleration":"Accelerazione ad assi limitati","Limited-axis rotation":"Rotazione ad assi limitati","Limited-axis raw acceleration":"Accelerazione grezza ad assi limitati","Limited-axis raw rotation":"Rotazione grezza ad assi limitati","Dynamic sensor metadata":"Metadati sensori dinamici","Bias-X":"Scostamento X","Bias-Y":"Scostamento Y","Bias-Z":"Scostamento Z",
 "Near":"Vicino","Far":"Lontano","Stale":"Non aggiornato","Last event":"Ultimo evento","Last update":"Ultimo aggiornamento","last sample":"ultimo campione","ago":"fa","steps":"passi","steps/min":"passi/min","count":"numero","Up":"Alto","Ref":"Rif."
};
const mText=value=>italianMeasurement()&&Object.hasOwn(measurementLabels,value)?measurementLabels[value]:readingText(value);
const mNumber=value=>italianMeasurement()?String(value).replace(/(\d)\.(\d)/g,"$1,$2"):String(value);
function cardinal(angle,long=false){
 const i=Math.round(angle/45)%8;
 if(italianMeasurement())return (long?["Nord","Nord-est","Est","Sud-est","Sud","Sud-ovest","Ovest","Nord-ovest"]:["N","NE","E","SE","S","SO","O","NO"])[i];
 return (long?["North","Northeast","East","Southeast","South","Southwest","West","Northwest"]:["N","NE","E","SE","S","SW","W","NW"])[i];
}
// Inclination is the departure of the display plane from horizontal,
// independent of heading and of whether the phone is face up or down.
function rotationInclination(s){
 const q=quaternion(s);if(!q)return null;
 return Math.acos(Math.min(1,Math.abs(rotateVector(q,[0,0,1])[2])))*180/Math.PI;
}
function referenceNumber(value){
 const text=String(value??"").trim();
 return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text)?Number(text.replace(",",".")):null;
}
const sensorType=s=>typeof s.type==="string"&&s.type.startsWith("android.sensor.")?sensorTypes[s.type.slice(15)]:null;
const sensorNumber=v=>finite(v)?Number(v.toPrecision(6)).toString():"—";
function sensorValue(s){
 if(!Array.isArray(s.values))return s.state==="Waiting"?(s.mode===2||s.mode===3?"Waiting for event":"Waiting"):s.state||"Unavailable";
 const type=sensorType(s),unit=type?.[1]||"",labels=type?.[2]?.split(" ")||[];
 return s.values.map((v,i)=>{
  let u=unit;if(labels[i]==="Error"&&s.type!=="android.sensor.heading")u="rad";
  return (labels[i]?mText(labels[i])+" ":"")+mNumber(sensorNumber(v))+(u?" "+u:"");
 }).join(" · ")||"Event";
}
function sensorAge(s){
 if(!Array.isArray(s.values)||!finite(s.ageMs))return "";
 if(s.mode===0&&s.ageMs>5000)return mText("Stale")+" · "+Math.floor(s.ageMs/1000)+" s";
 if(s.state!=="Reading")return mText(s.state)+" · "+mText("last sample")+" "+Math.floor(s.ageMs/1000)+" s "+mText("ago");
 if(s.mode===2||s.mode===3)return mText("Last event")+" · "+Math.floor(s.ageMs/1000)+" s "+mText("ago");
 if(s.mode===1&&s.ageMs>=1000)return mText("Last update")+" · "+Math.floor(s.ageMs/1000)+" s "+mText("ago");
 return "";
}
const accuracyNames={[-1]:"No contact",0:"Unreliable",1:"Low",2:"Medium",3:"High"};
function sensorExplanation(s){
 const t=sensorType(s),mode=["Continuous","On change","One-shot","Event-driven"][s.mode]||"Unknown";
 const body=italianMeasurement()?(sensorDescriptionsIT[sensorKey(s)]||["Android espone i valori del sensore, ma il formato specifico del produttore non è documentato qui.","I valori grezzi permettono di verificare la ricezione di dati; unità e componenti possono dipendere dal produttore.","Non esiste un intervallo generale affidabile. Consultare la documentazione del produttore prima di interpretare i valori come unità fisiche."]):t?t.slice(3):["Android exposes this sensor's values but its manufacturer-specific format is not documented here.","Raw values help inspect whether the sensor reports data. Units and component meanings may be vendor-specific.","No reliable general good/bad range is available. Compare against the manufacturer's documentation rather than interpreting raw values as physical units."];
 const meta=[s.vendor,s.type,mText(mode),finite(s.range)?mText("Max range")+": "+mNumber(sensorNumber(s.range))+(t?.[1]?" "+t[1]:""):"",finite(s.resolution)?mText("Resolution")+": "+mNumber(sensorNumber(s.resolution)):"",finite(s.power)?mText("Nominal power")+": "+mNumber(sensorNumber(s.power))+" mA":"",s.wakeUp?mText("Wake-up sensor"):"",accuracyNames[s.accuracy]?mText("Reported accuracy")+": "+mText(accuracyNames[s.accuracy]):"",sensorAge(s)].filter(Boolean).join(" · ");
 return {body,meta};
}
const panels=["instruments-section","sensors-section"];
let panel="instruments-section";
function selectPanel(id,scroll=true){
 if(!panels.includes(id))id="instruments-section";
 if(panel==="instruments-section"&&id!==panel)closeTool();
 if(panel!==id){if($("sensor-inspector").open)$("sensor-inspector").close();resumeSensor=null;resumeScope=null;}
 panel=id;
 for(const p of panels)$(p).hidden=p!==id;
 $("tools-view-title").textContent=tr(id==="sensors-section"?"Sensors":"Tools");
 for(const a of document.querySelectorAll("#instrument-nav [data-panel]")){
  if(a.dataset.panel===id)a.setAttribute("aria-current","page");
  else a.removeAttribute("aria-current");
 }
 if(scroll)window.scrollTo(0,0);
 syncSensors();
}
const sensorGroups=["Motion","Orientation","Environment","Activity","Advanced"];
const groupTypes={
 Motion:["accelerometer","gyroscope","gravity","linear_acceleration"],
 Orientation:["magnetic_field","rotation_vector","game_rotation_vector","geomagnetic_rotation_vector","orientation","heading","device_orientation"],
 Environment:["light","pressure","proximity","relative_humidity","ambient_temperature","temperature","hinge_angle"],
 Activity:["step_detector","step_counter","significant_motion","tilt_detector","motion_detect","stationary_detect","heart_rate","heart_beat","pick_up_gesture","wake_gesture","glance_gesture","wrist_tilt_gesture","low_latency_offbody_detect"]
};
const sensorKey=s=>s.type?.startsWith("android.sensor.")?s.type.slice(15):"";
const vectors=new Set(["accelerometer","gyroscope","magnetic_field","gravity","linear_acceleration","accelerometer_uncalibrated","gyroscope_uncalibrated","magnetic_field_uncalibrated"]);
const rotations=new Set(["rotation_vector","game_rotation_vector","geomagnetic_rotation_vector"]);
const shortNames={accelerometer:"Accelerometer",gyroscope:"Gyroscope",magnetic_field:"Magnetometer",gravity:"Gravity",linear_acceleration:"Linear acceleration",light:"Light",pressure:"Pressure",proximity:"Proximity",rotation_vector:"Rotation",game_rotation_vector:"Game rotation",geomagnetic_rotation_vector:"Geomagnetic rotation",step_counter:"Steps",step_detector:"Step detector"};
function sensorGroup(s){if(s.primary===false)return "Advanced";return sensorGroups.find(g=>groupTypes[g]?.includes(sensorKey(s)))||"Advanced";}
// Classification describes the Android measurement contract, not proof
// of the silicon implementation (drivers may fuse or correct raw inputs).
const derivedSensors=new Set(["gravity","linear_acceleration","rotation_vector","game_rotation_vector","geomagnetic_rotation_vector","orientation","heading","device_orientation","pose_6dof","step_counter","step_detector","significant_motion","tilt_detector","motion_detect","stationary_detect","pick_up_gesture","wake_gesture","glance_gesture","wrist_tilt_gesture"]);
const physicalSensors=new Set(["accelerometer","accelerometer_uncalibrated","gyroscope","gyroscope_uncalibrated","magnetic_field","magnetic_field_uncalibrated","light","pressure","proximity","relative_humidity","ambient_temperature","temperature","heart_rate","hinge_angle"]);
function sensorClass(s){
 const key=sensorKey(s);
 if(!key)return typeof s.type==="string"&&s.type?"Vendor-specific":"Android sensor";
 if(derivedSensors.has(key))return "Derived / fused";
 if(physicalSensors.has(key))return "Physical measurement";
 return "Android sensor";
}
function observedSensorRate(s){
 return s.mode===0&&s.state==="Reading"&&finite(s.ageMs)&&s.ageMs>=0&&s.ageMs<=1000&&finite(s.observedHz)&&s.observedHz>0?s.observedHz:null;
}
function sensorName(s){const label=shortNames[sensorKey(s)]||sensorType(s)?.[0];return label?mText(label):s.name;}
function rounded(v,d=2){return finite(v)?Number(v.toFixed(d)).toString():"—";}
function magnitude(s){return vectors.has(sensorKey(s))&&s.values?.length>=3&&s.values.slice(0,3).every(finite)?Math.hypot(...s.values.slice(0,3)):null;}
function rotationAngles(s){
 if(!rotations.has(sensorKey(s))||!s.values||s.values.length<3||!s.values.slice(0,3).every(finite))return null;
 let [x,y,z,w]=s.values;if(s.values.length>=4&&!finite(w))return null;if(!finite(w))w=Math.sqrt(Math.max(0,1-x*x-y*y-z*z));
 const norm=Math.hypot(x,y,z,w);if(!norm)return null;[x,y,z,w]=[x,y,z,w].map(v=>v/norm);
 const deg=180/Math.PI;
 return [((Math.atan2(2*(x*y-z*w),1-2*(x*x+z*z))*deg)+360)%360,Math.asin(Math.max(-1,Math.min(1,-2*(y*z+x*w))))*deg,Math.atan2(-2*(x*z-y*w),1-2*(x*x+y*y))*deg];
}
function sensorSummary(s){
 if(!s.values?.length)return mText(sensorValue(s));
 const key=sensorKey(s),mag=magnitude(s),unit=sensorType(s)?.[1]||"",v=s.values[0];
 if(s.mode===2||s.mode===3)return mText("Event")+(finite(s.samples)?" · "+s.samples:"");
 if(finite(mag))return rounded(mag)+" "+unit;
 if(key==="proximity"&&finite(v)&&finite(s.range))return (v===0?mText("Near")+" · ":v>=s.range?mText("Far")+" · ":"")+rounded(v)+" cm";
 const angles=rotationAngles(s);
 if(angles)return mText("Tilt")+" "+mNumber(rounded(rotationInclination(s),1))+"°";
 if(key==="device_orientation"&&Number.isInteger(v)&&v>=0&&v<=3)return ["0°","90°","180°","270°"][v];
 if(!sensorType(s)&&s.values.length>2)return s.values.slice(0,2).map(sensorNumber).join(" · ")+" · …";
 return s.values.length===1?sensorNumber(v)+(unit?" "+unit:""):sensorValue(s);
}
function sensorComponents(s){
 if(!s.values?.length)return [];
 const t=sensorType(s),labels=t?.[2]?.split(" ")||[],unit=t?.[1]||"";
 const rows=s.values.map((v,i)=>[labels[i]||mText("Value")+" "+(i+1),sensorNumber(v)+(labels[i]==="Error"&&sensorKey(s)!=="heading"?" rad":unit?" "+unit:"")]);
 const mag=magnitude(s);if(finite(mag))rows.unshift(["Magnitude",rounded(mag,3)+" "+unit]);
 const angles=rotationAngles(s);if(angles)rows.unshift(...angles.map((v,i)=>[["Azimuth / relative yaw","Pitch","Roll"][i],rounded(v,1)+"°"]));
 return rows;
}
let scopeGap=false,sensorEnabled=true,sensorForeground=true,sensorToken=0,sensorActive=false,sensorRows=new Map(),groupNodes=new Map(),selectedSensor=null,scopeSamples=[],scopeLast=null,resumeSensor=null,scopeBounds=null,scopeReference=null,scopeLastReading=null,scopeFrozenAt=null,resumeScope=null;
function groupNode(group){
 let g=groupNodes.get(group);if(g)return g;
 const details=document.createElement("details"),summary=document.createElement("summary"),title=document.createElement("span"),count=document.createElement("small"),list=document.createElement("dl");
 details.className="sensor-group";details.open=group!=="Advanced";title.textContent=mText(group);summary.append(title,count);details.append(summary,list);
 $("sensor-details").append(details);g={details,list,count};groupNodes.set(group,g);return g;
}
const sensorIdentity=s=>JSON.stringify([s.type,s.name,s.vendor,s.wakeUp,s.primary]);
const sensorMetaHelp={
 "Sensor class":["Classifies the Android measurement type, not the physical chip implementation.","Physical measurement types may still use calibration and filtering. Derived or fused types estimate a quantity using other sensor data.","Vendor-specific types may have undocumented units and components."],
 "Maximum nominal rate":["Maximum nominal sample rate inferred from the driver's minimum delay.","It describes the capability reported by Android, not the rate currently delivered.","The selected monitoring rate and hardware may limit actual delivery."],
 "Observed rate":["Observed native sensor events per second, calculated from recent event timestamps.","The graph displays a lower-rate preview; this is not the graph refresh rate.","No rate is estimated for event-driven sensors or when readings are unavailable."],
 Type:["Android sensor type identifier, which identifies the measurement contract rather than a specific chip.","Distinguishes framework-standard types from manufacturer-specific types.","Vendor identifiers have no standardized numerical interpretation."],
 Mode:["How Android delivers measurements: continuous, on change, one-shot or special event.","Determines whether a reading should update continuously or only when something changes.","A long gap is normal for an unchanged or event-driven sensor, but may be stale for continuous sensors."],
 Accuracy:["Android's reported calibration/reliability category. Not every sensor supplies meaningful accuracy flags.","Helps interpret whether calibrated measurements are trustworthy.","High is generally preferable; lower accuracy can be normal during calibration or magnetic interference. It is not a guaranteed numerical error bound."],
 Range:["Maximum range reported by the sensor driver, expressed in the sensor's measurement units where known.","Indicates the documented measurement limit, not the current reading.","Larger range is not inherently better; readings near a limit may saturate. Vendor formats may not use physical units."],
 Resolution:["Smallest reported increment in the sensor's measurement units where known.","Describes quantization of reported values.","A smaller increment gives finer nominal resolution, but does not guarantee accuracy."],
 "Nominal power":["Current consumption declared by Android's sensor metadata, in milliamperes.","Estimates sensor cost when active.","Lower is generally preferable for equivalent measurements. This is not measured total phone current; shared hardware and sampling rates affect actual consumption."],
 Samples:["Number of sensor callbacks received during this monitoring session.","Distinguishes real incoming measurements or events from repeated display updates.","Continuous sensors normally accumulate samples; event-driven or unchanged sensors may correctly remain at zero or a fixed count."],
 Magnitude:["Euclidean length of the first three vector components: √(X² + Y² + Z²).","Provides an orientation-independent size of the measured vector.","Interpret against the specific sensor: gravity is near 9.81 m/s² at rest, while angular velocity and linear acceleration are near zero."],
 "Azimuth / relative yaw":["Horizontal orientation angle derived from the Android rotation quaternion. The reference is magnetic north for magnetic rotation vectors and arbitrary for game rotation.","Summarizes rotation around the vertical reference axis.","Angles wrap at 360°. Game rotation can drift; magnetic references may be affected by nearby metal."],
 Pitch:["Tilt around the device's X axis in Android's orientation convention, derived from the rotation vector.","Describes forward/backward tilt.","No preferred value; Euler angles become ambiguous near extreme tilt."],
 Roll:["Tilt around the device's Y axis in Android's orientation convention, derived from the rotation vector.","Describes side-to-side tilt.","No preferred value; Euler angles become ambiguous near extreme tilt."]
};
const measurementHelpIT={
 "Sensor class":["Classifica il tipo di misura Android, non l’implementazione del chip.","Le misure fisiche possono includere calibrazione e filtri. I tipi derivati o fusi stimano una grandezza usando altri sensori.","I tipi specifici del produttore possono avere unità e componenti non documentati."],
 "Maximum nominal rate":["Frequenza nominale massima ricavata dall’intervallo minimo dichiarato dal driver.","Descrive la capacità indicata da Android, non la frequenza effettiva.","La frequenza richiesta e l’hardware possono limitare quella effettiva."],
 "Observed rate":["Frequenza degli eventi nativi ricavata dai timestamp recenti.","Il grafico mostra un’anteprima a frequenza inferiore; non è la frequenza di aggiornamento del grafico.","Nessuna stima per sensori a evento o quando le letture non sono disponibili."],
 Type:["Identificatore del tipo di sensore Android; definisce il formato della misura, non un chip specifico.","Distingue i tipi standard da quelli specifici del produttore.","Gli identificatori del produttore non hanno un'interpretazione numerica standard."],
 Mode:["Modalità di consegna delle misure: continua, su variazione, evento singolo o speciale.","Indica se la lettura si aggiorna continuamente o solo a seguito di cambiamenti.","Un intervallo lungo è normale per sensori su evento o invariati; può indicare dati obsoleti per quelli continui."],
 Accuracy:["Categoria di affidabilità o calibrazione indicata da Android.","Aiuta a interpretare l'affidabilità delle misure calibrate.","Un valore alto è generalmente preferibile. Una precisione inferiore può dipendere da calibrazione o interferenze; non è un limite numerico garantito."],
 Range:["Campo massimo dichiarato dal driver, nelle unità note del sensore.","Indica il limite documentato, non la lettura corrente.","Un campo più ampio non è necessariamente migliore; vicino al limite il segnale può saturare."],
 Resolution:["Minimo incremento dichiarato dal sensore nelle unità note.","Descrive la quantizzazione dei valori.","Un incremento minore dà risoluzione nominale più fine, ma non garantisce precisione."],
 "Nominal power":["Corrente nominale dichiarata dai metadati Android, in milliampere.","Stima il costo energetico del sensore attivo.","Un consumo minore è in genere preferibile a parità di misura. Non è la corrente totale misurata del telefono."],
 Samples:["Numero di eventi del sensore ricevuti durante il periodo di raccolta corrente.","Distingue misure ed eventi nuovi dagli aggiornamenti ripetuti.","I sensori continui accumulano normalmente campioni; quelli su evento o invariati possono restare a zero o a un conteggio fisso."],
 Magnitude:["Lunghezza euclidea delle prime tre componenti: √(X² + Y² + Z²).","Fornisce un modulo indipendente dall'orientamento.","Interpretare secondo il sensore: la gravità è circa 9,81 m/s² a riposo; velocità angolare e accelerazione lineare sono vicine a zero."],
 "Azimuth / relative yaw":["Angolo orizzontale ricavato dal quaternione Android; riferimento al nord magnetico oppure arbitrario per la rotazione relativa.","Riassume la rotazione attorno all'asse verticale di riferimento.","L'angolo si ripete ogni 360°. La rotazione relativa può derivare; metalli vicini possono alterare il riferimento magnetico."],
 Pitch:["Inclinazione attorno all'asse X secondo la convenzione Android.","Descrive l'inclinazione avanti e indietro.","Nessun valore preferibile; gli angoli di Eulero diventano ambigui vicino a inclinazioni estreme."],
 Roll:["Inclinazione attorno all'asse Y secondo la convenzione Android.","Descrive l'inclinazione laterale.","Nessun valore preferibile; gli angoli di Eulero diventano ambigui vicino a inclinazioni estreme."],
 "Magnetic heading":["Direzione del bordo superiore dello schermo rispetto al nord magnetico, compensata per l'inclinazione.","Usa i sensori Android di rotazione o gravità e campo magnetico.","0–360°. Calibrazione bassa, magneti o acciaio possono alterarla. Con il bordo superiore quasi verticale la direzione è indefinita."],
 "Field strength":["Modulo del vettore di campo magnetico calibrato in microtesla.","Rileva variazioni del campo magnetico vicino.","Il campo terrestre è spesso circa 25–65 µT. Variazioni ampie possono indicare magneti o materiali ferromagnetici, non un metallo specifico."],
 "Field change":["Modulo del campo attuale meno il modulo di riferimento.","Evidenzia variazioni da un riferimento locale.","Zero indica modulo invariato, non assenza di metallo. Differenze positive e negative sono significative."],
 Tilt:["Angolo tra la normale del telefono e la verticale, indipendentemente dalla faccia rivolta in alto.","Misura lo scostamento dal piano orizzontale.","0° è orizzontale; 90° è verticale. Allineamento del sensore e custodia limitano la precisione."],
 "Pressure altitude":["Quota stimata dalla pressione assumendo l'atmosfera standard al livello del mare.","Fornisce una quota barometrica approssimativa.","Non è una quota rilevata topograficamente; meteo e calibrazione possono spostarla di decine o centinaia di metri."],
 "Relative altitude":["Variazione di quota ricavata dalla pressione rispetto al riferimento selezionato.","Misura piccoli cambiamenti di quota senza GPS.","Positivo significa più in alto, negativo più in basso. Variazioni di pressione estranee alla quota introducono errori."],
 "Vertical speed":["Pendenza della quota barometrica nei quattro secondi recenti.","Stima salita o discesa.","Pressione, meteo, correnti d'aria e movimento la influenzano. Serve un numero sufficiente di campioni."],
 "G-force":["Modulo dell'accelerazione diviso per la gravità standard (9,80665 m/s²). Include la gravità.","Mostra la forza specifica misurata rispetto alla gravità standard.","Circa 1 g a riposo, vicino a 0 in caduta libera; valori maggiori durante il movimento. Non è uno strumento di sicurezza calibrato."],
 "Linear acceleration":["Modulo del vettore di accelerazione Android senza gravità.","Mostra l'accelerazione dovuta al movimento.","Vicino a zero a riposo. Non integrarlo per ricavare velocità o distanze precise."],
 "Rotation speed":["Modulo della velocità angolare del giroscopio convertito da rad/s in gradi/s.","Mostra la rapidità di rotazione del dispositivo.","Vicino a zero a riposo. Scostamenti e limiti dipendono dall'hardware."],
 "RMS level":["Ampiezza digitale efficace del microfono rispetto al fondo scala, in dBFS.","Indica l'intensità relativa del segnale in una breve finestra.","0 dBFS è il fondo scala. Valori inferiori indicano un segnale digitale più debole. Senza calibrazione non è pressione sonora."],
 "Peak level":["Ampiezza digitale assoluta massima nella finestra di campionamento, in dBFS.","Rileva picchi transitori e saturazione.","Vicino a 0 dBFS può indicare saturazione. Non è una misura di pressione sonora fisica."],
 "Estimated SPL":["Livello RMS digitale non ponderato più una correzione di riferimento fornita dall'utente.","Stima la pressione sonora in condizioni comparabili di microfono e guadagno.","Precisione non certificata; risposta in frequenza, guadagno e saturazione influiscono. Non usare per decisioni di sicurezza uditiva."],
 "Horizontal accuracy":["Raggio di incertezza della posizione orizzontale stimato da Android, in metri.","Fornisce contesto per la posizione GPS.","Un valore minore è generalmente preferibile. Non è un limite di errore garantito."],
 "Vertical accuracy":["Incertezza della quota verticale stimata da Android, in metri.","Fornisce contesto per la quota GNSS.","Un valore minore è generalmente preferibile; la precisione verticale è spesso inferiore a quella orizzontale."],
 "GPS altitude":["Altezza sopra l'ellissoide WGS84 fornita dal sistema satellitare.","Indica la posizione verticale.","Non necessariamente la quota sul livello del mare. Considerare l'incertezza verticale."],
 Speed:["Velocità GNSS rispetto al suolo, convertita in km/h.","Mostra la velocità senza integrare il rumore dell'accelerometro.","Nessun valore ideale; a riposo piccole velocità possono dipendere dal rumore di posizione."],
 Course:["Direzione di movimento GNSS rispetto al nord geografico.","Indica la direzione di spostamento, non quella del telefono.","Significativa durante il movimento; a riposo può essere assente o inaffidabile."],
 Latitude:["Latitudine angolare della posizione satellitare, in gradi decimali.","Identifica la posizione geografica nord/sud.","Da −90° a +90°; la precisione dipende dalla posizione acquisita."],
 Longitude:["Longitudine angolare della posizione satellitare, in gradi decimali.","Identifica la posizione geografica est/ovest.","Da −180° a +180°; la precisione dipende dalla posizione acquisita."],
 Satellites:["Numero di satelliti GNSS visibili ad Android e utilizzati nella soluzione corrente.","Aiuta a interpretare la ricezione satellitare.","Un numero maggiore può aiutare, ma contano anche geometria, qualità del segnale e ostacoli."],
 "Session steps":["Somma degli aumenti osservati del contapassi durante gli intervalli di misura attivi.","Conta i passi osservati dall'apertura o dall'azzeramento, escludendo le pause.","Non è un totale giornaliero; passi non osservati durante una pausa non vengono ricostruiti."],
 "Session peak":["Massimo modulo campionato nella sessione corrente.","Riassume il movimento registrato dall'apertura o dall'azzeramento.","Dipende dalla frequenza di campionamento e dal carico; picchi brevi possono sfuggire."],
 Cadence:["Variazione recente del conteggio dei passi al minuto, stimata su un massimo di dieci secondi.","Mostra il ritmo di camminata o corsa.","Dipende da attività e latenza del contapassi. Non è una valutazione continua dell'andatura."],
 "Vibration RMS":["Modulo efficace dell'accelerazione senza gravità nel secondo precedente.","Misura il livello complessivo della vibrazione osservata.","Confrontare stessa posizione e banda di frequenza. I sensori del telefono non sono strumenti industriali calibrati."],
 "Vibration peak":["Massimo modulo di accelerazione senza gravità ricevuto nel secondo precedente.","Mostra picchi transitori della vibrazione.","Eventi brevi tra campioni nativi possono sfuggire."],
 "Sample rate":["Frequenza effettiva stimata dei campioni nell'ultimo secondo.","Indica la risoluzione temporale della misura.","Frequenze più alte possono risolvere vibrazioni più rapide; filtri e limiti hardware restano rilevanti."],
 "Spectral peak":["Frequenza della componente più intensa in una breve FFT del microfono con finestra di Hann.","Esplora toni e contenuto in frequenza.","Non necessariamente la fondamentale. Segnale debole, saturazione e risposta del microfono influiscono."],
 "Peak amplitude":["Ampiezza digitale della componente FFT più intensa rispetto al fondo scala.","Indica l'intensità di una componente spettrale.","Non è pressione sonora; dipende da guadagno e finestratura."]
};
function inspectorRows(id,items,s){
 rows(id,items,(div,k,dd)=>{div.firstElementChild.textContent=mText(k);markHelp(div,"sensor",mText(k),()=>dd.textContent,()=>{
  const current=sensorRows.get(selectedSensor)?.s||s,details=sensorExplanation(current);
  if(sensorMetaHelp[k])return {body:italianMeasurement()?measurementHelpIT[k]||sensorMetaHelp[k]:sensorMetaHelp[k]};
  if(["X","Y","Z"].includes(k)&&vectors.has(sensorKey(current)))return {body:[italianMeasurement()?"Componente "+k+" lungo l’asse naturale del telefono.":"The "+k+" component along the phone's natural device coordinate axis.",details.body[1],details.body[2]]};
  if(k.startsWith("Bias-"))return {body:italianMeasurement()?["Scostamento di calibrazione stimato sull’asse "+k.slice(5)+".","Aiuta a confrontare misure corrette e non corrette.","Dipende da hardware e ambiente; nessun valore ideale universale per asse."]:["Estimated calibration bias on the "+k.slice(5)+" axis, reported alongside the uncalibrated measurement.","Helps compare corrected and uncorrected sensor measurements.","Bias depends on hardware and environment; no universal ideal per-axis value."]};
  return details;
 });});
}
const scalarScopeSensors=new Set(["light","pressure","temperature","relative_humidity","ambient_temperature","heart_rate","hinge_angle"]);
function graphComponents(s){
 if(!sensorType(s)||s.mode>1||["step_counter","device_orientation","proximity","low_latency_offbody_detect"].includes(sensorKey(s)))return [];
 if(rotations.has(sensorKey(s)))return [{label:"Tilt",value:rotationInclination(s)}];
 const n=vectors.has(sensorKey(s))?3:scalarScopeSensors.has(sensorKey(s))?1:0;
 const labels=sensorType(s)[2].split(" ");
 return Array.from({length:n},(_,i)=>({label:labels[i]||sensorName(s),value:s.values?.[i]}));
}
// A timestamp identifies an actual Android sensor callback. Sample counts
// are a compatibility fallback for older bridge fixtures, never publish time.
let sampleClockOffset=null;
function sampleStamp(s,now=performance.now()){
 if(!s||s.state&&s.state!=="Reading"&&s.state!=="Fix"||!finite(s.ageMs)||s.ageMs<0)return null;
 const native=finite(s.sampleMs)?s.sampleMs:null;
 if(native===null&&!finite(s.samples))return null;
 const estimated=now-s.ageMs;
 if(native!==null&&sampleClockOffset===null)sampleClockOffset=estimated-native;
 return {key:[s.type||"",s.id??"",native??("count:"+s.samples)].join(":"),t:native===null?estimated:Math.min(now,native+sampleClockOffset),age:s.ageMs};
}
function combinedStamp(sources,now){
 if(!sources?.length)return null;
 const stamps=sources.map(s=>sampleStamp(s,now));
 if(stamps.some(x=>!x))return null;
 return {key:stamps.map(x=>x.key).join("|"),t:Math.max(...stamps.map(x=>x.t)),age:Math.max(...stamps.map(x=>x.age))};
}
// Scale starts at a physically meaningful interval and expands only when
// necessary. Never zoom in on small fluctuations as old samples expire.
function stableBounds(previous,base,values){
 let [lo,hi]=previous||base;
 if(!finite(lo)||!finite(hi)||lo>=hi){lo=0;hi=1;}
 if(values.length){
  const min=Math.min(...values),max=Math.max(...values);
  if(min<lo||max>hi){
   const span=Math.max(hi-lo,max-min,Math.abs(min-lo),Math.abs(max-hi));
   const step=10**Math.floor(Math.log10(Math.max(span/4,1e-9)));
   lo=Math.min(lo,Math.floor(min/step)*step);hi=Math.max(hi,Math.ceil(max/step)*step);
  }
 }
 return [lo,hi];
}
function rawBounds(s){
 const key=sensorKey(s);
 if(rotations.has(key))return [0,90];
 if(["accelerometer","gravity","linear_acceleration","accelerometer_uncalibrated"].includes(key))return [-20,20];
 if(key.startsWith("magnetic_field"))return [-100,100];
 if(key.startsWith("gyroscope"))return [-10,10];
 if(key==="pressure")return [-.5,.5];
 if(key==="ambient_temperature")return [-20,60];
 if(key==="relative_humidity")return [0,100];
 if(key==="heading"||key==="orientation")return [-180,360];
 if(finite(s.range)&&s.range>0)return vectors.has(key)?[-s.range,s.range]:[0,s.range];
 return vectors.has(key)?[-10,10]:[0,10];
}
function updateScope(s,record){
 const now=scopeFrozenAt??performance.now(),stamp=record?sampleStamp(s,now):null;
 const pressure=sensorKey(s)==="pressure",series=graphComponents(s);
 if(pressure&&series.length){
  if(record&&stamp&&stamp.age<5000&&finite(series[0].value)&&scopeReference===null)scopeReference=series[0].value;
  series[0]={label:"Pressure change",value:finite(scopeReference)&&finite(series[0].value)?series[0].value-scopeReference:null};
 }
 $("sensor-scope").hidden=!series.length;
 if(!series.length){if(record)scopeGap=true;return;}
 if(record&&stamp&&stamp.age<5000&&series.some(x=>finite(x.value))&&scopeLast!==stamp.key&&(!scopeSamples.length||stamp.t>=scopeSamples.at(-1).t)){
  scopeLast=stamp.key;scopeSamples.push({t:stamp.t,v:series.map(x=>x.value),breakBefore:scopeGap});scopeGap=false;
 }
 if(record&&(!stamp||stamp.age>=5000&&s.mode===0))scopeGap=true;
 scopeSamples=scopeSamples.filter(p=>p.t>=now-20000).slice(-80);
 const points=scopeSamples,values=points.flatMap(p=>p.v.filter(finite));
 const [low,high]=scopeBounds=stableBounds(scopeBounds,rawBounds(s),values);
 const chart=$("sensor-chart"),rect=chart.getBoundingClientRect?.(),width=Math.max(240,Math.round(rect?.width||320)),height=Math.max(80,Math.round(rect?.height||144));
 const left=56,right=width-5,top=12,bottom=height-28;
 chart.setAttribute("viewBox","0 0 "+width+" "+height);
 const X=t=>left+(t-(now-20000))/20000*(right-left),Y=v=>bottom-(v-low)/(high-low)*(bottom-top);
 const nodes=[];
 for(const v of [high,(low+high)/2,low]){const y=Y(v);nodes.push(svgNode("line",{x1:left,y1:y,x2:right,y2:y,class:"ping-grid"}),textNode(0,y+3,mNumber(Number(v.toPrecision(3)))));}
 if(pressure&&low<0&&high>0)nodes.push(svgNode("line",{x1:left,y1:Y(0),x2:right,y2:Y(0),class:"measurement-zero","aria-label":mText("Reference")+": 0"}));
 for(const [x,label,anchor] of [[left,"-20s","start"],[(left+right)/2,"-10s","middle"],[right,"now","end"]])nodes.push(textNode(x,height-7,mText(label),anchor));
 series.forEach((c,i)=>{
  let prev=null;for(const p of points){if(!finite(p.v[i])){prev=null;continue;}const x=X(p.t),y=Y(p.v[i]);if(prev&&!p.breakBefore&&p.t-prev.t<1500)nodes.push(svgNode("line",{x1:X(prev.t),y1:Y(prev.v[i]),x2:x,y2:y,class:"history-line series-"+i}));nodes.push(svgNode("circle",{cx:x,cy:y,r:1.6,class:"history-dot series-"+i}));prev=p;}
 });
 $("sensor-chart").replaceChildren(...nodes);
 $("sensor-scale").textContent=pressure?"Δ hPa":rotations.has(sensorKey(s))?"°":sensorType(s)?.[1]||"";
 $("sensor-chart").setAttribute("aria-label",mText(pressure?"Pressure change since opening":"Recent sensor samples"));
 $("sensor-baseline").textContent=pressure?mText("Reference")+": "+(finite(scopeReference)?mNumber(rounded(scopeReference,2))+" hPa":"—"):"";
 $("sensor-zero").hidden=!pressure||!sensorEnabled||!finite(scopeReference);
 const legend=$("sensor-legend"),sig=series.map(x=>x.label).join("|");
 if(legend.dataset.sig!==sig){legend.dataset.sig=sig;legend.replaceChildren(...series.map((c,i)=>{const span=document.createElement("span");span.className="legend series-"+i;span.textContent=mText(c.label);return span;}));}
}
function updateInspector(s,record=true){
 $("sensor-title").textContent=sensorName(s);$("sensor-headline").textContent=mNumber(sensorSummary(s));
 if(record&&Array.isArray(s.values)&&s.state==="Reading"&&(s.mode!==0||s.ageMs<5000))scopeLastReading=s;
 $("sensor-device").textContent=!sensorEnabled?mText("Stopped · resume to measure"):sensorAge(s)||mText(s.state||"Waiting");
 const hz=sensorEnabled?observedSensorRate(s):null;
 $("sensor-rate").hidden=s.mode!==0;
 $("sensor-rate").textContent=mText("Observed rate")+": "+(finite(hz)?mNumber(rounded(hz,1))+" Hz":"—");
 inspectorRows("sensor-components",sensorComponents(s).map(([k,v])=>[k,mNumber(v)]),s);
 inspectorRows("sensor-specs",[["Sensor",s.name],["Manufacturer",s.vendor],["Type",s.type],["Sensor class",mText(sensorClass(s))],["Mode",mText(["Continuous","On change","One-shot","Event-driven"][s.mode])],["Accuracy",mText(accuracyNames[s.accuracy])],["Range",finite(s.range)?mNumber(sensorNumber(s.range))+(sensorType(s)?.[1]?" "+sensorType(s)[1]:""):null],["Resolution",finite(s.resolution)?mNumber(sensorNumber(s.resolution)):null],["Nominal power",finite(s.power)?mNumber(rounded(s.power,3))+" mA":null],["Maximum nominal rate",s.mode===0&&finite(s.minDelayUs)&&s.minDelayUs>0?mNumber(rounded(1e6/s.minDelayUs,1))+" Hz":null],["Observed rate",s.mode===0?(finite(hz)?mNumber(rounded(hz,1))+" Hz":"—"):null],["Samples",s.samples]],s);
 updateScope(s,record&&sensorActive);
}
function openSensor(row,request=true,enabled=true,saved=null){
 selectedSensor=row.s.id;scopeSamples=saved?.points||[];scopeLast=null;scopeBounds=saved?.bounds||null;scopeGap=!!saved;sampleClockOffset=null;
 scopeReference=saved?.reference??null;scopeLastReading=saved?.reading||null;scopeFrozenAt=saved?.frozenAt??null;
 const p=$("sensor-description");p.textContent=sensorExplanation(row.s).body.map(mText).join(" ");
 const dialog=$("sensor-inspector");document.body.append(dialog);sensorEnabled=enabled;$("sensor-diagnostics").open=false;
 AppIcons.set($("sensor-freeze"),enabled?"pause":"play",enabled?"Pause sensor":"Resume sensor");updateInspector(scopeLastReading||row.s,false);dialog.showModal();
 const needsSteps=["step_counter","step_detector"].includes(sensorKey(row.s))&&!window.PeaNative?.monitorActivityAllowed?.();
 $("sensor-inspector-permission").hidden=!needsSteps;
 if(enabled)window.PeaNative?.selectMonitorSensor?.(selectedSensor,true);
 if(needsSteps&&request&&enabled)window.PeaNative?.requestMonitorActivity?.();
}
function renderSensors(list){
 const seen=new Set(),counts=new Map();let received=0;
 for(const group of sensorGroups)groupNode(group);
 for(let s of list){
  if(!s||!Number.isInteger(s.id)||typeof s.name!=="string"||seen.has(s.id))continue;
  seen.add(s.id);const group=sensorGroup(s);counts.set(group,(counts.get(group)||0)+1);
  let row=sensorRows.get(s.id);
  if(!row){
   const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd"),value=document.createElement("span"),age=document.createElement("small"),kind=document.createElement("small");
   kind.className="sensor-kind";dd.append(value,kind,age);div.append(dt,dd);row={div,dt,value,age,kind,s};sensorRows.set(s.id,row);
   markHelp(div,"sensor",sensorName(s),()=>selectedSensor===row.s.id&&$("sensor-inspector").open?mNumber(sensorValue(row.s)):"",()=>sensorExplanation(row.s));
   div.monitorInspect=()=>openSensor(row);groupNode(group).list.append(div);
   div.addEventListener("click",()=>{if(!div.monitorHeld&&!$("monitor-help").open&&!$("sensor-inspector").open)openSensor(row);});
  }
  if(selectedSensor!==s.id||!$("sensor-inspector").open||!sensorEnabled)s={...s,values:null,ageMs:null,observedHz:null,samples:0,state:"Open to measure"};
  row.s=s;row.kind.textContent=mText(sensorClass(s));row.dt.textContent=s.primary===false||group==="Advanced"?s.name:sensorName(s);row.value.textContent=selectedSensor===s.id&&$("sensor-inspector").open&&sensorEnabled?mNumber(sensorSummary(s)):sensorType(s)?.[1]||mText(["Continuous","On change","One-shot","Event"][s.mode]||"Open");const xyz=vectors.has(sensorKey(s))&&s.values?.length>=3?mNumber("X "+rounded(s.values[0])+" · Y "+rounded(s.values[1])+" · Z "+rounded(s.values[2])):"";
  row.age.textContent=selectedSensor===s.id&&$("sensor-inspector").open&&sensorEnabled?[xyz,sensorAge(s)].filter(Boolean).join(" · "):"";row.age.hidden=!row.age.textContent;
  if(Array.isArray(s.values))received++;
  if(selectedSensor===s.id&&$("sensor-inspector").open&&sensorEnabled)updateInspector(s);
 }
 for(const [id,row] of sensorRows)if(!seen.has(id)){row.div.remove();sensorRows.delete(id);if(selectedSensor===id&&$("sensor-inspector").open)$("sensor-inspector").close();}
 for(const group of sensorGroups){const g=groupNodes.get(group);if(g){g.details.hidden=!counts.has(group);g.count.textContent=String(counts.get(group)||0);}}
  $("sensor-status").textContent=seen.size?seen.size+" "+readingText("available · tap to measure"):readingText("No sensors exposed");
 if(resumeSensor){const matches=[...sensorRows.values()].filter(r=>sensorIdentity(r.s)===resumeSensor);resumeSensor=null;const saved=resumeScope;resumeScope=null;if(matches.length===1)openSensor(matches[0],false,false,saved);}
 const steps=list.some(s=>["step_detector","step_counter"].includes(sensorKey(s)));
 $("sensor-permission").hidden=!(steps&&window.PeaNative?.requestMonitorActivity&&!window.PeaNative?.monitorActivityAllowed?.());
}
function resetSensors(message){
 if($("monitor-help").open&&(!sensorForeground||document.hidden))$("monitor-help").close();
 sensorRows.clear();groupNodes.clear();scopeSamples=[];scopeLast=null;scopeBounds=null;scopeReference=null;scopeLastReading=null;scopeFrozenAt=null;scopeGap=false;sampleClockOffset=null;selectedSensor=null;
 $("sensor-chart").replaceChildren();$("sensor-components").replaceChildren();$("sensor-specs").replaceChildren();$("sensor-headline").textContent="";$("sensor-device").textContent="";$("sensor-rate").textContent="";$("sensor-rate").hidden=true;
 if($("sensor-inspector").open)$("sensor-inspector").close();
 $("sensor-details").replaceChildren();$("sensor-status").textContent=readingText(message);
}
function syncSensors(force=false){
 const native=window.PeaNative?.setMonitorSensors;
 if(!native){resetSensors("Android sensor access unavailable");return;}
 const active=sensorForeground&&!document.hidden&&panel==="sensors-section";
 if(active===sensorActive&&(!force||!active))return;
 sensorActive=active;sensorToken++;
 if(panel==="sensors-section"&&$("sensor-inspector").open&&selectedSensor!==null&&sensorRows.has(selectedSensor)){
  resumeSensor=sensorIdentity(sensorRows.get(selectedSensor).s);
  resumeScope={points:scopeSamples,bounds:scopeBounds,reference:scopeReference,reading:scopeLastReading,frozenAt:scopeFrozenAt??performance.now()};
 }else if(panel!=="sensors-section"){resumeSensor=null;resumeScope=null;}
 resetSensors(active?"Connecting…":"Stopped");
 window.PeaNative.setMonitorSensors(active,sensorToken);
}
window.peaMonitorSensors=(token,list)=>{
 if(!sensorActive||token!==sensorToken||document.hidden||!sensorForeground||!Array.isArray(list))return;
 renderSensors(list);
};
window.peaMonitorForeground=()=>{sensorForeground=true;syncSensors();};
window.peaMonitorBackground=()=>{sensorForeground=false;if($("monitor-help").open)$("monitor-help").close();suspendTool();syncSensors(true);};
const instruments={
 compass:{title:"Compass",icon:"compass",hint:"Magnetic north",note:"Tilt-compensated magnetic heading. Hold the phone away from magnets and steel; rotate it in a figure-eight if accuracy is low. Not a true-north navigation instrument."},
 magnetic:{title:"Magnetics",icon:"magnet",hint:"Field · Finder · AC · Locate",note:"Detects changes in the local magnetic field, including nearby ferromagnetic objects and magnets. Zero away from the object, then approach it. Cannot identify metals, detect all metals or estimate depth."},
 level:{title:"Level",icon:"level",hint:"Surface tilt",note:"Place the phone flat against the surface. Gravity determines tilt; movement and acceleration can disturb the reading. The phone case and sensor alignment limit precision."},
 orientation:{title:"3D orientation",icon:"cube",hint:"Attitude · rotation",note:"Wireframe follows the Android orientation quaternion. Magnetic orientation is north-referenced; game rotation has an arbitrary heading that can drift."},
 altitude:{title:"Altimeter",icon:"altitude",hint:"Pressure · elevation change",note:"Pressure altitude assumes standard atmosphere (1013.25 hPa), not local sea-level pressure. Zero at a known point for relative change; weather and indoor pressure affect accuracy."},
 motion:{title:"Motion",icon:"motion",hint:"G-force · acceleration · rotation",note:"Includes gravity in G-force; linear acceleration excludes gravity. Peaks are maxima of displayed samples, not guaranteed maximum instantaneous forces. No drift-prone displacement integration."},
 vibration:{title:"Vibration",icon:"vibration",hint:"RMS · peak · sample rate",note:"Measures gravity-removed acceleration over the last second using native sensor callbacks. Useful for comparing vibration on surfaces or machines; not a calibrated seismometer. Do not place the phone on hazardous moving machinery."},
 spectrum:{title:"Spectrum",icon:"spectrum",hint:"Frequency · spectral peak",note:"Live windowed FFT of microphone samples (31 Hz–8 kHz, nominal 7.8 Hz bin spacing). Strongest spectral component, not necessarily fundamental pitch. Values are digital dBFS, not acoustic SPL. Audio is never recorded."},
 environment:{title:"Environment",icon:"sun",hint:"Light · proximity · climate",note:"Only real Android-exposed environment sensors are shown. Battery temperature is not ambient temperature; most phones lack a dedicated air thermometer or humidity sensor."},
 activity:{title:"Activity",icon:"steps",hint:"Steps · significant motion",note:"Session steps count observed increases while measuring. Paused intervals are excluded. Android reports a cumulative counter, not a daily total."},
 gps:{title:"GPS",icon:"gps",hint:"Position · speed · altitude",note:"Uses the Android satellite location provider. Requires precise location permission and an outdoor sky view. Altitude is above the WGS84 ellipsoid, not necessarily mean sea level. No position history or network upload."},
 sound:{title:"Sound level",icon:"microphone",hint:"RMS · peak · decibels",note:"Unweighted digital amplitude in dBFS (0 dBFS is full scale). Not calibrated dB SPL or dBA. Optional reference calibration gives an approximate SPL estimate for the same microphone/gain conditions; not suitable for safety or occupational noise assessments."}
};
// One catalog entry per purpose. Internal tool IDs still select the native
// sensor/session implementation, not separate catalog entries.
const instrumentGroups={
 heart:{title:"Heart",modes:[["mechanical","Mechanical"],["pulse","Optical"],["pcg","Acoustic"]]},
 navigation:{title:"Navigation",modes:[["compass","Compass"],["gps","GPS"],["points","Points"]]},
 level:{title:"Level",modes:[["absolute","Absolute"],["compare","Compare"],["orientation","3D orientation"]]},
 motion:{title:"Motion",modes:[["acceleration","Acceleration"],["rotation","Rotation"],["vibration","Vibration"]]},
 acoustics:{title:"Acoustics",modes:[["sound","Level"],["spectrum","Spectrum"],["room","Room Decay"]]},
 voice:{title:"Voice",modes:[["voice","Hold"],["pitch","Pitch"]]},
 environment:{title:"Environment",modes:[["light","Light"],["proximity","Proximity"],["temperature","Temperature"],["humidity","Humidity"]]}
};
const catalog=[
 ["compass","navigation","compass","Compass · GPS · Points"],["magnetic",null,"magnet","Field · Finder · AC · Locate"],
 ["level","level","level","Absolute · Compare · 3D"],["altitude",null,"altitude","Pressure · elevation change"],
 ["motion","motion","motion","Acceleration · Rotation · Vibration"],["sound","acoustics","microphone","Level · Spectrum · Room Decay"],
 ["environment","environment","sun","Light · proximity · climate"],["activity",null,"steps","Steps · significant motion"]
];
let motionMode="acceleration",environmentMode="light";
const environmentKeys={light:"light",proximity:"proximity",temperature:"ambient_temperature",humidity:"relative_humidity"};
function groupFor(id){
 return ["compass","gps","points"].includes(id)?"navigation":["level","orientation"].includes(id)?"level":["motion","vibration"].includes(id)?"motion":["sound","spectrum","room"].includes(id)?"acoustics":["voice","pitch"].includes(id)?"voice":id==="environment"?"environment":null;
}
function toolkitTitle(group){return group==="level"&&italianMeasurement()?"Livella":tr(instrumentGroups[group].title);}
// A named mode chooser: these are different measurement tasks, not
// decorative shapes. Keep the actual mode buttons as direct choices.
let toolModeSuppressUntil=0;
function toolCarousel(nav,buttons,selected){
 const make=(icon,label)=>{const b=document.createElement("button");b.type="button";AppIcons.set(b,icon,label);return b;};
 const prev=make("chevron-left","Previous mode"),next=make("chevron-right","Next mode"),center=document.createElement("button"),name=document.createElement("span"),count=document.createElement("small");
 center.type="button";center.className="tool-mode-open";center.setAttribute("aria-haspopup","dialog");center.append(name,count);
 const d=document.createElement("dialog"),head=document.createElement("div"),title=document.createElement("h2"),close=make("xmark","Close"),grid=document.createElement("div");
 d.className="tool-mode-dialog";d.setAttribute("aria-label",nav.getAttribute("aria-label")||tr("Mode"));head.className="app-dialog-head";title.textContent=nav.getAttribute("aria-label")||tr("Mode");head.append(title,close);grid.className="tool-mode-choices";d.append(head,grid);
 const key=b=>b.dataset.toolkitMode||b.dataset.magneticMode;
 let index=buttons.findIndex(b=>key(b)===selected),swipe=null;
 if(index<0)index=0;
 function sync(value){index=Math.max(0,buttons.findIndex(b=>key(b)===value));name.textContent=buttons[index].textContent;count.textContent=(index+1)+" / "+buttons.length;for(const b of buttons)b.setAttribute("aria-pressed",String(key(b)===value));}
 function step(delta){const b=buttons[(index+delta+buttons.length)%buttons.length];b.click();}
 for(const b of buttons){grid.append(b);b.addEventListener("click",()=>{if(d.open)d.close();},true);}
 nav.replaceChildren(prev,center,next,d);nav.classList.add("tool-carousel");nav.style.removeProperty("grid-template-columns");
 prev.onclick=()=>step(-1);next.onclick=()=>step(1);center.onclick=()=>{d.showModal();buttons[index]?.focus();};close.onclick=()=>d.close();
 center.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();step(e.key==="ArrowLeft"?-1:1);}});
 nav.addEventListener("pointerdown",e=>{if(e.target.closest("dialog"))return;if(e.isPrimary&&e.button===0)swipe={x:e.clientX,y:e.clientY};});
 nav.addEventListener("pointercancel",()=>{swipe=null;});nav.addEventListener("pointerup",e=>{if(swipe&&Math.abs(e.clientX-swipe.x)>40&&Math.abs(e.clientY-swipe.y)<30){toolModeSuppressUntil=performance.now()+350;step(e.clientX>swipe.x?-1:1);}swipe=null;});
 nav.addEventListener("click",e=>{if(e.detail&&performance.now()<toolModeSuppressUntil){e.preventDefault();e.stopPropagation();}},{capture:true});
 AppUI.lightDismiss(d);AppUI.explain(prev,"Previous mode","Select the previous measurement mode.");AppUI.explain(next,"Next mode","Select the next measurement mode.");AppUI.explain(center,()=>name.textContent,"Choose a measurement mode directly.");
 sync(selected);return sync;
}
function makeToolkitTabs(group,selected,change){
 const nav=document.createElement("nav");nav.className="magnetic-modes toolkit-modes";nav.setAttribute("aria-label",toolkitTitle(group));
 const buttons=[];
 for(const [id,label] of instrumentGroups[group].modes){
  const b=document.createElement("button");b.type="button";b.dataset.toolkitMode=id;b.textContent=group==="voice"&&id==="voice"&&italianMeasurement()?"Tenuta":tr(label);b.onclick=()=>{if(id!==selected)change(id);};buttons.push(b);
 }
 toolCarousel(nav,buttons,selected);return nav;
}
function selectToolkitMode(group,mode){
 if(group==="heart"){if(mode==="mechanical")window.openMechanicalHeart?.();else window.openMeasurement?.(mode);return;}
 if(group==="navigation"&&mode==="points"){closeTool();location.replace("/points/");return;}
 if(group==="acoustics"&&mode==="room"){closeTool();window.openMeasurement?.("room");return;}
 if(group==="voice"){window.openMeasurement?.(mode);return;}
 if(group==="level"&&mode!=="orientation"){chooseTool("level",mode);return;}
 if(group==="motion"&&mode!=="vibration"){chooseTool("motion",mode);return;}
 if(group==="environment"){chooseTool("environment",mode);return;}
 chooseTool(mode);
}
function syncToolkitTabs(){
 const holder=$("toolkit-modes");holder.replaceChildren();const group=groupFor(tool);
 if(!group){holder.hidden=true;return;}
 const selected=tool==="level"?(compareMode?"compare":"absolute"):tool==="motion"?motionMode:tool==="environment"?environmentMode:tool;
 holder.hidden=false;holder.append(makeToolkitTabs(group,selected,mode=>selectToolkitMode(group,mode)));
}
function nativeTool(){
 if(tool==="magnetic"&&magneticMode==="ac")return "magnetic_ac";
 if(tool==="magnetic"&&magneticMode==="finder")return "magnetic_finder";
 if(tool==="motion")return "motion_"+motionMode;
 if(tool==="environment")return "environment_"+environmentMode;
 if(tool==="level")return compareMode?"level":"level_absolute";
 return tool;
}
let magneticMode="field",magneticAnchor=null;
let sessionSteps=0,lastStepCounter=null,lastStepStamp=null;
let traceTimer=0,tracePausedAt=null,tool=null,toolActive=false,toolToken=0,toolSnapshot=null,toolReference=null,toolPeaks={},toolCalibration=null,toolCalibrationSource=null,toolSoundSource=null,toolSoundSamples=[],toolRotation=0,toolWanted=false,toolPermissionPending=false;
const privateTool=t=>t==="gps"||t==="sound"||t==="spectrum";
const hasToolPermission=t=>privateTool(t)?!!window.PeaNative?.monitorToolAllowed?.(t):t==="activity"?!!window.PeaNative?.monitorActivityAllowed?.():true;
const instrumentIconPaths={

 magnet:"M65 45 V176 A95 95 0 0 0 255 176 V45 H192 V176 A32 32 0 0 1 128 176 V45 Z M65 94 H128 M192 94 H255",
 level:"M25 92 H295 V228 H25 Z M160 115 A45 45 0 1 1 159.9 115 M100 92 V228 M220 92 V228",
 cube:"M160 22 L286 90 V230 L160 298 L34 230 V90 Z M34 90 L160 158 L286 90 M160 158 V298 M160 22 V158",
 altitude:"M25 260 L124 108 L170 172 L215 75 L295 260 Z M160 25 V100 M135 50 L160 25 L185 50",
 motion:"M160 160 L160 20 M125 55 L160 20 L195 55 M160 160 L296 215 M250 230 L296 215 L279 170 M160 160 L24 215 M40 170 L24 215 L70 230 M160 160 A25 25 0 1 0 160.1 160",
 vibration:"M12 160 H42 L62 75 L87 245 L112 75 L137 245 L162 75 L187 245 L212 75 L237 245 L262 160 H308",
 spectrum:"M18 275 H302 M40 275 V213 M80 275 V135 M120 275 V60 M160 275 V104 M200 275 V168 M240 275 V198 M280 275 V236",
 steps:"M85 35 A32 55 -20 1 1 84.9 35 M220 128 A32 55 20 1 1 219.9 128 M70 158 L105 148 M207 250 L242 260",
 gps:"M160 16 A144 144 0 1 1 159.9 16 M160 68 A92 92 0 1 1 159.9 68 M160 5 V95 M160 225 V315 M5 160 H95 M225 160 H315"
};
function instrumentIcon(name){
 if(!instrumentIconPaths[name])return AppIcons.svg(name);
 const svg=svgNode("svg",{viewBox:"0 0 320 320",class:"instrument-icon","data-icon":name,"aria-hidden":"true"});
 svg.append(svgNode("path",{d:instrumentIconPaths[name],fill:"none",stroke:"currentColor","stroke-width":14,"stroke-linejoin":"round","stroke-linecap":"round"}));return svg;
}
function toolSensor(list,key){
 const s=list.find(x=>sensorKey(x)===key&&x.primary!==false)||list.find(x=>sensorKey(x)===key);
 return s&&s.state==="Reading"&&Array.isArray(s.values)&&finite(s.ageMs)&&(s.mode!==0||s.ageMs<5000)?s:null;
}
function vector(s){return s?.values?.length>=3&&s.values.slice(0,3).every(finite)?s.values.slice(0,3):null;}
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function unitVector(v){if(!v)return null;const n=Math.hypot(...v);return n>1e-8?v.map(x=>x/n):null;}
function quaternion(s){
 const v=vector(s);if(!v)return null;
 let w=s.values[3];if(s.values.length>=4&&!finite(w))return null;if(!finite(w))w=Math.sqrt(Math.max(0,1-dot(v,v)));
 return unitVector([...v,w]);
}
function rotateVector(q,v){const u=q.slice(0,3),t=cross(u,v).map(x=>2*x),d=cross(u,t);return v.map((x,i)=>x+q[3]*t[i]+d[i]);}
function screenTop(rotation){return [[0,1,0],[-1,0,0],[0,-1,0],[1,0,0]][rotation]||[0,1,0];}
function compassMeasurement(list,rotation=0){
 const top=screenTop(rotation);
 for(const key of ["rotation_vector","geomagnetic_rotation_vector"]){
  const s=toolSensor(list,key),q=quaternion(s);
  if(q){const v=rotateVector(q,top);if(Math.hypot(v[0],v[1])<.15)return null;
   return {heading:(Math.atan2(v[0],v[1])*180/Math.PI+360)%360,source:sensorName(s),accuracy:s.accuracy,error:finite(s.values[4])&&s.values[4]>=0?s.values[4]*180/Math.PI:null};}
 }
 const grav=toolSensor(list,"gravity")||toolSensor(list,"accelerometer"),mag=toolSensor(list,"magnetic_field"),g=unitVector(vector(grav)),m=vector(mag);
 if(!g||!m)return null;
 const east=unitVector(cross(m,g));if(!east||Math.hypot(...cross(m,g))<1)return null;
 const north=cross(g,east),e=dot(east,top),n=dot(north,top);
 if(Math.hypot(e,n)<.15)return null;
 return {heading:(Math.atan2(e,n)*180/Math.PI+360)%360,source:"Gravity + magnetometer",accuracy:mag.accuracy,error:null};
}
function levelAngleText(value,signed=false){
 if(!finite(value))return "";
 const n=Math.round(Math.abs(value)*10)/10;
 return (n===0?"":value<0?"−":signed?"+":"")+n.toFixed(1)+"°";
}
function levelMeasurement(v,rotation=0){
 const g=unitVector(v);if(!g)return null;
 const top=screenTop(rotation),right=[top[1],-top[0],0],x=dot(g,right),y=dot(g,top);
 return {x,y,tilt:Math.acos(Math.min(1,Math.abs(g[2])))*180/Math.PI,face:g[2]>=0?"Face up":"Face down",side:Math.atan2(x,Math.abs(g[2]))*180/Math.PI,forward:Math.atan2(y,Math.abs(g[2]))*180/Math.PI};
}
// Compare along the physical edge selected at reference capture, not the
// current screen rotation. All reference values remain volatile.
let compareMode=false,compareReference=null,compareAxis=null,comparePending=false,compareCaptureAxis=null,compareWindow=[],compareLast=null;
const signedSlope=(g,axis)=>{const u=unitVector(g);return u?Math.asin(Math.max(-1,Math.min(1,dot(u,axis))))*180/Math.PI:null;};
function stableSlope(samples,axis){
 if(samples.length<5||samples.at(-1).t-samples[0].t<600)return null;
 const first=samples[0].g;
 if(samples.some(p=>dot(p.g,first)<Math.cos(.35*Math.PI/180)))return null;
 const slopes=samples.map(p=>signedSlope(p.g,axis));
 if(slopes.some(v=>!finite(v))||Math.max(...slopes)-Math.min(...slopes)>.35)return null;
 return slopes.reduce((sum,v)=>sum+v,0)/slopes.length;
}
function resetCompareWindow(){compareWindow=[];compareLast=null;comparePending=false;compareCaptureAxis=null;}
function compareSample(list,rotation){
 const sensor=toolSensor(list,"gravity")||toolSensor(list,"accelerometer"),raw=vector(sensor),g=unitVector(raw),gyro=toolSensor(list,"gyroscope"),speed=magnitude(gyro||{}),stamp=sampleStamp(sensor);
 if(!g||!stamp||stamp.age>500||Math.abs(Math.hypot(...raw)-9.80665)>.45||finite(speed)&&speed>.12){compareWindow=[];return;}
 if(stamp.key!==compareLast){compareLast=stamp.key;compareWindow.push({t:stamp.t,g});compareWindow=compareWindow.filter(p=>p.t>=stamp.t-1100).slice(-20);}
 if(comparePending){
  const axis=compareCaptureAxis||screenTop(rotation),value=stableSlope(compareWindow,axis);
  if(finite(value)){compareAxis=axis;compareReference=value;comparePending=false;}
 }
}
// A closed liquid vial with rounded ends and a single air bubble.
// Both the chamber and the bubble are unfilled outlines; the fixed witness
// lines bracket the centered bubble. Vial angles are local to the phone.
function levelVial(x,y,angle,length,slope,range=10){
 const G=InstrumentGeometry,h=24,bw=23,travel=length/2-bw/2-3;
 const v=svgNode("g",{class:"level-vial",transform:"translate("+x+" "+y+") rotate("+(-angle*180/Math.PI)+")","data-vial-angle":Math.round(angle*180/Math.PI),"data-slope":finite(slope)?slope:""});
 v.append(svgNode("rect",{x:-length/2,y:-h/2,width:length,height:h,rx:h/2,class:"level-glass"}),
  svgNode("rect",{x:-length/2+3,y:-h/2+3,width:length-6,height:h-6,rx:(h-6)/2,class:"level-glass-inner"}),
  ...[-bw/2-2,bw/2+2].map(a=>G.line([a,-h/2-3],[a,h/2+3],"level-witness")));
 if(finite(slope)){
  const offset=G.vialOffset(slope,travel,range);
  v.append(svgNode("rect",{x:offset-bw/2,y:-7,width:bw,height:14,rx:7,class:"level-bubble","data-offset":offset}));
 }
 return v;
}
// Fixed 2D differential gauge: the baseline is the captured edge, not
// a projected phone pose. Scale is symmetric and expands beyond ±5°.
function compareGraphic(delta){
 const G=InstrumentGeometry,limit=finite(delta)?G.compareRange(delta):5,travel=120,center=160,tolerance=travel*.2/limit;
 const nodes=[svgNode("rect",{x:20,y:39,width:280,height:54,rx:27,class:"compare-track"}),
  svgNode("rect",{x:center-tolerance,y:39,width:2*tolerance,height:54,rx:Math.min(tolerance,8),class:"compare-target"})];
 for(let i=-5;i<=5;i++){
  const x=center+travel*i/5;
  nodes.push(svgNode("line",{x1:x,y1:30,x2:x,y2:i%5===0?38:35,class:i===0?"compare-zero":"compare-tick"}));
 }
 nodes.push(svgNode("line",{x1:center,y1:32,x2:center,y2:101,class:"compare-zero"}),
  gText(40,117,"−"+limit+"°"),gText(center,117,"0°"),gText(280,117,"+"+limit+"°"));
 if(finite(delta)){
  const x=center+G.vialOffset(delta,travel,limit);
  nodes.push(svgNode("line",{x1:center,y1:66,x2:x,y2:66,class:"compare-displacement"}),
   svgNode("circle",{cx:x,cy:66,r:15,class:"compare-bubble","data-offset":x-center,"data-aligned":Math.abs(delta)<=.2}));
 }
 graphic(nodes,mText("Relative level bubble"));
 const svg=$("instrument-graphic");svg.setAttribute("viewBox","0 0 320 137");
 svg.dataset.levelGraphic="compare";svg.dataset.compareRange=limit;
}
function syncCompare(){
 const active=tool==="level"&&compareMode,reference=$("level-reference"),clear=$("level-clear");
 $("level-compare-actions").hidden=!active;
 reference.hidden=!active;clear.hidden=!active;
 reference.disabled=!toolActive||comparePending;
 reference.setAttribute("aria-pressed",String(comparePending));
 clear.disabled=!comparePending&&!finite(compareReference);
 $("level-placement").hidden=!active;
 $("instrument-view").dataset.levelMode=tool==="level"?(compareMode?"compare":"absolute"):"";
}
function pressureAltitude(p,reference=1013.25){return finite(p)&&p>0&&finite(reference)&&reference>0?44330*(1-Math.pow(p/reference,.190294957)):null;}
function magneticDifference(v,ref){return v&&finite(ref)?Math.hypot(...v)-ref:null;}
function direction(angle){return ["N","NE","E","SE","S","SW","W","NW"][Math.round(angle/45)%8];}
function graphic(nodes,label){
 cancelCompass();const svg=$("instrument-graphic");delete svg.dataset.placement;delete svg.dataset.motionGeometry;delete svg.dataset.fieldScale;delete svg.dataset.fieldFrame;delete svg.dataset.fieldView;delete svg.dataset.fieldPose;delete svg.dataset.levelGraphic;delete svg.dataset.compareRange;svg.setAttribute("viewBox","0 0 320 210");svg.toggleAttribute("hidden",!nodes.length);svg.setAttribute("aria-label",mText(label));svg.replaceChildren(...nodes);
}
const gLine=(x1,y1,x2,y2,accent=false)=>svgNode("line",{x1,y1,x2,y2,class:accent?"instrument-accent":"instrument-line"});
const gCircle=(cx,cy,r,accent=false)=>svgNode("circle",{cx,cy,r,class:accent?"instrument-accent":"instrument-line"});
function gText(x,y,value,accent=false){const n=svgNode("text",{x,y,"text-anchor":"middle",class:accent?"instrument-text accent":"instrument-text"});n.textContent=value;return n;}
// Stationary case and sight index exist independently of sensor readings.
// The pose projects the case and rose together; only measured heading
// rotates the rose. No default north reading is ever displayed.
let compassDial=null,compassPlane=null,compassPose=null,stageCamera=InstrumentGeometry.camera(),compassValid=false,compassAngle=0,compassTarget=0,compassFrame=0,compassClock=0;
function cancelCompass(finish=false){
 if(compassFrame&&typeof cancelAnimationFrame==="function")cancelAnimationFrame(compassFrame);
 compassFrame=0;compassClock=0;
 if(finish&&compassDial&&compassValid){compassAngle=compassTarget;applyCompassAngle();}
 else if(!finish){compassDial=null;compassPlane=null;compassPose=null;compassValid=false;}
}
function applyCompassAngle(){
 compassDial?.setAttribute("transform","rotate("+(-compassAngle)+")");
}
function animateCompass(now){
 compassFrame=0;
 if(!compassDial||!compassValid||!toolActive||tool!=="compass"||document.hidden||!sensorForeground)return;
 const dt=compassClock?Math.min(50,now-compassClock):16;compassClock=now;
 compassAngle+=(compassTarget-compassAngle)*(1-Math.exp(-dt/65));
 if(Math.abs(compassTarget-compassAngle)<.12){compassAngle=compassTarget;compassClock=0;applyCompassAngle();return;}
 applyCompassAngle();compassFrame=requestAnimationFrame(animateCompass);
}
function compassGraphic(h=null){
 const svg=$("instrument-graphic"),valid=finite(h);
 if(!compassDial){
  const nodes=InstrumentGeometry.ring(stageCamera,160,135,125,15,119,36);
  const plane=nodes.at(-1);
  const rotor=svgNode("g",{class:"compass-dial","aria-hidden":"true"});
  rotor.append(gCircle(0,0,110),gCircle(0,0,86));
  for(let i=0;i<72;i++){
   const a=i*Math.PI/36,outer=110,inner=i%18===0?94:i%6===0?98:i%2===0?102:106;
   rotor.append(gLine(Math.sin(a)*inner,-Math.cos(a)*inner,Math.sin(a)*outer,-Math.cos(a)*outer));
  }
  for(const [angle,label] of [[0,"N"],[45,"NE"],[90,"E"],[135,"SE"],[180,"S"],[225,"SW"],[270,"W"],[315,"NW"]]){
   const a=angle*Math.PI/180,n=gText(Math.sin(a)*76,-Math.cos(a)*76+5,cardinal(angle));
   n.setAttribute("class","compass-letter");rotor.append(n);
  }
  for(let d=30;d<360;d+=30){if(d%90===0)continue;const a=d*Math.PI/180;rotor.append(gText(Math.sin(a)*93,-Math.cos(a)*93+3,String(d)));}
  // Outline south and north halves; accent only the north tip.
  rotor.append(svgNode("path",{d:"M0 -63 L-12 0 L0 7 L12 0 Z",class:"instrument-case compass-north"}));
  rotor.append(svgNode("path",{d:"M0 -63 L-6 -31 L6 -31 Z",class:"compass-north-tip"}));
  rotor.append(svgNode("path",{d:"M0 63 L-12 0 L0 -7 L12 0 Z",class:"instrument-line"}),gCircle(0,0,5));
  plane.append(rotor,svgNode("path",{d:"M-7 -126 L0 -114 L7 -126 Z",class:"compass-index"}));
  svg.setAttribute("viewBox","0 0 320 280");svg.removeAttribute("hidden");svg.replaceChildren(...nodes);
  compassDial=rotor;compassPlane=plane;compassPose=stageCamera.matrix.join(",");
 }
 const pose=stageCamera.matrix.join(",");
 if(compassPose!==pose){
  const rotor=compassDial,index=compassPlane.querySelector(".compass-index"),nodes=InstrumentGeometry.ring(stageCamera,160,135,125,15,119,36);
  compassPlane=nodes.at(-1);compassPlane.append(rotor,index);svg.replaceChildren(...nodes);compassPose=pose;
 }
 svg.setAttribute("aria-label",readingText(valid?"Compass with magnetic north needle and fixed heading index":"Compass case and fixed index; heading unavailable"));
 if(!valid){cancelCompass(true);compassValid=false;compassDial.setAttribute("visibility","hidden");return;}
 compassDial.setAttribute("visibility","visible");
 if(!compassValid){compassValid=true;compassAngle=compassTarget=h;applyCompassAngle();return;}
 compassTarget=compassAngle+((h-compassAngle+540)%360+360)%360-180;
 if(typeof requestAnimationFrame==="function"&&!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches){
  if(!compassFrame)compassFrame=requestAnimationFrame(animateCompass);
 }else{compassAngle=compassTarget;applyCompassAngle();}
}
function levelGraphic(l=null){
 const G=InstrumentGeometry,plane=svgNode("g",{transform:"translate(160 113)"});
 // Stable orthographic layout; all four physical vial axes are retained.
 // Their measured bubbles move; the housing never foreshortens.
 const nodes=[plane];
 plane.append(svgNode("rect",{x:-142,y:-103,width:284,height:206,rx:12,class:"instrument-case"}));
 plane.append(G.line([-132,0],[132,0],"instrument-line"),G.line([0,-93],[0,93],"instrument-line"));
 const vials=[[-67,-45,0,108],[67,-45,Math.PI/2,80],[-67,45,Math.PI/4,99],[67,45,-Math.PI/4,99]];
 for(const [x,y,a,len] of vials){
  plane.append(levelVial(x,y,a,len,l?G.vialSlope(l.x,l.y,a):null));
  // Put the axis labels outside the vial rather than on its bubble.
  plane.append(gText(x+(a===Math.PI/2?39:0),y+(a===Math.PI/2?3:-29),String(Math.round(a*180/Math.PI))+"°"));
 }
 graphic(nodes,readingText(l?"Spirit level":"Level housing; waiting for gravity"));
 $("instrument-graphic").setAttribute("viewBox","0 0 320 226");
 $("instrument-graphic").dataset.levelGraphic="absolute";
 $("instrument-graphic").dataset.placement=l?.face==="Face down"?"face-down":l&&l.tilt>=65?"standing":"plane";
}
function phoneWireframe(q,project,camera,topClass="orientation-top"){
 const verts=[[-.62,-1,-.12],[.62,-1,-.12],[.62,1,-.12],[-.62,1,-.12],[-.62,-1,.12],[.62,-1,.12],[.62,1,.12],[-.62,1,.12]];
 const world=verts.map(v=>rotateVector(q,v)),p=world.map(project);
 const faces=[{v:[0,1,2,3],n:[0,0,-1]},{v:[4,5,6,7],n:[0,0,1]},{v:[0,1,5,4],n:[0,-1,0]},{v:[1,2,6,5],n:[1,0,0]},{v:[2,3,7,6],n:[0,1,0]},{v:[3,0,4,7],n:[-1,0,0]}];
 const visible=faces.map(f=>dot(rotateVector(q,f.n),camera)>1e-6);
 const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
 const line=(a,b,cls)=>svgNode("line",{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:cls});
 const front=[],rear=[];
 for(const [a,b] of edges){const shown=faces.some((f,i)=>visible[i]&&f.v.includes(a)&&f.v.includes(b));(shown?front:rear).push(line(p[a],p[b],shown?"instrument-case":"instrument-rear"));}
 const points=v=>v.map(x=>project(rotateVector(q,x)).join(",")).join(" ");
 const screen=svgNode("polygon",{points:points([[-.49,-.82,.121],[.49,-.82,.121],[.49,.77,.121],[-.49,.77,.121]]),class:visible[1]?"orientation-screen":"orientation-screen-hidden"});
 const top=line(project(rotateVector(q,[-.34,.9,.121])),project(rotateVector(q,[.34,.9,.121])),visible[1]?topClass:"instrument-rear");
 // Distinguish the physical top even when the display is facing away.
 const topEdge=line(p[2],p[3],visible[4]||visible[0]?topClass:"instrument-rear");
 return [...rear,screen,...front,top,topEdge];
}
function orientationGraphic(q,relative=false){
 if(!q){
  graphic([svgNode("rect",{x:112,y:16,width:96,height:178,rx:9,class:"instrument-case"}),svgNode("rect",{x:120,y:31,width:80,height:148,rx:3,class:"instrument-line"}),gLine(145,23,175,23)],readingText("Phone outline; orientation unavailable"));return;
 }
 const cam=InstrumentGeometry.worldCamera(),project=v=>cam.project(v,160,128,100);
 const base=project([0,0,0]),axes=[];
 for(const [v,label] of [[[1.32,0,0],relative?"X":"E"],[[0,1.32,0],relative?"Y":"N"],[[0,0,1.32],"Up"]]){const end=project(v);axes.push(gLine(...base,...end),gText(end[0],end[1]-5,label==="W"?cardinal(270):mText(label)));}
 graphic([...axes,...phoneWireframe(q,project,cam.eye)],readingText("Device orientation wireframe"));
 $("instrument-graphic").setAttribute("viewBox","0 0 320 260");
}
function activityGraphic(count){
 const nodes=InstrumentGeometry.ring(stageCamera,160,105,90,12,84,0),face=nodes.at(-1),p=(a,r)=>[r*Math.sin(a),-r*Math.cos(a)];
 for(let i=0;i<100;i++){const a=i*Math.PI/50;face.append(InstrumentGeometry.line(p(a,i%10===0?66:76),p(a,81),"instrument-line"));if(i%20===0){const xy=p(a,53);face.append(gText(xy[0],xy[1]+3,String(i)));}}
 if(finite(count)){const a=(count%100)*Math.PI/50;face.append(InstrumentGeometry.line([0,0],p(a,63),"instrument-accent"),gCircle(0,0,4));}
 graphic(nodes,mText("Session steps")+" · 100 / 360°");
}
function idleGraphic(){
 if(tool==="magnetic"){if(magneticMode==="ac")magneticACGraphic(null);else if(magneticMode==="finder")finderGraphic(null);else fieldGraphic(null);return;}
 if(tool==="compass")compassGraphic();
 else if(tool==="level"){if(compareMode)compareGraphic(null);else levelGraphic();}
 else if(tool==="orientation")orientationGraphic();
 else if(tool==="gps")satelliteGraphic([]);
 else if(tool==="spectrum")spectrumGraphic(null);
 else if(tool==="altitude")meterGraphic(null,-10,10,0,"Relative barometric altitude");
 else if(tool==="activity")activityGraphic(null);
 else if(tool==="motion")motionGraphic(null,null,motionMode==="rotation"?"Rotation speed":"G-force");
 else if(tool==="vibration")vibrationGraphic(null);
 else if(tool==="sound")meterGraphic(null,-100,0,null,"Digital microphone amplitude, dBFS");
 else graphic([],"Instrument");
}
function meterGraphic(value,low,high,reference,label){
 const cam=stageCamera,nodes=InstrumentGeometry.ring(cam,160,105,91,12,85,0),face=nodes.at(-1);
 const theta=v=>(-125+250*InstrumentGeometry.clamp((v-low)/(high-low),0,1))*Math.PI/180;
 const p=(a,r)=>[r*Math.sin(a),-r*Math.cos(a)];
 const arc=Array.from({length:101},(_,i)=>p(theta(low+(high-low)*i/100),72));
 face.append(InstrumentGeometry.path(arc,"instrument-line"));
 for(let i=0;i<=20;i++){const a=theta(low+(high-low)*i/20);face.append(InstrumentGeometry.line(p(a,i%5===0?61:67),p(a,72),"instrument-line"));}
 for(let i=0;i<=4;i++){const v=low+(high-low)*i/4,pos=p(theta(v),49);face.append(gText(pos[0],pos[1]+3,mNumber(rounded(v,Math.abs(high-low)<20?1:0))));}
 if(finite(reference)){const a=theta(reference);face.append(InstrumentGeometry.line(p(a,74),p(a,81),"instrument-case"));}
 if(finite(value)){const a=theta(value);face.append(InstrumentGeometry.line(p(a,0),p(a,58),"instrument-accent"),gCircle(0,0,4));}
 graphic(nodes,label);
}
const instrumentHelp={
 "Magnetic heading":["Tilt-compensated heading of the top of the display relative to magnetic north.","Compass direction from Android's rotation or gravity/magnetic sensors.","0–360°. Low calibration or nearby magnets/steel may distort heading. A nearly vertical display-top direction is undefined."],
 "Field strength":["Magnitude of the calibrated magnetic field vector in microteslas.","Detects nearby magnetic-field changes.","Earth's field is often about 25–65 µT. Local fields vary; large changes may indicate magnets or ferromagnetic objects, not a particular metal."],
 "Field change":["Current magnetic field magnitude minus the captured reference magnitude.","Highlights field changes from a local baseline.","Zero means unchanged magnitude, not absence of metal. Positive and negative differences are both meaningful."],
 "Tilt":["Angle between the phone's normal axis and vertical, ignoring which face is up.","Measures departure from a horizontal surface.","0° is horizontal; 90° is vertical. Sensor and case alignment limit accuracy."],
 "Pressure altitude":["Estimated height from pressure assuming a standard atmosphere at sea level.","Provides an approximate barometric elevation.","Not a surveyed height; weather and pressure calibration can shift it by tens or hundreds of metres."],
 "Relative altitude":["Pressure-derived change in elevation from the selected reference pressure.","Measures small elevation changes without GPS.","Positive means higher, negative means lower. Pressure changes unrelated to altitude introduce error."],
 "G-force":["Accelerometer vector magnitude divided by standard gravity (9.80665 m/s²). Includes gravity.","Shows total measured specific force relative to standard gravity.","About 1 g when still, near 0 in free fall; larger values during movement. This is not a calibrated safety instrument."],
 "Linear acceleration":["Magnitude of Android's gravity-removed acceleration vector.","Shows movement-related acceleration.","Near zero at rest; values vary with motion. Do not integrate it to claim accurate speed or distance."],
 "Rotation speed":["Magnitude of gyroscope angular velocity converted from rad/s to degrees per second.","Shows how quickly the device rotates.","Near zero when still; positive magnitude during rotation. Bias and limits depend on hardware."],
 "RMS level":["Root-mean-square digital microphone amplitude, expressed relative to full scale (dBFS).","Indicates relative sound signal strength over a short sampling window.","0 dBFS is full scale; lower values are quieter digitally. Without calibration this is not sound pressure level."],
 "Peak level":["Highest absolute digital amplitude in the microphone sample window, in dBFS.","Detects transient peaks and clipping.","Approaching 0 dBFS can indicate saturation. It is not a physical sound-pressure measurement."],
 "Estimated SPL":["Unweighted digital RMS level plus a user-supplied reference calibration offset.","Estimates acoustic sound pressure level under comparable microphone and gain conditions.","Accuracy is not certified; frequency response, gain and clipping affect results. Do not use for hearing-safety decisions."],
 "Horizontal accuracy":["Android's estimated horizontal position uncertainty radius in metres.","Provides context for the GPS fix.","Smaller is generally better; obstructions and signal conditions affect accuracy. Not a guaranteed error bound."],
 "Vertical accuracy":["Android's estimated vertical altitude uncertainty in metres.","Provides context for GNSS altitude.","Smaller is generally better; vertical positioning is often less accurate than horizontal."],
 "GPS altitude":["Height above the WGS84 reference ellipsoid from the satellite location provider.","Reports vertical position.","Not necessarily elevation above mean sea level. Interpret with vertical uncertainty."],
 "Speed":["GNSS-reported speed over ground, converted to km/h.","Shows movement speed without integrating accelerometer noise.","No universal good/bad value. At rest small reported speeds may be positioning noise."],
 "Course":["GNSS-reported direction of movement relative to true north.","Describes movement direction, not the phone's facing direction.","Meaningful while moving; at rest it may be absent or unreliable."],
 "Latitude":["Angular latitude of the satellite position, in decimal degrees.","Identifies north/south geographic position.","−90° to +90°; accuracy depends on the fix."],
 "Longitude":["Angular longitude of the satellite position, in decimal degrees.","Identifies east/west geographic position.","−180° to +180°; accuracy depends on the fix."],
 "Satellites":["Number of GNSS satellites visible to Android and used in the current solution.","Helps interpret satellite reception.","More used satellites can help, but geometry, signal quality and obstruction also matter."],
 "Session steps":["Sum of observed step-counter increases within active measurement intervals.","Counts observed steps since opening or zeroing the instrument, excluding paused intervals.","Not a daily total. A missing baseline or reset is not evidence of zero activity."],
 "Session peak":["Largest sampled magnitude seen in the current instrument session.","Summarizes recorded motion since opening/reset.","Depends on sampling rate and workload; brief peaks may be missed."]
};
Object.assign(instrumentHelp,{
 "Vertical speed":["Slope of the pressure-derived altitude over the last four seconds.","Estimates ascent or descent.","Pressure changes, weather, drafts and motion affect it. No reading until enough samples exist."],
 "Cadence":["Recent step count change per minute, estimated over up to ten seconds.","Shows walking or running rhythm.","Depends on activity and hardware step-counter update latency. It is not a continuous gait assessment."],
 "Vibration RMS":["Root-mean-square magnitude of gravity-removed acceleration over the preceding second.","Measures the overall level of measured vibration.","Compare the same placement and frequency range. Phone sensors are not calibrated industrial vibration instruments."],
 "Vibration peak":["Largest gravity-removed acceleration magnitude received during the preceding second.","Shows transient vibration peaks.","Brief events between native samples may be missed."],
 "Sample rate":["Estimated actual sensor callback rate over the last second.","Shows the measurement time resolution.","Higher rates can resolve faster vibration; phone filtering and hardware limits still apply."],
 "Spectral peak":["Frequency of the strongest component in a short Hann-windowed microphone FFT.","Explores audible tones and sound frequency content.","Not necessarily the fundamental pitch; low signal, clipping and microphone response affect results."],
 "Peak amplitude":["Digital amplitude of the strongest FFT bin relative to full scale.","Describes strength of a spectral component.","Not sound pressure level; depends on input gain and windowing."]
});
function toolRows(items,secondary=false){
 rows(secondary?"instrument-secondary":"instrument-readings",items,(div,k,dd)=>{
  const aliases={"Side tilt":"Tilt","Forward tilt":"Tilt","Uncalibrated rotation":"Rotation speed","Reference":"Field change","Since reboot":"Session steps","Detected steps":"Session steps","Speed accuracy":"Horizontal accuracy","Course accuracy":"Course","Fix age":"Live status","Heading uncertainty":"Magnetic heading"};
  const types={"Pressure":"pressure","Ambient light":"light","Proximity":"proximity","Ambient temperature":"ambient_temperature","Humidity":"relative_humidity","Significant motion":"significant_motion"};
  const helpKey=instrumentHelp[k]||sensorMetaHelp[k]?k:aliases[k]||(k.startsWith("Peak ")?"Session peak":null);
  const localized=italianMeasurement()?(measurementHelpIT[helpKey]||sensorDescriptionsIT[types[k]]):null;
  const base=localized||instrumentHelp[k]||instrumentHelp[aliases[k]]||(k.startsWith("Peak ")?instrumentHelp["Session peak"]:null)||sensorMetaHelp[k]||helpText[aliases[k]]||sensorTypes[types[k]]?.slice(3);
  div.firstElementChild.textContent=mText(k);if(base)markHelp(div,"tool",mText(k),()=>dd.textContent,()=>({body:base}));
 });
}
function toolMessage(message){
 const status=$("instrument-status"),label=["Live","Reading","Fix"].includes(message)?"":mText(message);
 if(status.textContent!==label)status.textContent=label;
 $("instrument-view").dataset.readingState=(message.startsWith("Paused")||message.startsWith("Stopped"))?"paused":["Live","Reading","Fix","Low magnetic accuracy"].includes(message)?"live":"waiting";
}
function toolDisplay(head,items=[],secondary=[]){
 const text=mNumber(mText(head)),headline=$("instrument-headline");
 if(headline.textContent!==text)headline.textContent=text;
 if(tool==="level")headline.setAttribute("aria-label",mText(compareMode?"Slope difference":"Tilt")+(text?": "+text:""));
 else headline.removeAttribute("aria-label");
 const primary={compass:"Magnetic heading",level:"",orientation:"Tilt",magnetic:magneticMode==="ac"?"AC field RMS":magneticMode==="finder"?"Field change":"Field strength",altitude:"Relative altitude",motion:motionMode==="rotation"?"Rotation speed":"G-force",vibration:"Vibration RMS",spectrum:"Spectral peak",gps:head.includes("km/h")?"Speed":"GPS position",sound:head.includes("dB SPL")?"Estimated SPL":"Microphone level",activity:"Session steps",environment:items.find(([,v])=>v!=="Unavailable / waiting")?.[0]}[tool];
 $("instrument-primary-label").textContent=head?mText(primary||""):"";
 toolRows(items.map(([k,v])=>[k,typeof v==="string"?(/^[-+]?\d/.test(v)&&k!=="Source"&&k!=="Input"?mNumber(v):mText(v)):v]));toolRows(secondary.map(([k,v])=>[k,typeof v==="string"?(/^[-+]?\d/.test(v)&&k!=="Source"&&k!=="Input"?mNumber(v):mText(v)):v]),true);
}
function resetToolReadings(){
 magneticAnchor=null;
 stageCamera=InstrumentGeometry.camera();toolSnapshot=null;toolReference=null;toolPeaks={};toolCalibration=null;toolCalibrationSource=null;toolSoundSource=null;toolSoundSamples=[];sessionSteps=0;lastStepCounter=null;lastStepStamp=null;resetInstrumentGraphs();
 toolDisplay("");idleGraphic();$("instrument-zero").hidden=true;$("instrument-calibrate").hidden=true;
}
function setToolToggle(){
 AppIcons.set($("instrument-toggle"),toolActive?"pause":"play",toolActive?"Pause instrument":"Resume measurement");
}
function stopTool(clear=false){
 resetCompareWindow();
 if(traceTimer){clearInterval(traceTimer);traceTimer=0;}
 tracePausedAt=tracePausedAt??performance.now();
 if(toolActive){toolActive=false;window.PeaNative?.setMonitorTool?.("",++toolToken);}
 else toolToken++;
 setToolToggle();syncCompare();
 if(clear){resetToolReadings();if(tool)toolMessage("Stopped");}
 else if(tool){cancelCompass(true);$("instrument-zero").hidden=true;$("instrument-calibrate").hidden=true;toolMessage($("instrument-headline").textContent||$("instrument-readings").childElementCount?"Paused · last readings":"Paused · no reading");}
}
function suspendTool(){toolWanted=false;toolPermissionPending=false;stopTool();if(tool)toolMessage("Stopped · resume to measure");}
function resumeToolReadings(){
 magneticAnchor=null;
 // A measurement session survives pause. Only the live sample cache and
 // short-term derivative/calibration input windows need a fresh start.
 toolSnapshot=null;toolSoundSource=null;toolSoundSamples=[];soundStamp=null;altitudePoints=[];stepPoints=[];
 lastStepCounter=null;lastStepStamp=null;toolPeaks.vertical=null;toolPeaks.cadence=null;
 sampleClockOffset=null;traceDrawTime=-Infinity;
 for(const g of instrumentTraces.values()){g.valid.fill(false);g.last.fill(null);}
 toolDisplay("");idleGraphic();$("instrument-zero").hidden=true;$("instrument-calibrate").hidden=true;
}
function startTool(request=true){
 if(!tool||toolActive||panel!=="instruments-section"||document.hidden||!sensorForeground)return;
 if(!window.PeaNative?.setMonitorTool){toolMessage("Android instrument access unavailable");return;}
 toolWanted=true;
 if(!hasToolPermission(tool)){
  toolMessage(tool==="gps"?"Precise location permission required":tool==="activity"?"Physical activity permission required":"Microphone permission required");
  if(request&&!toolPermissionPending){
   toolPermissionPending=true;
   if(tool==="activity")window.PeaNative?.requestMonitorActivity?.();else window.PeaNative?.requestMonitorToolPermission?.(tool);
  }
  return;
 }
 toolPermissionPending=false;
 resumeToolReadings();toolActive=true;syncCompare();tracePausedAt=null;traceTimer=setInterval(()=>drawInstrumentTraces(),250);setToolToggle();toolMessage("Waiting for readings…");window.PeaNative.setMonitorTool(nativeTool(),++toolToken);
}
// Keep the tool catalog's position separate from each measurement view.
let catalogPosition=0;
function rememberToolCatalog(){
 if(!$("instrument-menu").hidden)catalogPosition=Math.max(0,scrollY);
}
function restoreToolCatalog(){
 if(panel==="instruments-section"&&!$("instrument-menu").hidden)window.scrollTo(0,catalogPosition);
}
function resetMeasurement(){
 if(!tool)return;
 const running=toolActive;
 toolWanted=false;toolPermissionPending=false;
 if(tool==="level"&&compareMode){compareReference=null;compareAxis=null;}
 stopTool(true);
 if(running)startTool();else toolMessage("Stopped · resume to measure");
}
function chooseTool(id,mode=null){
 if(!instruments[id])return;
 rememberToolCatalog();stopTool(true);tool=id;if(id==="level"&&mode)compareMode=mode==="compare";motionMode=id==="motion"&&mode==="rotation"?"rotation":"acceleration";environmentMode=id==="environment"&&Object.hasOwn(environmentKeys,mode)?mode:"light";magneticMode=id==="magnetic"?mode||"field":"field";mode=magneticMode;syncMagneticTabs(id==="magnetic"?mode:null);$("magnetic-hint").hidden=true;$("magnetic-hint").textContent=id==="magnetic"?mText(mode==="ac"?"Hold still near the area to scan.":mode==="finder"?"Tap Zero away from the magnet, then sweep the phone.":""):"";syncCompare();syncToolkitTabs();tracePausedAt=null;toolWanted=true;$("instrument-details").open=false;toolPermissionPending=false;
 $("instrument-menu").hidden=true;$("instrument-view").hidden=false;$("instrument-nav").hidden=true;$("instrument-view").dataset.tool=tool;$("instrument-view").dataset.primaryTrace=String(["altitude","vibration","activity","environment"].includes(tool)||tool==="motion"&&motionMode==="rotation");idleGraphic();window.scrollTo(0,0);
 $("instrument-title").textContent=groupFor(id)?toolkitTitle(groupFor(id)):tr(instruments[id].title);$("instrument-note").textContent=mText(id==="magnetic"&&mode==="ac"?"Measures 50/60 Hz magnetic field, not electrical current. A low reading does not establish that a wire is safe.":id==="magnetic"&&mode==="field"?"Magnetic field viewed from the phone; world reference when available, without position tracking.":instruments[id].note);
 toolMessage("Waiting for readings…");startTool();
}
function closeTool(){
 const wasOpen=!!tool;
 toolWanted=false;toolPermissionPending=false;stopTool(true);tool=null;syncMagneticTabs(null);syncToolkitTabs();syncCompare();graphic([],"Instrument");$("instrument-menu").hidden=false;$("instrument-view").hidden=true;$("instrument-nav").hidden=false;
 if(wasOpen)restoreToolCatalog();
}
function updateToolSensors(list,rotation=0){
 toolSnapshot=list;toolRotation=rotation;stageCamera=InstrumentGeometry.camera(InstrumentGeometry.gravity(list,rotation));
 const get=k=>toolSensor(list,k),scalar=k=>{const s=get(k);return finite(s?.values?.[0])?s.values[0]:null;},mag=k=>magnitude(get(k)||{});
 const field=get("magnetic_field"),v=vector(field),gravity=vector(get("gravity")||get("accelerometer")),pressure=scalar("pressure");
 let items=[],secondary=[],head="";
 $("instrument-zero").hidden=true;
 toolMessage(list.length?"Live":"Sensor unavailable");
 if(tool==="compass"){
  const c=compassMeasurement(list,rotation);
  if(c){head=(Math.round(c.heading)%360)+"° "+cardinal(c.heading,true);items=[["Magnetic heading",rounded(c.heading,1)+"°"],["Source",mText(c.source)],["Accuracy",mText(accuracyNames[c.accuracy])],["Heading uncertainty",finite(c.error)?rounded(c.error,1)+"°":null]];compassGraphic(c.heading);if(c.accuracy===0||c.accuracy===1)toolMessage("Low magnetic accuracy");}
  else {toolMessage(list.length?"Waiting for heading · hold top edge away from vertical":"Compass sensors unavailable");compassGraphic();}
 }else if(tool==="magnetic"){
  if(magneticMode==="ac"){
   const available=[field?.ac50,field?.ac60].filter(v=>finite(v)&&v>=0);
   if(field&&field.ageMs<=500&&available.length){
    const freq=finite(field.ac50)&&(!finite(field.ac60)||field.ac50>=field.ac60)?50:60;
    head=rounded(freq===50?field.ac50:field.ac60,2)+" µT · "+freq+" Hz";
    items=[["50 Hz",finite(field.ac50)?rounded(field.ac50,3)+" µT RMS":"Unavailable"],["60 Hz",finite(field.ac60)?rounded(field.ac60,3)+" µT RMS":"Unavailable"],["Sample rate",finite(field.sampleHz)?rounded(field.sampleHz,1)+" Hz":null]];
    magneticACGraphic(field);
    if(field.accuracy===0||field.accuracy===1)toolMessage("Low magnetic accuracy");
   }else{
    toolMessage(field?.acState||list[0]?.acState||(list.length?"Collecting magnetic samples":"Magnetometer unavailable"));
    magneticACGraphic(null);
    if(finite(field?.sampleHz))items=[["Sample rate",rounded(field.sampleHz,1)+" Hz"]];
   }
   $("magnetic-hint").textContent=mText("Hold still near the area to scan.");
  }else if(v){
   const strength=Math.hypot(...v),delta=magneticDifference(v,toolReference);
   head=magneticMode==="finder"?(finite(delta)?(delta>0?"+":"")+rounded(delta,1)+" µT":"") : rounded(strength,1)+" µT";
   items=[["Field strength",rounded(strength,1)+" µT"]];
   if(magneticMode==="finder")items.push(["Field change",finite(delta)?(delta>0?"+":"")+rounded(delta,1)+" µT":"Set reference"],["Reference",finite(toolReference)?rounded(toolReference,1)+" µT":null]);
   if(field.accuracy===0||field.accuracy===1)toolMessage("Low magnetic accuracy");
   secondary=v.map((x,i)=>[["X","Y","Z"][i],rounded(x,2)+" µT"]);
   $("instrument-zero").hidden=magneticMode!=="finder";
   if(magneticMode==="field"){
    const pose=fieldPose(list,field),world=pose.q?InstrumentGeometry.rotate(pose.q,v):v;
    secondary=world.map((x,i)=>[(pose.frame==="world"?["East","Magnetic north","Up"]:pose.frame==="local"?["X","Y","Up"]:["X","Y","Z"])[i],rounded(x,2)+" µT"]);
    if(strength>1e-8)items.push(["Screen inclination",rounded(Math.atan2(v[2],Math.hypot(v[0],v[1]))*180/Math.PI,1)+"°"]);
    fieldGraphic(v,pose);$("magnetic-hint").textContent="";
   }
   else{
    finderGraphic(delta);
    if(!finite(delta))toolMessage("Set reference");
   }
  }else {toolMessage(list.length?"Waiting for magnetic field":"Magnetometer unavailable");if(magneticMode==="finder")finderGraphic(null);else fieldGraphic(null);}
 }else if(tool==="level"){
  if(compareMode){
   compareSample(list,rotation);
   const slope=signedSlope(gravity,compareAxis||screenTop(rotation)),delta=finite(slope)&&finite(compareReference)?slope-compareReference:null;
   if(comparePending)toolMessage("Hold steady");
   else if(!finite(compareReference))toolMessage("Set reference");
   else if(!finite(delta))toolMessage("Waiting for gravity");
   if(finite(delta)&&!comparePending){
    head=levelAngleText(delta,true);
    items=[["Reference slope",rounded(compareReference,2)+"°"],["Current slope",rounded(slope,2)+"°"],["Slope difference",(delta>0?"+":"")+rounded(delta,2)+"°"]];
   }
   compareGraphic(comparePending?null:delta);syncCompare();
  }else{
   const l=levelMeasurement(gravity,rotation);if(l){head=levelAngleText(l.tilt);items=[["Tilt",rounded(l.tilt,1)+"°"],["Side tilt",rounded(l.side,1)+"°"],["Forward tilt",rounded(l.forward,1)+"°"],["Position",mText(l.face)]];levelGraphic(l);}
   else {toolMessage("Waiting for gravity");levelGraphic();}
  }
 }else if(tool==="orientation"){
  const s=get("rotation_vector")||get("game_rotation_vector")||get("geomagnetic_rotation_vector"),q=quaternion(s);
  if(q){const a=rotationAngles(s);head=rounded(rotationInclination(s),1)+"°";items=[["Azimuth / relative yaw",rounded(a?.[0],1)+"°"],["Pitch",rounded(a?.[1],1)+"°"],["Roll",rounded(a?.[2],1)+"°"]];secondary=q.map((v,i)=>[["X","Y","Z","W"][i],rounded(v,4)]);orientationGraphic(q,sensorKey(s)==="game_rotation_vector");}
  else {toolMessage("Waiting for rotation");orientationGraphic();}
 }else if(tool==="altitude"){
  if(finite(pressure)&&pressure>0){const alt=pressureAltitude(pressure);if(toolReference===null)toolReference=alt;const change=alt-toolReference;
   head=(change>0?"+":"")+rounded(change,1)+" m";items=[["Relative altitude",head],["Pressure altitude",rounded(alt,1)+" m"],["Pressure",rounded(pressure,2)+" hPa"]];toolPeaks.vertical=slope(altitudePoints,2000,4000,performance.now(),sampleStamp(get("pressure"))?alt:null,sampleStamp(get("pressure")));items.push(["Vertical speed",fmt(toolPeaks.vertical,2," m/s")]);$("instrument-zero").hidden=false;
   const range=Math.max(10,Math.ceil(Math.abs(change)/10)*10);meterGraphic(change,-range,range,0,"Relative barometric altitude");
  }else {toolMessage("Barometer unavailable or waiting");meterGraphic(null,-10,10,0,"Relative barometric altitude");}
 }else if(tool==="motion"){
  if(motionMode==="rotation"){
   const gyro=mag("gyroscope"),raw=mag("gyroscope_uncalibrated"),r=finite(gyro)?gyro*180/Math.PI:null;
   if(finite(r))toolPeaks.rotation=Math.max(toolPeaks.rotation??0,r);
   head=fmt(r,2," °/s")||"";
   items=[["Rotation speed",head],["Uncalibrated rotation",finite(raw)?fmt(raw*180/Math.PI,2," °/s"):null],["Peak rotation speed",fmt(toolPeaks.rotation,2," °/s")]];
   const axes=vector(get("gyroscope"));if(axes)secondary=axes.map((v,i)=>[["X","Y","Z"][i],fmt(v*180/Math.PI,2," °/s")]);
   if(finite(r))motionGraphic(axes,r,"Rotation speed");
  }else{
   const a=mag("accelerometer"),linear=mag("linear_acceleration"),g=finite(a)?a/9.80665:null;
   for(const [k,val] of [["g",g],["linear",linear]])if(finite(val))toolPeaks[k]=Math.max(toolPeaks[k]??0,val);
   head=finite(g)?rounded(g,2)+" g":"";
   items=[["G-force",fmt(g,3," g")],["Linear acceleration",fmt(linear,3," m/s²")]];
   secondary=[["Peak G-force",fmt(toolPeaks.g,3," g")],["Peak linear acceleration",fmt(toolPeaks.linear,3," m/s²")]];
   if(finite(g))motionGraphic(vector(get("accelerometer")),g,"G-force");
  }
  $("instrument-zero").hidden=!items.some(x=>present(x[1]));
 }else if(tool==="vibration"){
  const s=get("linear_acceleration");
  if(s&&finite(s.rms)){head=fmt(s.rms,3," m/s²");items=[["Vibration RMS",head],["Vibration peak",fmt(s.peak,3," m/s²")],["Sample rate",fmt(s.sampleHz,1," Hz")]];}
  else toolMessage("Waiting for linear acceleration");
  vibrationGraphic(s&&finite(s.rms)?s:null);
 }else if(tool==="environment"){
  const k=environmentKeys[environmentMode],sensor=get(k),label=sensorType({type:"android.sensor."+k})[0];
  if(sensor&&finite(sensor.values[0])){head=sensorSummary(sensor);items=[[label,head]];const v=sensor.values[0],ranges={light:[0,Math.max(1000,Math.ceil(v/1000)*1000)],proximity:[0,Math.max(5,finite(sensor.maximumRange)?sensor.maximumRange:5,v)],temperature:[-20,60],humidity:[0,100]};const [lo,hi]=ranges[environmentMode];meterGraphic(v,Math.min(lo,v),Math.max(hi,v),null,label);}
  else{items=[[label,"Unavailable / waiting"]];graphic([],label);toolMessage(list.length?"Waiting for readings":"Sensor unavailable");}
 }else if(tool==="activity"){
  const counter=scalar("step_counter"),detector=get("step_detector"),event=get("significant_motion");
  if(finite(counter)){
   // First observation after Resume is the new active-interval baseline.
   // Counts acquired while we were not listening are not assigned to the session.
   const stamp=sampleStamp(get("step_counter"));
   if(stamp&&stamp.key!==lastStepStamp){if(lastStepCounter!==null&&counter>=lastStepCounter)sessionSteps+=counter-lastStepCounter;lastStepCounter=counter;lastStepStamp=stamp.key;}head=rounded(sessionSteps,0)+" "+mText("steps");items.push(["Session steps",head],["Since reboot",rounded(counter,0)]);const rate=slope(stepPoints,5000,10000,performance.now(),sampleStamp(get("step_counter"))?counter:null,sampleStamp(get("step_counter")));toolPeaks.cadence=finite(rate)?Math.max(0,rate*60):null;items.push(["Cadence",fmt(toolPeaks.cadence,0," "+mText("steps/min"))]);}
  items.push(["Detected steps",detector?String(detector.samples??"—"):"Waiting"],["Significant motion",event?sensorAge(event)||"Event":"Waiting"]);
  $("instrument-zero").hidden=!finite(counter);activityGraphic(finite(counter)?sessionSteps:null);
 }
 if(!head&&tool==="motion")motionGraphic(null,null,motionMode==="rotation"?"Rotation speed":"G-force");
 if(!head&&items.every(x=>!present(x[1]))&&tool==="motion")toolMessage(list.length?"Waiting for readings":"Sensor unavailable");
 toolDisplay(head,items,secondary);sensorInstrumentTraces(list,rotation);
}
function updatePrivateTool(data){
 toolSnapshot=data;toolMessage(data.state||"Waiting");
 if(tool==="gps"){
  const valid=data.state==="Fix"||data.state==="Stale fix";
  toolDisplay(valid?finite(data.speed)?fmt(data.speed*3.6,1," km/h"):mText("Fix"):"",[
   ["Latitude",valid?fmt(data.latitude,6,"°"):null],["Longitude",valid?fmt(data.longitude,6,"°"):null],["Horizontal accuracy",valid?fmt(data.accuracy,1," m"):null],
   ["GPS altitude",valid?fmt(data.altitude,1," m"):null],["Vertical accuracy",valid?fmt(data.verticalAccuracy,1," m"):null],["Speed",valid&&finite(data.speed)?fmt(data.speed*3.6,1," km/h"):null],["Speed accuracy",valid?fmt(data.speedAccuracy,2," m/s"):null],["Course",valid?fmt(data.bearing,1,"°"):null],["Course accuracy",valid?fmt(data.bearingAccuracy,1,"°"):null],
   ["Satellites",finite(data.satellites)?data.used+" / "+data.satellites+" "+mText("Used"):null],["Fix age",valid&&finite(data.ageMs)?fmt(data.ageMs/1000,1," s"):null]]);satelliteGraphic(data.sky);
 }else if(tool==="spectrum"){
  const peak=finite(data.peakHz)?fmt(data.peakHz,1," Hz"):null;
  toolDisplay(peak||"—",[["Spectral peak",peak],["Peak amplitude",fmt(data.spectralPeakDb,1," dBFS")],["RMS level",fmt(data.rmsDbfs,1," dBFS")],["Input",data.source],["Clipping",data.clipped?"Clipping detected":null]]);spectrumGraphic(data.spectrum);
 }else if(tool==="sound"){
  const rms=data.rmsDbfs,peak=data.peakDbfs;
  if(toolSoundSource!==data.source){toolSoundSource=data.source;toolSoundSamples=[];soundStamp=null;}
  const stamp=sampleStamp(data);if(finite(rms)&&!data.clipped){if(stamp&&stamp.key!==soundStamp){soundStamp=stamp.key;toolSoundSamples.push(rms);toolSoundSamples=toolSoundSamples.slice(-12);}}else toolSoundSamples=[];
  const spl=finite(rms)&&finite(toolCalibration)&&toolCalibrationSource===data.source&&!data.clipped?rms+toolCalibration:null;
  toolDisplay(finite(spl)?fmt(spl,1," dB SPL "+mText("(est.)")):fmt(rms,1," dBFS")||"",[["RMS level",fmt(rms,1," dBFS")],["Peak level",fmt(peak,1," dBFS")],["Estimated SPL",fmt(spl,1," dB SPL")],["Input",data.source],["Calibration",finite(toolCalibration)&&toolCalibrationSource!==data.source?"Input changed; recalibrate":null],["Clipping",data.clipped?"Clipping detected":data.state==="Reading"?"No":null]]);
  $("instrument-calibrate").hidden=toolSoundSamples.length<4||data.clipped||!finite(rms);$("instrument-zero").hidden=!finite(toolCalibration);
  if(finite(rms))meterGraphic(rms,-100,0,null,"Digital microphone amplitude, dBFS");else meterGraphic(null,-100,0,null,"Digital microphone amplitude, dBFS");
 }
 privateInstrumentTraces(data);
 if(["Permission required","GPS unavailable","Microphone unavailable","Microphone interrupted","Enable device location"].includes(data.state)){
  stopTool();toolMessage(data.state);
 }
}
window.peaMonitorToolSensors=(token,list,rotation)=>{
 if(toolActive&&token===toolToken&&panel==="instruments-section"&&!document.hidden&&sensorForeground&&!privateTool(tool)&&Array.isArray(list))updateToolSensors(list,rotation);
};
window.peaInstrumentPose=(token,list,rotation)=>{
 if(!toolActive||token!==toolToken||!privateTool(tool)||document.hidden||!sensorForeground)return;
 const pose=InstrumentGeometry.gravity(list,rotation);if(!pose)return;
 const next=InstrumentGeometry.camera(pose);
 if(next.matrix.join(",")===stageCamera.matrix.join(","))return;
 stageCamera=next;
 if(tool==="gps")satelliteGraphic(toolSnapshot?.sky);
 else if(tool==="sound")meterGraphic(toolSnapshot?.rmsDbfs,-100,0,null,"Digital microphone amplitude, dBFS");
};
window.peaMonitorTool=(token,data)=>{
 if(toolActive&&token===toolToken&&panel==="instruments-section"&&!document.hidden&&sensorForeground&&privateTool(tool)&&data)updatePrivateTool(data);
};
window.peaMonitorToolPermission=()=>{toolPermissionPending=false;if(tool&&toolWanted&&!toolActive){if(hasToolPermission(tool))startTool(false);else toolMessage("Permission required · tap to retry");}};
const TRACE_MS=20000;
let instrumentTraces=new Map(),traceDrawTime=-Infinity,altitudePoints=[],stepPoints=[],soundStamp=null;
function resetInstrumentGraphs(){
 instrumentTraces.clear();traceDrawTime=-Infinity;altitudePoints=[];stepPoints=[];sampleClockOffset=null;soundStamp=null;
 $("instrument-graphs").replaceChildren();$("instrument-graphs-primary").replaceChildren();
}
// Each trace has an independent source and timestamp. Distinct axes from
// the same sensor share its identity; unrelated sensors never refresh it.
const traceBounds={"°":[-180,180],"µT":[-100,100],"m/s²":[-10,10],"g":[0,4],"°/s":[0,360],"m":[-10,10],"hPa":[900,1100],"m/s":[-5,5],"lx":[0,1000],"cm":[0,10],"°C":[-20,60],"%":[0,100],"steps":[0,100],"steps/min":[0,180],"km/h":[0,120],"count":[0,40],"dBFS":[-120,0],"dB SPL":[0,120],"Hz":[0,8000]};
function plotTrace(group,now){
 const {svg,series}=group;
 group.points=group.points.map(points=>points.filter(p=>p.t>=now-TRACE_MS).slice(-200));
 const valid=group.points.flatMap(points=>points.map(p=>p.v).filter(finite));
 if(valid.length)group.bounds=stableBounds(group.bounds,group.initialBounds,valid);
 const [lo,hi]=group.bounds||group.initialBounds;
 const X=t=>46+(t-(now-TRACE_MS))/TRACE_MS*270,Y=v=>104-(v-lo)/(hi-lo)*90,nodes=[];
 for(const n of [hi,(hi+lo)/2,lo]){const y=Y(n);nodes.push(svgNode("line",{x1:46,y1:y,x2:316,y2:y,class:"ping-grid"}),textNode(2,y+3,mNumber(Number(n.toPrecision(3)))));}
 if(group.relative&&lo<0&&hi>0)nodes.push(svgNode("line",{x1:46,y1:Y(0),x2:316,y2:Y(0),class:"measurement-zero","aria-label":mText("Reference")+": 0"}));
 for(const [x,txt,anchor] of [[46,"-20s","start"],[181,"-10s","middle"],[316,"now","end"]])nodes.push(textNode(x,123,mText(txt),anchor));
 series.forEach((name,i)=>{
  let path="",last=null;
  for(const p of group.points[i]){
   if(!finite(p.v)){last=null;continue;}
   const x=X(p.t),y=Y(p.v),connect=last&&!p.breakBefore&&p.t-last.t<=group.gap&&(!group.wrapAngle||Math.abs(last.v-p.v)<=180);
   path+=connect&&group.stepped?"H"+x.toFixed(2)+"V"+y.toFixed(2):(connect?"L":"M")+x.toFixed(2)+" "+y.toFixed(2);
   if(!connect)nodes.push(svgNode("circle",{cx:x,cy:y,r:1.5,class:"history-dot series-"+i}));
   last=p;
  }
  if(path)nodes.push(svgNode("path",{d:path,fill:"none",class:"history-line series-"+i}));
 });
 svg.replaceChildren(...nodes);
}
function defaultTrace(name){
 return tool==="altitude"&&name==="Elevation change"||tool==="vibration"&&name==="Vibration"||tool==="activity"&&name==="Session steps"||tool==="environment"||tool==="motion"&&motionMode==="rotation"&&name==="Angular velocity";
}
function drawInstrumentTraces(now=performance.now(),force=false){
 if(document.hidden||!sensorForeground||!force&&!toolActive)return;
 if(!force&&now-traceDrawTime<240)return;
 traceDrawTime=now;
 for(const g of instrumentTraces.values()){
  g.points=g.points.map(points=>points.filter(p=>p.t>=now-TRACE_MS).slice(-200));
  if(g.primary||$("instrument-details").open)plotTrace(g,now);
 }
}
function traceInstrument(specs){
 const now=performance.now();
 for(const [name,unit,series,values,options={}] of specs){
  const stamps=series.map((_,i)=>combinedStamp(options.sources?.[i],now));
  let g=instrumentTraces.get(name);
  if(!g&&!values.some((v,i)=>finite(v)&&stamps[i]))continue;
  if(!g){
   const wrap=document.createElement("section"),title=document.createElement("h3"),svg=svgNode("svg",{viewBox:"0 0 320 128",role:"img","aria-label":mText(name)+" · "+mText("recent 20 seconds"),class:"history-chart"}),legend=document.createElement("div"),primary=defaultTrace(name);
   wrap.className="instrument-trace";title.textContent=mText(name)+(unit?" · "+mText(unit):"");legend.className="history-legend";
   for(const [i,label] of series.entries()){const span=document.createElement("span");span.className="legend series-"+i;span.textContent=mText(label);legend.append(span);}
   wrap.append(title,svg,legend);$(primary?"instrument-graphs-primary":"instrument-graphs").append(wrap);
   g={wrap,svg,legend,unit,series,primary,points:series.map(()=>[]),last:series.map(()=>null),valid:series.map(()=>false),gap:options.gap||1500,initialBounds:options.bounds||traceBounds[unit]||[0,10],bounds:null,wrapAngle:options.wrapAngle,stepped:options.stepped,relative:options.relative,lastDelivery:null};instrumentTraces.set(name,g);
  }
  if(g.lastDelivery!==null&&now-g.lastDelivery>2500)g.valid.fill(false);
  g.lastDelivery=now;
  for(let i=0;i<series.length;i++){
   const stamp=stamps[i],v=values[i],points=g.points[i];
   if(finite(v)&&stamp&&stamp.age<=(options.maxAge||5000)){
    if(g.last[i]===stamp.key)continue;
    // Ignore out-of-order data rather than joining time backwards.
    if(points.length&&stamp.t<points.at(-1).t)continue;
    g.last[i]=stamp.key;points.push({t:stamp.t,v,breakBefore:!g.valid[i]});g.valid[i]=true;
    g.bounds=stableBounds(g.bounds,g.initialBounds,[v]);
   }else g.valid[i]=false;
   g.points[i]=points.filter(p=>p.t>=now-TRACE_MS).slice(-200);
  }
 }
 drawInstrumentTraces(now);
}
function slope(points,minSpan,windowMs,now,value,stamp=null){
 if(finite(value)&&(!stamp||points.at(-1)?.key!==stamp.key))points.push({t:stamp?.t??now,v:value,key:stamp?.key});
 while(points.length&&(points[0].t<now-windowMs||points.length>160))points.shift();
 if(points.length<2||points.at(-1).t-points[0].t<minSpan)return null;
 const n=points.length,t0=points[0].t,mt=points.reduce((s,p)=>s+(p.t-t0)/1000,0)/n,mv=points.reduce((s,p)=>s+p.v,0)/n;
 let cov=0,variance=0;
 for(const p of points){const dt=(p.t-t0)/1000-mt;cov+=dt*(p.v-mv);variance+=dt*dt;}
 return variance>0?cov/variance:null;
}
function sensorInstrumentTraces(list,rotation){
 const get=k=>toolSensor(list,k),scalar=k=>{const s=get(k);return finite(s?.values?.[0])?s.values[0]:null;},mag=k=>magnitude(get(k)||{}),v=k=>vector(get(k))||[null,null,null];
 const gravity=get("gravity")||get("accelerometer"),rotationSensor=get("rotation_vector")||get("game_rotation_vector")||get("geomagnetic_rotation_vector"),field=get("magnetic_field"),pressure=get("pressure"),linear=get("linear_acceleration"),accel=get("accelerometer"),gyro=get("gyroscope"),raw=get("gyroscope_uncalibrated"),step=get("step_counter");
 const same=(source,n)=>Array.from({length:n},()=>[source]);
 let specs=[];
 if(tool==="compass"){const c=compassMeasurement(list,rotation),q=get("rotation_vector")||get("geomagnetic_rotation_vector");specs=[["Heading","°",["Magnetic"],[c?.heading],{sources:[q?[q]:[gravity,field]],bounds:[0,360],wrapAngle:true}]];}
 else if(tool==="magnetic"){
  if(magneticMode==="ac")specs=[["AC field RMS","µT",["50 Hz","60 Hz"],[field?.ac50,field?.ac60],{sources:same(field,2),bounds:[0,5],maxAge:500}]];
  else{
   const m=mag("magnetic_field"),strength=["Field strength","µT",["Magnitude"],[m],{sources:same(field,1),bounds:[0,100]}],change=["Field change","µT",["Δ"],[finite(m)&&finite(toolReference)?m-toolReference:null],{sources:same(field,1),bounds:[-20,20]}],axes=["Phone field axes","µT",["X","Y","Z"],v("magnetic_field"),{sources:same(field,3)}];
   specs=magneticMode==="finder"?[change,strength,axes]:[strength,axes];
  }
 }
 else if(tool==="level"){const l=levelMeasurement(vector(gravity),rotation);if(compareMode){const slope=signedSlope(vector(gravity),compareAxis||screenTop(rotation));specs=[["Slope difference","°",["Relative"],[finite(slope)&&finite(compareReference)?slope-compareReference:null],{sources:same(gravity,1),bounds:[-5,5]}]];}else specs=[["Tilt","°",["Side","Forward","Total"],[l?.side,l?.forward,l?.tilt],{sources:same(gravity,3),bounds:[-10,10]}]];}
 else if(tool==="orientation"){const a=rotationSensor?rotationAngles(rotationSensor):null;specs=[["Orientation","°",["Azimuth / yaw","Pitch","Roll"],a||[null,null,null],{sources:same(rotationSensor,3),bounds:[-180,360],wrapAngle:true}]];}
 else if(tool==="altitude"){const p=scalar("pressure"),a=pressureAltitude(p);specs=[["Elevation change","m",["Relative"],[finite(a)&&finite(toolReference)?a-toolReference:null],{sources:same(pressure,1),bounds:[-2,2],relative:true}],["Pressure","hPa",["Pressure"],[p],{sources:same(pressure,1)}],["Vertical speed","m/s",["Estimate"],[toolPeaks.vertical],{sources:same(pressure,1)}]];}
 else if(tool==="motion"){
  if(motionMode==="rotation"){const r=mag("gyroscope"),u=mag("gyroscope_uncalibrated");specs=[["Angular velocity","°/s",["Calibrated","Uncalibrated"],[finite(r)?r*180/Math.PI:null,finite(u)?u*180/Math.PI:null],{sources:[[gyro],[raw]]}]];}
  else{const a=mag("accelerometer");specs=[["G-force","g",["Total"],[finite(a)?a/9.80665:null],{sources:same(accel,1)}],["Linear acceleration","m/s²",["X","Y","Z"],v("linear_acceleration"),{sources:same(linear,3)}]];}
 }
 else if(tool==="vibration"){specs=[["Vibration","m/s²",["RMS","Peak"],[linear?.rms,linear?.peak],{sources:same(linear,2),bounds:[0,2],maxAge:1000}],["Acceleration axes","m/s²",["X","Y","Z"],v("linear_acceleration"),{sources:same(linear,3)}]];}
 else if(tool==="environment"){
  const k=environmentKeys[environmentMode],source=get(k),spec={light:["Light","lx","Illuminance"],proximity:["Proximity","cm","Distance"],temperature:["Air temperature","°C","Temperature"],humidity:["Humidity","%","Relative"]}[environmentMode];
  specs=[[spec[0],spec[1],[spec[2]],[scalar(k)],{sources:same(source,1),...(environmentMode==="humidity"?{bounds:[0,100]}:{})}]];
 }
 else if(tool==="activity"){const count=scalar("step_counter");specs=[["Session steps","steps",["Steps"],[finite(count)?sessionSteps:null],{sources:same(step,1),bounds:[0,10],stepped:true,gap:20000,maxAge:Infinity}],["Cadence","steps/min",["Estimate"],[toolPeaks.cadence],{sources:same(step,1)}]];}
 if(specs.length)traceInstrument(specs);
}
function privateInstrumentTraces(data){
 const same=(source,n)=>Array.from({length:n},()=>[source]);
 if(tool==="gps"){
  const valid=data.state==="Fix",speed=valid&&finite(data.speed)?data.speed*3.6:null,fix=valid?data:null;
  const sky=finite(data.skySampleMs)?{sampleMs:data.skySampleMs,ageMs:data.skyAgeMs,type:"sky",state:"Reading"}:null;
  traceInstrument([["Speed","km/h",["Speed"],[speed],{sources:same(fix,1),gap:2500}],["Altitude","m",["Ellipsoid height"],[valid?data.altitude:null],{sources:same(fix,1),gap:2500}],["Position uncertainty","m",["Horizontal","Vertical"],[valid?data.accuracy:null,valid?data.verticalAccuracy:null],{sources:same(fix,2),gap:2500}],["Satellites","count",["Visible","Used"],[data.satellites,data.used],{sources:same(sky,2),gap:2500}]]);
 }else if(tool==="sound"||tool==="spectrum"){
  const specs=[["Sound amplitude","dBFS",["RMS","Peak"],[data.rmsDbfs,data.peakDbfs],{sources:same(data,2),bounds:[-120,0]}]];
  if(tool==="spectrum")specs.push(["Spectral peak","Hz",["Strongest bin"],[data.peakHz],{sources:same(data,1)}]);
  if(tool==="sound"&&finite(toolCalibration))specs.push(["Estimated SPL","dB SPL",["Estimate"],[!data.clipped&&toolCalibrationSource===data.source&&finite(data.rmsDbfs)?data.rmsDbfs+toolCalibration:null],{sources:same(data,1)}]);
  traceInstrument(specs);
 }
}
function satelliteGraphic(list){
 if(!Array.isArray(list))list=[];
 const cam=stageCamera,r=86,project=v=>cam.project(v,160,119,r),nodes=[];
 const pos=(az,el)=>[Math.sin(az)*Math.cos(el),Math.cos(az)*Math.cos(el),Math.sin(el)];
 const curve=points=>{
  for(const visible of [false,true]){let d="";for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if((InstrumentGeometry.dot(a.map((x,j)=>x+b[j]),cam.eye)>0)!==visible)continue;d+="M"+project(a).join(" ")+"L"+project(b).join(" ");}nodes.push(svgNode("path",{d,class:visible?"instrument-case":"instrument-rear"}));}
 };
 for(const e of [0,30,60])curve(Array.from({length:97},(_,i)=>pos(i*Math.PI/48,e*Math.PI/180)));
 for(let a=0;a<8;a++)curve(Array.from({length:25},(_,i)=>pos(a*Math.PI/4,i*Math.PI/48)));
 for(const [a,label] of [[0,"N"],[90,cardinal(90)],[180,"S"],[270,cardinal(270)]]){const p=project(pos(a*Math.PI/180,0));nodes.push(gText(160+(p[0]-160)*1.13,119+(p[1]-119)*1.13+3,label));}
 for(const p of list){if(!finite(p.azimuth)||!finite(p.elevation)||p.elevation<0||p.elevation>90)continue;const v=pos(p.azimuth*Math.PI/180,p.elevation*Math.PI/180),xy=project(v);nodes.push(svgNode("circle",{cx:xy[0],cy:xy[1],r:p.used?4:2.8,class:p.used?"instrument-accent":"instrument-line",...(InstrumentGeometry.dot(v,cam.eye)<0?{"stroke-dasharray":"2 2"}:{})}));}
 graphic(nodes,mText("GNSS sky hemisphere"));
}
function spectrumGraphic(bands){
 if(!Array.isArray(bands)||bands.length!==72||!bands.every(finite))bands=[];
 const x=i=>35+i*279/72,y=v=>174-Math.max(0,Math.min(1,(v+100)/100))*152,nodes=[];
 for(const db of [0,-25,-50,-75,-100])nodes.push(gLine(35,y(db),314,y(db)),gText(17,y(db)+3,String(db)));
 for(const f of [31.25,125,500,2000,8000]){const pos=x(Math.log(f/31.25)/Math.log(256)*72);nodes.push(gLine(pos,22,pos,174),gText(Math.max(38,Math.min(302,pos)),191,f>=1000?(f/1000)+"k":rounded(f,0)));}
 const peak=bands.length?Math.max(...bands):null;for(let i=0;i<bands.length;i++)nodes.push(gLine(x(i+.5),174,x(i+.5),y(bands[i]),bands[i]===peak&&i===bands.indexOf(peak)));
 nodes.push(gText(160,207,readingText("Hz · logarithmic")));
 graphic(nodes,readingText(bands.length?"Live spectrum amplitude dBFS versus frequency":"Spectrum axes; waiting for audio"));
}
// A paired orientation must be fresh and close to the magnetic sample.
 // Game rotation is independent of the magnetometer. Its yaw origin is
 // aligned once to the absolute sensor, not continuously re-zeroed.
function fieldPose(list,field){
 const G=InstrumentGeometry;
 const fresh=s=>s&&finite(s.ageMs)&&s.ageMs>=0&&s.ageMs<=500;
 const paired=(a,b)=>fresh(a)&&fresh(b)&&Math.abs(finite(a.sampleMs)&&finite(b.sampleMs)?a.sampleMs-b.sampleMs:a.ageMs-b.ageMs)<=150;
 const absolute=toolSensor(list,"rotation_vector")||toolSensor(list,"geomagnetic_rotation_vector"),game=toolSensor(list,"game_rotation_vector");
 const aq=paired(field,absolute)&&!(finite(absolute.accuracy)&&absolute.accuracy<2)?quaternion(absolute):null;
 const gq=paired(field,game)?quaternion(game):null;
 if(gq){
  if(!magneticAnchor&&aq&&paired(absolute,game))magneticAnchor=G.magneticYawAnchor(aq,gq);
  if(magneticAnchor)return {q:G.multiplyQuaternion(magneticAnchor,gq),frame:"world"};
  return {q:gq,frame:"local"};
 }
 // Do not jump to a magnetic heading after the independent reference
 // has been established: a missing/stale game sample means phone axes.
 if(!magneticAnchor&&aq)return {q:aq,frame:"world"};
 return {q:null,frame:"phone"};
}
function fieldGraphic(v,pose=null){
 const magnetic=tool==="magnetic",frame=pose?.frame||"phone",q=pose?.q;
 const G=InstrumentGeometry,limit=magnetic?G.fieldScale(v):1;
 const screen=p=>{const [x,y,z]=p;return [[x,y,z],[y,-x,z],[-x,-y,z],[-y,x,z]][toolRotation]||p;};
 const inverse=q?[-q[0],-q[1],-q[2],q[3]]:null;
 // The whole reference sphere is seen through the fixed display plane.
 // Never apply the device pose to the handset silhouette.
 const worldToView=p=>magnetic?screen(inverse?G.rotate(inverse,p):p):p;
 const field=magnetic&&v?screen(v):v,n=unitVector(field);
 const cam=magnetic?G.camera([0,0,1]):G.camera([.36,.52,.78]);
 const project=p=>cam.project(p,160,magnetic?119:105,magnetic?98:84),center=project([0,0,0]),nodes=[];
 const curves=[];
 for(const axis of [0,1,2])curves.push(Array.from({length:97},(_,i)=>{const a=i*2*Math.PI/96,p=[0,0,0];p[(axis+1)%3]=Math.cos(a);p[(axis+2)%3]=Math.sin(a);return worldToView(p);}));
 for(const visible of [false,true])for(const curve of curves){
  let d="";for(let i=1;i<curve.length;i++){const a=curve[i-1],b=curve[i];if((InstrumentGeometry.dot(a.map((x,j)=>x+b[j]),cam.eye)>0)!==visible)continue;d+="M"+project(a).join(" ")+"L"+project(b).join(" ");}
  nodes.push(svgNode("path",{d,class:visible?"instrument-case":"instrument-rear",...(magnetic?{"data-field-grid":""}:{})}));
 }
 const labels=frame==="world"?["E","N",mText("Up")]:frame==="local"?["X","Y",mText("Up")]:["X","Y","Z"];
 for(const [i,p] of [[1,0,0],[0,1,0],[0,0,1]].entries()){
  const point=worldToView(p),a=project(point.map(x=>-x)),b=project(point);
  const axis=G.line(center,b,"instrument-line");if(magnetic)axis.dataset.fieldAxis=labels[i];
  const dx=b[0]-center[0],dy=b[1]-center[1],length=Math.hypot(dx,dy),off=length>1e-5?12/length:0;
  // A pole viewed head-on has no unique screen direction. Place
  // its label to the side and mark the depth instead of inventing one.
  const axial=magnetic&&length<8;
  const label=axial?labels[i]+(point[2]>0?" ⊙":" ⊗"):labels[i];
  const positive=axial?gText(160+54,119+3,label):gText(b[0]+dx*off,b[1]+dy*off+3,label);
  nodes.push(G.line(a,center,"instrument-rear"),axis,positive);
  if(magnetic&&i===2&&q){
   positive.dataset.fieldPole="up";
   const down=axial?gText(160-54,119+3,mText("Down")+(point[2]>0?" ⊗":" ⊙")):gText(a[0]-dx*off,a[1]-dy*off+3,mText("Down"));
   down.dataset.fieldPole="down";nodes.push(down);
  }
 }
 let handset=null;
 if(magnetic){
  const outline=gCircle(...center,98);outline.dataset.fieldGrid="";nodes.push(outline);
  // Flat front elevation; the screen, earpiece and body are static
  // even when display rotation or sensor orientation changes.
  handset=svgNode("g",{"data-field-phone":"","aria-hidden":"true"});
  handset.append(svgNode("rect",{x:140,y:80,width:40,height:78,rx:4,class:"instrument-case"}),
   svgNode("rect",{x:144,y:87,width:32,height:65,rx:2,class:"instrument-line"}),
   G.line([156,84],[164,84],"instrument-line"));

 }
 const arrowNodes=[],reading=magnetic?G.fieldDisplay(field,limit,98):null;
 if(n){
  const end=magnetic?center.map((x,i)=>x+reading.offset[i]):project(n);
  const shaft=G.line(center,end,"instrument-accent");shaft.dataset.fieldVector="";
  if(magnetic){shaft.dataset.fieldLength=String(reading.length);shaft.dataset.fieldInclination=String(reading.inclination);}
  arrowNodes.push(shaft);
  const dx=end[0]-center[0],dy=end[1]-center[1],len=Math.hypot(dx,dy),head=Math.min(8,len*.35);
  if(len>1e-6){
   const x=dx/len,y=dy/len,arrow=G.path([[end[0]-head*x-head*.5*y,end[1]-head*y+head*.5*x],end,[end[0]-head*x+head*.5*y,end[1]-head*y-head*.5*x]],"instrument-accent");
   if(magnetic)arrow.dataset.fieldTip="";arrowNodes.push(arrow);
  }else if(magnetic){
   // No azimuth for a vector directed through the display. Circle
   // radius retains exactly the same strength scale; dot/cross gives
   // its signed depth. There is deliberately no artificial arrow.
   shaft.setAttribute("visibility","hidden");
   const ring=gCircle(...center,reading.length,true);ring.dataset.fieldAxialRing="";arrowNodes.push(ring);
   const toward=!reading.behind,mark=gCircle(...center,4.5,true);mark.dataset.fieldDepth=toward?"toward":"away";arrowNodes.push(mark);
   if(toward)arrowNodes.push(svgNode("circle",{cx:center[0],cy:center[1],r:1.6,class:"field-depth-dot"}));
   else arrowNodes.push(G.line([center[0]-2.5,center[1]-2.5],[center[0]+2.5,center[1]+2.5],"instrument-accent"),G.line([center[0]-2.5,center[1]+2.5],[center[0]+2.5,center[1]-2.5],"instrument-accent"));
  }else arrowNodes.push(gCircle(...end,2.4,true));
 }
 if(magnetic&&arrowNodes.length){
  // Viewer depth, not the sign of a raw sensor axis. Draw the back
  // arrow before the handset and distinguish it even on monochrome.
  const behind=reading.behind,group=svgNode("g",{"data-field-arrow-depth":behind?"behind":"front"});
  group.append(...arrowNodes);
  if(behind){nodes.push(group);if(handset)nodes.push(handset);}
  else{if(handset)nodes.push(handset);nodes.push(group);}
 }else{if(handset)nodes.push(handset);nodes.push(...arrowNodes);}
 if(!reading?.axial)nodes.push(gCircle(...center,2));
 const frameLabel=frame==="world"?"Magnetic reference":frame==="local"?"Local reference":"Phone axes";
 if(magnetic)nodes.push(gText(160,239,mNumber(String(limit))+" µT · "+mText(frameLabel)));
 graphic(nodes,magnetic?mText(frameLabel):"Acceleration direction relative to phone axes");
 if(magnetic){const svg=$("instrument-graphic");svg.setAttribute("viewBox","0 0 320 248");svg.dataset.fieldScale=String(limit);svg.dataset.fieldFrame=frame;svg.dataset.fieldView="handheld";svg.dataset.fieldPose=q?"tracked":"relative";}
}
// A phone-relative, fixed oblique view keeps all three axes visible even
// on a flat phone. These are vectors in sensor space, not device attitude.
function motionFrame(cam,project,extent=1){
 const nodes=[],center=project([0,0,0]);
 for(let i=0;i<3;i++){
  const p=[0,0,0];p[i]=extent;
  const a=project(p.map(x=>-x)),b=project(p);
  nodes.push(InstrumentGeometry.line(a,center,"instrument-rear"),InstrumentGeometry.line(center,b,"instrument-line"),gText(b[0],b[1]-6,["X","Y","Z"][i]));
 }
 return nodes;
}
function rotationGraphic(v){
 const cam=InstrumentGeometry.camera([.42,.54,.73]),project=p=>cam.project(p,160,103,84),nodes=[];
 for(const front of [false,true])for(let axis=0;axis<3;axis++){
  let d="";
  for(let i=0;i<96;i++){
   const point=a=>{const p=[0,0,0];p[(axis+1)%3]=Math.cos(a);p[(axis+2)%3]=Math.sin(a);return p;};
   const a=point(i*2*Math.PI/96),b=point((i+1)*2*Math.PI/96);
   if((dot(a.map((x,j)=>x+b[j]),cam.eye)>=0)!==front)continue;
   d+="M"+project(a).join(" ")+"L"+project(b).join(" ");
  }
  nodes.push(svgNode("path",{d,class:front?"instrument-case":"instrument-rear"}));
 }
 nodes.push(gCircle(160,103,84),...motionFrame(cam,project,1.14));
 const rotation=InstrumentGeometry.angularArc(v);
 if(rotation?.axis){
  const axis=rotation.axis,p=project(axis.map(x=>x*1.08)),q=project(axis.map(x=>-x*1.08));
  const line=InstrumentGeometry.line(q,p,"instrument-accent");line.dataset.rotationAxis="";nodes.push(line);
  const arc=rotation.points.map(v=>project(v.map(x=>x*.76)));
  const path=InstrumentGeometry.path(arc,"instrument-accent");path.dataset.rotationArc="";nodes.push(path);
  const end=arc.at(-1),prev=arc.at(-2),dx=end[0]-prev[0],dy=end[1]-prev[1],len=Math.hypot(dx,dy);
  if(len>1e-4){
   const ux=dx/len,uy=dy/len,head=Math.min(7,arc.reduce((sum,p,i)=>i?sum+Math.hypot(p[0]-arc[i-1][0],p[1]-arc[i-1][1]):0)*.35);
   nodes.push(InstrumentGeometry.path([[end[0]-head*ux-head*.55*uy,end[1]-head*uy+head*.55*ux],end,[end[0]-head*ux+head*.55*uy,end[1]-head*uy-head*.55*ux]],"instrument-accent"));
  }
  nodes.push(gCircle(...p,2.4,true));
 }
 nodes.push(gCircle(160,103,2),gText(160,202,mNumber(String(rotation?.limit||360))+" °/s / 360°"));
 graphic(nodes,"Rotation speed");
 $("instrument-graphic").dataset.motionGeometry="rotation";
}
function vibrationGraphic(sensor){
 const cam=InstrumentGeometry.camera([.42,.54,.73]),project=p=>cam.project(p,160,100,58),nodes=[];
 const points=Array.isArray(sensor?.vibrationWindow)?sensor.vibrationWindow.slice(-128).filter(p=>Array.isArray(p)&&p.length===3&&p.every(finite)):[];
 const latest=vector(sensor);
 const limit=InstrumentGeometry.vibrationScale([...points,...(latest?[latest]:[])],sensor?.peak);
 for(const front of [false,true])for(let axis=0;axis<3;axis++)for(const a of [-1,1])for(const b of [-1,1]){
  const p=[0,0,0],q=[0,0,0];p[axis]=-1;q[axis]=1;p[(axis+1)%3]=q[(axis+1)%3]=a;p[(axis+2)%3]=q[(axis+2)%3]=b;
  if((dot(p.map((x,j)=>x+q[j]),cam.eye)>=0)!==front)continue;
  nodes.push(InstrumentGeometry.line(project(p),project(q),front?"instrument-case":"instrument-rear"));
 }
 nodes.push(...motionFrame(cam,project,1.18),gCircle(160,100,2));
 const sampleProject=p=>project(p.map(x=>x/limit));
 if(points.length>1){
  const path=InstrumentGeometry.path(points.map(sampleProject),"instrument-accent");path.dataset.vibrationTrace="";nodes.push(path);
 }
 if(latest){
  const end=sampleProject(latest);nodes.push(InstrumentGeometry.line([160,100],end,"instrument-line"),gCircle(...end,3,true));
 }
 nodes.push(gText(160,202,"±"+mNumber(rounded(limit,2))+" m/s²"));
 graphic(nodes,"Vibration RMS");
 $("instrument-graphic").dataset.motionGeometry="vibration";
}
function motionGraphic(v,value,label){
 if(label==="Rotation speed"){rotationGraphic(v);return;}
 fieldGraphic(v);
 $("instrument-graphic").setAttribute("aria-label",mText(label)+" · X / Y / Z");
}
function syncMagneticTabs(mode){
 const tabs=$("magnetic-modes");tabs.hidden=!mode;
 if(!mode)return;
 const parent=mode==="locate"?$("dipole-view"):$("instrument-view"),target=parent.querySelector(".section-title").nextElementSibling;
 if(target!==tabs)parent.insertBefore(tabs,target);
 if(!tabs.syncCarousel)tabs.syncCarousel=toolCarousel(tabs,[...tabs.querySelectorAll("[data-magnetic-mode]")],mode);
 else tabs.syncCarousel(mode);
}
function finderGraphic(delta){
 // Signed logarithmic scale with honest labeled ticks. All marks lie on
 // the same projected face; the unit is kept outside the 3D housing.
 const G=InstrumentGeometry,limit=finite(delta)?G.fieldScale([delta,0,0]):100;
 const pos=v=>118*Math.sign(v)*Math.log1p(Math.abs(v)/5)/Math.log1p(limit/5);
 const nodes=G.rectangle(stageCamera,160,103,278,98,15),face=nodes.at(-1);
 face.append(svgNode("rect",{x:-130,y:-40,width:260,height:80,rx:6,class:"level-beam-inner"}),G.line([-118,0],[118,0]));
 for(const v of [-limit,-10,0,10,limit]){
  const x=pos(v);face.append(G.line([x,-6],[x,6],"instrument-line"),gText(x,26,v>0?"+"+v:String(v)));
 }
 if(finite(delta)){
  const x=pos(delta);
  face.append(svgNode("rect",{x:Math.min(0,x),y:-9,width:Math.max(.5,Math.abs(x)),height:18,rx:2,class:"magnetic-fill"}),gCircle(x,0,3,true));
 }
 nodes.push(gText(160,182,"µT Δ"));
 graphic(nodes,mText("Relative magnetic field"));
}
function magneticACGraphic(field){
 // Fixed logarithmic axis from zero to 100 µT, no invented reading.
 const nodes=[gLine(54,168,292,168),gText(105,193,"50 Hz"),gText(235,193,"60 Hz")];
 for(const value of [0,.1,1,10,100]){
  const y=168-140*Math.log1p(value*10)/Math.log(1001);
  nodes.push(svgNode("line",{x1:54,y1:y,x2:292,y2:y,class:"ping-grid"}),gText(27,y+4,mNumber(String(value))));
 }
 for(const [i,v] of [field?.ac50,field?.ac60].entries()){
  if(!finite(v)){nodes.push(gText(i?235:105,98,"—"));continue;}
  const h=140*Math.min(1,Math.log1p(Math.max(0,v)*10)/Math.log(1001));
  nodes.push(svgNode("rect",{x:(i?235:105)-25,y:168-h,width:50,height:h,rx:2,class:"magnetic-fill"}));
 }
 nodes.push(gText(27,14,"µT"));
 graphic(nodes,mText("AC magnetic field at 50 and 60 Hz"));
}
function setupInstruments(){
 const list=$("instrument-list");if(!list)return;
 for(const [id,group,icon,hint] of catalog){
  const b=document.createElement("button"),label=document.createElement("span"),title=document.createElement("strong"),small=document.createElement("small");
  const name=group?toolkitTitle(group):tr(instruments[id].title);
  b.type="button";b.dataset.tool=id;if(group)b.dataset.toolkit=group;b.setAttribute("aria-label",name);title.textContent=name;small.textContent=tr(hint);label.append(title,small);
  b.append(instrumentIcon(icon),label,AppIcons.svg("chevron-right"));b.addEventListener("click",()=>chooseTool(id));list.append(b);
 }
 $("instrument-details").addEventListener("toggle",()=>{if($("instrument-details").open)drawInstrumentTraces(tracePausedAt??performance.now(),true);});
 $("instrument-back").onclick=closeTool;
 $("instrument-reset").onclick=resetMeasurement;
 $("instrument-toggle").onclick=()=>{if(toolActive){toolWanted=false;stopTool();}else{toolPermissionPending=false;startTool();}};
 $("level-reference").onclick=()=>{
  if(tool!=="level"||!toolActive||!compareMode)return;
  // New reference captures the current screen-top physical edge.
  compareCaptureAxis=screenTop(toolRotation);comparePending=true;compareWindow=[];compareLast=null;resetInstrumentGraphs();toolMessage("Hold steady");toolDisplay("");compareGraphic(null);syncCompare();
 };
 $("level-clear").onclick=()=>{
  if(tool!=="level"||!compareMode)return;
  compareReference=null;compareAxis=null;resetCompareWindow();resetInstrumentGraphs();
  toolDisplay("");compareGraphic(null);syncCompare();
  if(toolActive)toolMessage("Set reference");else toolMessage("Paused · no reading");
 };
 $("instrument-zero").onclick=()=>{
  if(!toolActive||!toolSnapshot)return;
  if(tool==="sound"){toolCalibration=null;toolCalibrationSource=null;toolSoundSamples=[];resetInstrumentGraphs();updatePrivateTool(toolSnapshot);return;}
  if(!Array.isArray(toolSnapshot))return;
  const list=toolSnapshot,get=k=>toolSensor(list,k);
  if(tool==="magnetic"){if(magneticMode!=="finder")return;const reference=magnitude(get("magnetic_field")||{});if(!finite(reference))return;toolReference=reference;}
  if(tool==="altitude")toolReference=pressureAltitude(get("pressure")?.values?.[0]);
  resetInstrumentGraphs();
  if(tool==="motion")toolPeaks={};
  if(tool==="activity"){sessionSteps=0;lastStepCounter=get("step_counter")?.values?.[0]??null;}
  updateToolSensors(list,toolRotation);
 };
 $("instrument-calibrate").onclick=async()=>{
  if(tool!=="sound"||!toolActive||toolSoundSamples.length<4||toolSnapshot?.clipped)return;
  const token=toolToken,source=toolSnapshot.source,referenceRms=10*Math.log10(toolSoundSamples.reduce((a,v)=>a+10**(v/10),0)/toolSoundSamples.length);
  const answer=await AppUI.ask("Enter the reference sound pressure level (dB SPL) measured by a calibrated meter in the same sound field.","",{title:"Sound calibration",maxLength:8,inputMode:"decimal"});
  if(answer===null||tool!=="sound"||token!==toolToken||!toolActive)return;
  if(source!==toolSnapshot?.source){toolMessage("Input changed; recalibrate");return;}
  const db=referenceNumber(answer);if(!finite(db)||db<0||db>150){toolMessage("Enter a reference from 0 to 150 dB SPL");return;}
  const old=instrumentTraces.get("Estimated SPL");if(old){old.wrap.remove();instrumentTraces.delete("Estimated SPL");}toolCalibration=db-referenceRms;toolCalibrationSource=source;if(toolSnapshot)updatePrivateTool(toolSnapshot);
 };
}

function setupSensorHelp(){
 setupReadingHelp();
 markHelp($("sensor-status"),"Sensor status","Sensors",()=>$("sensor-status").textContent);
 if(typeof ResizeObserver!=="undefined"){
  const resize=new ResizeObserver(()=>{
   if(!$("sensor-inspector").open||selectedSensor===null)return;
   const s=sensorEnabled?sensorRows.get(selectedSensor)?.s:scopeLastReading||sensorRows.get(selectedSensor)?.s;
   if(s)updateScope(s,false);
  });
  resize.observe($("sensor-chart"));
 }
 markHelp($("sensor-rate"),"sensor","Observed rate",()=>$("sensor-rate").textContent,()=>({body:italianMeasurement()?measurementHelpIT["Observed rate"]:sensorMetaHelp["Observed rate"]}));

 $("sensor-freeze").addEventListener("click",()=>{
  if(selectedSensor===null)return;
  sensorEnabled=!sensorEnabled;
  AppIcons.set($("sensor-freeze"),sensorEnabled?"pause":"play",sensorEnabled?"Pause sensor":"Resume sensor");
  window.PeaNative?.selectMonitorSensor?.(selectedSensor,sensorEnabled);
  if(sensorEnabled){
   const row=sensorRows.get(selectedSensor);
   if(row&&["step_counter","step_detector"].includes(sensorKey(row.s))&&!window.PeaNative?.monitorActivityAllowed?.())window.PeaNative?.requestMonitorActivity?.();
   scopeGap=true;scopeLast=null;scopeLastReading=null;sampleClockOffset=null;scopeFrozenAt=null;
   $("sensor-headline").textContent="";$("sensor-components").replaceChildren();$("sensor-device").textContent=tr("Waiting…");$("sensor-zero").hidden=true; $("sensor-rate").textContent=mText("Observed rate")+": —";
  }else{scopeFrozenAt=performance.now();scopeGap=true;$("sensor-zero").hidden=true;$("sensor-device").textContent=tr("Paused · last reading");$("sensor-rate").textContent=mText("Observed rate")+": —";const rateRow=[...$("sensor-specs").children].find(n=>n.dataset.key==="Observed rate");if(rateRow)rateRow.lastElementChild.textContent="—";}

 });
 $("sensor-zero").addEventListener("click",()=>{
  if(!sensorEnabled||sensorKey(scopeLastReading||{})!=="pressure")return;
  const reading=scopeLastReading;
  scopeReference=reading.values[0];scopeSamples=[];scopeBounds=null;scopeLast=null;scopeGap=true;updateScope(reading,true);
 });
 $("sensor-permission").addEventListener("click",()=>window.PeaNative?.requestMonitorActivity?.());
 $("sensor-inspector-permission").addEventListener("click",()=>window.PeaNative?.requestMonitorActivity?.());
 document.addEventListener("visibilitychange",()=>{stop();if(document.hidden){if($("monitor-help").open)$("monitor-help").close();suspendTool();}syncSensors();});
 window.addEventListener("pagehide",()=>{stop();sensorForeground=false;suspendTool();syncSensors(true);});
 window.addEventListener("pageshow",()=>{sensorForeground=true;syncSensors();});
 $("sensor-close").addEventListener("click",()=>$("sensor-inspector").close());
 $("sensor-inspector").addEventListener("close",()=>{if(!$("sensor-inspector").open){
  if(selectedSensor!==null&&sensorActive)window.PeaNative?.selectMonitorSensor?.(selectedSensor,false);
  for(const r of sensorRows.values()){r.s={...r.s,values:null,ageMs:null,observedHz:null,samples:0,state:"Open to measure"};r.value.textContent=sensorType(r.s)?.[1]||["Continuous","On change","One-shot","Event"][r.s.mode]||"Open";r.age.textContent="";r.age.hidden=true;}
  selectedSensor=null;scopeSamples=[];scopeLast=null;scopeBounds=null;scopeReference=null;scopeLastReading=null;scopeFrozenAt=null;scopeGap=false;sampleClockOffset=null;sensorEnabled=true;
  $("sensor-chart").replaceChildren();$("sensor-components").replaceChildren();$("sensor-specs").replaceChildren();$("sensor-headline").textContent="";$("sensor-device").textContent="";$("sensor-rate").textContent="";$("sensor-rate").hidden=true;
 }});
 for(const a of document.querySelectorAll("#instrument-nav [data-panel]")){
  a.onclick=()=>selectPanel(a.dataset.panel);
  AppUI.explain(a,a.dataset.panel==="sensors-section"?"Sensors":"Tools",a.dataset.panel==="sensors-section"?"Browse the sensors exposed by this device.":"Choose a measurement or communication tool.");
 }
 AppUI.lightDismiss($("monitor-help"));

 window.peaAppBack=()=>{if(panel==="instruments-section"&&tool){closeTool();return true;}if(panel==="instruments-section")return false;selectPanel("instruments-section");return true;};
 selectPanel("instruments-section",false);
}
setupInstruments();setupSensorHelp();
// Disabled actions still expose help without becoming activatable.
function toolExplain(b,title,body){
 if(!b)return;
 AppUI.explain(b,title,body);
 const wrap=document.createElement("span");wrap.className="tool-help-target";b.before(wrap);wrap.append(b);
 AppUI.explain(wrap,title,body);
 const sync=()=>{if(b.disabled&&!b.hidden){wrap.tabIndex=0;wrap.setAttribute("role","button");wrap.setAttribute("aria-disabled","true");wrap.setAttribute("aria-label",b.getAttribute("aria-label")||tr(title));}
 else{wrap.removeAttribute("tabindex");wrap.removeAttribute("role");wrap.removeAttribute("aria-disabled");wrap.removeAttribute("aria-label");}};
 new MutationObserver(sync).observe(b,{attributes:true,attributeFilter:["disabled","hidden","aria-label"]});sync();
}
const toolHelp={
 "instrument-toggle":["Measurement","Start or pause live measurement. Pausing retains the last valid reading."],
 "instrument-zero":["Zero","Set the current reading as reference, or clear the current calibration as applicable."],
 "instrument-reset":["Reset measurement","Clear the current session readings and reference; resume if already measuring."],
 "instrument-calibrate":["Calibrate sound level","Enter the reference measured by a calibrated sound level meter."],
 "level-reference":["Set reference","Hold steady to capture the slope reference."],
 "level-clear":["Clear reference","Remove the stored comparison reference for this session."],
 "sensor-freeze":["Sensor measurement","Pause or resume the selected sensor."],
 "sensor-zero":["Zero","Use current pressure as the relative baseline."],
 "sensor-permission":["Allow step readings","Request access to physical activity readings."],
 "sensor-inspector-permission":["Allow physical activity","Request access to physical activity readings."],
 "heart-start":["Start","Begin the configured measurement."],"heart-stop":["Stop","Stop the current capture."],
 "heart-export":["Export result","Export the current result and raw samples only if retained."],
 "dipole-start":["Start","Begin collecting camera-referenced magnetic samples."],"dipole-stop":["Stop","Stop the current scan."],
 "dipole-marker":["Save marker","Save the printable reference marker."],"dipole-fit":["Fit source","Estimate a magnetic source from the collected observations."],
 "morse-start":["Start","Start sending or receiving Morse using the selected medium."],"morse-stop":["Stop","Stop the current Morse session."],
 "mesh-pair":["Touch devices","Open the contact verification options."],"mesh-new-group":["New private room","Choose trusted contacts for a private room."],
 "mesh-notifications":["Notifications","Manage notifications for the active communication session."],
 "mesh-details":["Room details","Inspect the room audience and membership."],"mesh-room-invite":["Add member","Invite a trusted contact to the current room."],
 "mesh-stop":["Stop","End the communication session."],"mesh-generate":["Join Everyone","Start a local Bluetooth communication session."],
 "mesh-filter-prev":["Previous mode","Select the previous room filter."],"mesh-filter-next":["Next mode","Select the next room filter."],
 "mesh-attach":["Attach","Choose an attachment for the message."],"mesh-send":["Send","Send the composed message to the selected room."]
};
for(const [id,[title,body]] of Object.entries(toolHelp)){if(["level-reference","level-clear","dipole-fit","instrument-calibrate","heart-start","heart-export","morse-start"].includes(id))toolExplain($(id),title,body);else AppUI.explain($(id),title,body);}
for(const id of ["instrument-back","heart-back","dipole-back","morse-back","mesh-back","communicator-back","sensor-close"])AppUI.explain($(id),"Back","Return to the preceding view.");

// Points retains its existing route and storage. Switching from it selects
// the requested Navigation mode directly.
if(typeof location!=="undefined"){const mode=new URLSearchParams(location.search).get("view");if(mode==="compass"||mode==="gps"){history.replaceState(null,"","/instruments/");chooseTool(mode);}}
