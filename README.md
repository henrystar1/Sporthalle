# Sporthalle Sandbox

3D-First-Person-Sporthalle im Browser (Three.js + cannon-es). Läuft komplett offline, alle Texturen und Sounds werden prozedural erzeugt.

## Starten
Die Dateien nutzen ES-Module und müssen über einen kleinen Webserver geladen werden (nicht per Doppelklick auf index.html):

- Windows: `start.bat` doppelklicken, dann http://localhost:8000 öffnen
- sonst: `python3 -m http.server 8000` im Projektordner
- iPad: Server am PC starten und `http://<PC-IP>:8000` öffnen, oder den Ordner auf GitHub Pages legen

## Steuerung
| PC | |
|---|---|
| WASD / Shift | Gehen / Laufen |
| Leertaste | Springen (auf Matten federnd, gehalten = höher) |
| Linksklick (halten) | Greifen und Ziehen, Tor öffnen/schließen, Ball aufnehmen |
| R / Mausrad | gehaltenes Objekt drehen |
| Rechtsklick halten | Ball: zielen und aufladen, loslassen = werfen |
| Klick auf Bodenläufer | aus- bzw. aufrollen |
| 1 2 3 4 (F) | Rolle, Rad, Handstand, Salto (nur auf Matte/Läufer) |
| G / E | loslassen / Tor betätigen |

iPad: linker Daumen = Joystick, rechte Seite wischen = umsehen, Symbole unten rechts erscheinen nur bei Bedarf.

## Aufbau
```
index.html            Einstieg, HUD, Touch-Oberfläche
js/config.js          Maße (Halle 40x20 m Spielfeld, Decke 8,5 m), Spielerwerte
js/textures.js        Prozedurale Texturen: Boden mit Linien (Handball, Volleyball, Basketball, Badminton), Wände, Matten, Bälle
js/phys-defs.js       Physik (cannon-es): Materialien, Körper, Lenkrollen-Modell der Wagen
js/hall.js            Halle, Oberlichter, Beleuchtung, Geräteräume, Sektionaltore
js/look.js            Optik: Fenster, Sonne, Bodenspiegelung, LED-Band, Anzeigetafel, Kontaktschatten
js/equipment.js       Matten, Mattenwagen, Ballwagen, Bälle, Bodenläufer, Sprungkasten, Tore + Bestückung
js/gear.js            Weitere Sportgeräte, Einlagerung in den Geräteräumen, Ruhezustand
js/avatar.js          Sichtbarer Körper mit Zwei-Knochen-IK für Arme und Beine
js/human.js           Lädt die Figuren (assets/human.bin) – Körper, Kleidung, Haare, Skelett
js/motion.js          Turnbewegungen als Schlüsselbilder mit festen Bodenkontakten
js/player.js          Bewegung, federnde Matten, Turnübungen, Kamera-Rig
js/interaction.js     Greifen/Ziehen, Drehen, Ballwurf mit Flugbahn, Ausrollen
js/input.js           Tastatur/Maus und Touch
js/audio.js           Prozedurale 3D-Sounds
vendor/               three.js 0.187 und cannon-es (lokal eingebunden)
tests/                Physik- und Browsertests (node tests/cart.test.mjs)
```

## Erweiterung (Dezember 2026)

**Grafik:** Startbildschirm → Niedrig / Mittel / Hoch (wird gespeichert, lädt neu). Niedrig: keine Schatten, 1 Garagenlicht, Pixelratio 1.

**Neue Geräte**
- **Pfosten** (Garage B) in die Bodenhülsen stellen (Volleyball: 4 Hülsen an der Mittellinie; Reck: je 7 Hülsen links/rechts im Abstand 2,4 m). Zum Herausnehmen einfach greifen.
- **Reckstange** zwischen zwei Pfosten loslassen → rastet auf gerundeter Höhe (1,0–2,4 m) ein. Darunter springen (Leertaste) → hängen; W/S Klimmzug, A/D hangeln, Leertaste loslassen.
- **Volleyballnetz**: Netzrolle an einem Pfosten loslassen (einhängen), zum zweiten Pfosten (ca. 9,6 m) laufen, dort loslassen → Netz gespannt. Bälle prallen nur schwach ab, das Netz schwingt. Netz greifen = abhängen.
- **Basketballkörbe** an der Decke bei x = ±12,8 m; Treffer werden gezählt.
- **Kleine Kästen** (tragen, vor dem Körper) und **großer Kasten** (Kastenwagen mit Rollen). **X** lockert den großen Kasten in Einzelteile, **X** auf dem Kastenwagen zieht gestapelte Teile wieder fest. **Q** fixiert/löst (Kasten, Balken, Barren).
- **Torwagen** mit zwei Toren und **Seitenmattenwagen** mit zwei großen Matten: Teile abnehmen (greifen), zum Wagen zurück loslassen = einhängen.
- **Schwebebalken** (aufspringen), **Barren** (springen → Stütz, W/S schwingen), **Sprossenwand** (West‑Wand): Elemente greifen und aufschwenken, **E** = klettern.
- **Baumodus (B)**: gehaltene Teile rasten in 90°-Schritten ein – R Gier, T Kippen, V Rollen; beim Loslassen auf 5‑cm‑Raster.
- **Turnen**: Kamera wechselt in die Seitenansicht und kehrt danach zurück.

Touch: neue Kontext-Buttons (Bauen, Kippen, Rollen, Fixieren, Lockern, Klettern).

## Multiplayer & Minigames

**Start:** Im Startmenü Namen eingeben, dann *Lobby erstellen* (du bekommst einen 5-stelligen Code und einen Link) oder *Beitreten* (Code eingeben bzw. Link `?join=CODE` öffnen). Man kann auch erst allein aufbauen (Einzelspiel) und später mit **L** → *Lobby eröffnen* – die aufgebaute Halle wird an alle Beitretenden übertragen.

**Technik:** Peer-to-Peer über WebRTC (PeerJS). Der Host simuliert die gesamte Physik und alle Interaktionen (Greifen, Werfen, Türen, Bauteile), die Mitspieler laufen lokal und sehen die Welt als 20-Hz-Schnappschuss. Der Vermittlungsserver (PeerJS-Cloud) wird nur für den Verbindungsaufbau gebraucht; es gibt keinen TURN-Server – hinter sehr strengen NATs/Mobilfunknetzen kann die Verbindung scheitern. Für Tests mit eigenem Broker: `?peerhost=localhost&peerport=9000&peersecure=0`.

**Bedienung:** `L` Lobby-/Editor-Menü · `Z` Zonenecke am Fadenkreuz setzen (zwei Ecken = Rechteck) · `H` oder Linksklick Ball fangen (Ball muss kurz vor der Brust sein, Fenster 0,5 s). Bälle werden bei Treffern nur gewertet, solange sie geworfen und noch nicht auf dem Boden/der Wand aufgekommen sind.

**Minigame-Baukasten (nur Host):** Teams (Name/Farbe), Zonen (nur Team darf rein · Team darf nicht rein · Team eingesperrt · Gefängnis · Start · Markierung), Regeln *Wenn Ball trifft/gefangen wird → Aktionen* (ausscheiden, befreien (auch „n Teammitglieder“), Punkte, teleportieren, Team wechseln, Spiel beenden) mit Bedingungen an Team und Status von Getroffenem/Fänger und Werfer, Siegbedingung (letztes Team / Punkte, optional Zeitlimit).
Vorlagen (alle danach frei änderbar): **Völkerball** (zwei Hälften, die man im Spiel nicht verlassen kann, Gefängnisse hinter dem Gegner, Treffer → raus, Gefangener trifft → frei, Fangen → Werfer raus + ein Mitspieler frei), **Hühnerball** (zwei Hälften, man wirft sich ab; wer getroffen wird, geht auf die Bank im gegnerischen Feld und ist wieder frei, sobald er dort einen direkten Ball fängt), **Pantherball** (Völkerball + Mattenberg in der Mitte), **Leer**. Bausteine: Mattenberg, Bank, Bälle. Neu im Gerätelager: Turnbänke (begehbar, zu zweit tragbar) und mehr große Kästen.

## Bau-Editor, Hitboxen, 12 Spieler (Dezember 2026)
- **B** schaltet durch: normal → **Bau-Editor** → alter Baumodus (90°-Raster) → aus. Im Editor verschwindet die Person (auch bei den anderen), die Kamera fliegt frei (WASD, Leertaste hoch, Shift runter, Strg schneller). Das gewählte Teil (Kästen, Bank, Matten, Weichboden, Balken, Barren, Tor, Bälle) erscheint als Vorschau am Fadenkreuz, rastet auf 25 cm ein und wird mit Linksklick gesetzt; Q/E drehen 15°, R 90°, X/Rechtsklick löscht gebaute Teile. iPad: Palette unten mit allen Tasten.
- Gebaut wird nur vom **Host** (bzw. Einzelspieler), alle sehen es. Max. 250 gebaute Teile.
- Mitspieler haben eine feste Hitbox (man läuft nicht mehr durch sie hindurch); Limit jetzt **12 Spieler** (`MAX_PLAYERS` in `js/net.js`).
- Im laufenden Spiel rollen Bälle, die aus den Spielfeldern hinausrollen, zurück ins Feld.
- Namen: Eingabefeld auf dem Startbildschirm, wird im Browser (`localStorage`) gespeichert und über den Köpfen angezeigt.


## Update: Bots, Aufbau speichern, Korb (Dezember 2026)
- **Bot-Gegner** (Lobby-Menü L → „Bot-Gegner“, auch im Einzelspiel): Level 1–5 (Anfänger … Profi). Bots holen Bälle, zielen mit Wurfparabel, weichen aus und fangen (ab Level 3); sie bleiben in ihrem Feld bzw. im Gefängnis. Bots zählen zu den max. 12 Spielern.
- **Aufbau speichern/laden** (Lobby-Menü): speichert gebaute Teile + Position von Kästen/Matten/Bällen usw. im Browser (`localStorage` `sh_layouts`).
- **Basketballkorb:** dickerer Ring/Brett für saubere Abpraller; bei Treffer wird der Ring grün (bei allen sichtbar). Neue Regel-Auslöser „Ball im Korb“.
- **Pantherball:** Treffer befreit (ausgeschiedener Werfer) und ein Korbtreffer befreit das ganze Team des Schützen.
- Große/kleine Kästen sind jetzt begehbar (kein Durchfallen mehr). Bälle, die aus der Welt fliegen, kommen zurück in die Mitte.
- Wurfvorschau: berücksichtigt jetzt Brett, Wände, Matten, Kästen (Abpraller); die erste Kollision ist rot markiert, ein vorhergesagter Korbtreffer färbt den Ring schon beim Zielen grün (auch beim Client).
- iPad: Lobby-Menü und Editor-Palette scrollbar, kein versehentliches Markieren; Antippen eines fliegenden Balls fängt ihn (auch aus größerer Entfernung).
- **Aim-Assist:** Bälle, die in Korbnähe (unter ~4,2 m, bis 1,3 m Abweichung) auf den Ring zufliegen, werden unmerklich zur Ringmitte gelenkt. Die Wurfvorschau berücksichtigt das und färbt sich dann grün.
- **Dunking:** Ball voll aufladen, vor dem Korb (1,2–4,8 m, Blick zum Korb) Leertaste → Sprung, Seitenkamera wie beim Turnen, Ball wird von oben durch den Ring gedrückt (zählt als Korbtreffer, nur für Host/Einzelspieler).
- Wurfvorschau simuliert jetzt auch die Ringkante (Rand-Treffer werden rot markiert, Korb nur grün bei echtem Durchgang); flache Anflüge werden vom Assist leicht steiler gemacht.
- **Mehrspieler flüssiger:** Das Laufen wird beim Client weiterhin lokal berechnet (kein Warten auf den Host). Mitspieler-Avatare werden jetzt per Snapshot-Interpolation (~100 ms Puffer, 30 Hz) animiert statt per Nachziehen; Mitspieler sind per weicher Körpertrennung fest (keine Physik-Kollision mehr, die den eigenen Körper ruckeln lässt); weit entfernte Avatare werden mit reduzierter Rate animiert.

## iPad mit Tastatur
- **Pfeiltasten** drehen den Blick, **WASD** bewegt (Leertaste springen, Shift sprinten).
- **Enter** = Linksklick (greifen/werfen/fangen), **K** = Rechtsklick (zielen). **R** dreht weiterhin das gehaltene Objekt.
- **Esc** oder der **☰-Button** öffnet das Menü; dort stellst du die Empfindlichkeit (Maus, Touch, Pfeiltasten) per Schieberegler ein. Die Werte werden gespeichert.

## Prellen
Mit einem Ball in der Hand **Q** (iPad: Prellen-Button) drücken: Der Ball wird gedribbelt, du kannst dabei laufen. Zielen/Werfen beendet das Prellen, Q beendet es ebenfalls.

## Ball schießen, Sport-Minigames
- **Fußschuss:** Liegt ein Ball vor deinen Füßen, schießt **Q**, **Rechtsklick/K** oder der Schießen-Button ihn in Blickrichtung (Lauftempo und Blickwinkel geben Wucht und Höhe).
- **Hochkant stehende Matten** sind jetzt feste Hindernisse für den Spieler.
- **Neue Vorlagen** im Minigame-Menü: **Handball** (40×20 m, Tore, 6-m-Torraum-Kreis für Angreifer gesperrt, 3 Schritte), **Basketball** (Körbe zählen 2 Punkte, 2 Schritte) und **Volleyball** (Netz, Ball wird gepritscht statt gehalten, Punkt bei Bodenberührung/Aus).
- **Schritte-Regel:** Mit Ball in der Hand nur 3 (Handball) bzw. 2 (Basketball) Schritte; erst Prellen (Q) setzt sie zurück. Prellen beenden und wieder anfangen = Doppelprellen, der Ball wird abgenommen.
- **Ball rausprellen:** Wer sich einem Prellenden nähert und Linksklick/Q drückt, schlägt ihm den Ball weg.

## Lobby-Verbesserungen
- **Öffentliche Lobbys:** Beim Erstellen „öffentlich“ anhaken (oder im Lobby-Panel umschalten). Im Startmenü steht unter „Offene Lobbys“ eine Liste; Draufdrücken genügt, kein Code nötig. Das Verzeichnis läuft ohne Server über einen Verzeichnis-Peer, den der erste öffentliche Host übernimmt.
- „Lobby erstellen“ liefert in einer bestehenden Lobby denselben Code zurück; im Menü (Esc/☰) wird während einer Lobby nur „Lobby verlassen“ angezeigt. Doppelte Spielereinträge desselben Tabs werden ersetzt.
- **Aim-Assist:** Bälle, die in den Bereich ~1,6 m um die Korbmitte kommen, gehen garantiert durch den Korb; die Vorschau zeigt das.

## Neue Spielerfiguren
Der Avatar hat jetzt geformte Gliedmaßen (Oberschenkel/Waden/Arme mit Gelenken), T-Shirt mit Ärmeln, Shorts, Socken und realistischere Proportionen (kürzere Arme, kein „Gummi-Arm“ mehr). Beim Klimmzug/Hang hängt er mit gestreckten Beinen und Spitzfüßen, beim Handstand stehen die Hände unter den Schultern und die Beine sind gestreckt und zusammen.

## Kamera, Gesichter, Wurfanimation, Bots
- **Third Person:** `C` (iPad: Personen-Button links oben) wechselt zwischen Ego-Ansicht und Ansicht von hinten; Zielstrahl bleibt am Fadenkreuz, Kamera weicht Wänden/Boden aus, im Baumodus automatisch Ego. Ball fangen liegt jetzt auf `H`.
- **Gesichter:** jeder Name erzeugt ein eigenes Aussehen (Hautton, Haarfarbe/-stil, Augenfarbe, Brauen, Bartschatten), auch bei den anderen Spielern sichtbar.
- **Hände & Wurf:** Oberkörper lehnt sich zum Greifen vor, damit die Hände Objekte berühren; der Wurf hat eine Nachschwung-Animation (auch für andere sichtbar).
- **Bots** spielen Handball, Basketball und Volleyball (Prellen, Würfe, Pritschen, Verteidigen).

## Kastenball, Hütchen, Trampolin, Garagen
- **Kastenball** (Lobby-Vorlage): wie Völkerball, aber jedes Team verteidigt 3 Kästen mit Hütchen und Basketball. Fällt ein Ball runter, sind alle Gefangenen des Angreifer-Teams frei (+1 Punkt, 3 Punkte gewinnen). Fangen als aktiver Spieler befreit einen Gefangenen. Bälle, die hinter dem Gefängnis liegen bleiben, kommen nach 6 s zurück.
- **Hütchen** (`+ 5 Hütchen` im Baumodus) und **Trampolin** (`+ Trampolin`, zwei stehen auch in der Halle; Sprungtaste halten = höher).
- Garage B: Netzrollen links, Pfosten und Reckstangen rechts auf festen Regalbrettern; Bodenläufer als Pyramide, Bälle im Wagen ohne Überschneidungen.
- Bots werfen auch auf Kästen, heben Bälle auf und verteilen sich.
- Avatar: Oberkörper bleibt bei Ball/Prellen aufrecht (max. leichte Neigung), Armschwung beim Laufen ruhiger.

## Ankleidezimmer
Im Startmenü (auch über Esc/☰): **👕 Ankleidezimmer** mit 3D-Vorschau (ziehen zum Drehen).
- Farben für Trikot, Hose, Socken, Schuhe; Muster (Streifen, Brustband, zweigeteilt, Schärpe, Verlauf …) mit Zweitfarbe.
- **Logo/Bild** auf Bauch, Rücken, Ärmel oder Hose: auf der Fläche ziehen = verschieben, Mausrad/zwei Finger/Regler = Größe, Drehung, weißen Hintergrund entfernen, Logo in beliebiger Farbe einfärben.
- **PNG:** „Beispiel-PNG (beschriftet)“ lädt eine 1024×1024-Vorlage mit den Feldern BAUCH, RÜCKEN, ÄRMEL LINKS/RECHTS, HOSE; „Mein Design als PNG“ speichert das aktuelle Outfit (Logo an der richtigen Stelle); „PNG importieren“ setzt ein bearbeitetes PNG direkt als Outfit ein.
- Das Outfit wird im Browser gespeichert und in Lobbys an alle Mitspieler übertragen. In Teamspielen zeigt das Trikot die Teamfarbe, Hose/Schuhe bleiben dein Outfit.

## Grafik-Update (Geräte, Avatar)
- Weichbodenmattenwagen: schmale Bodenplatte mit hoher Trennwand in der Mitte, links und rechts steht je eine Matte aufrecht (abnehmbar).
- Matten mit Kunstleder-Narbung, Kederrand, Doppelnaht, Ösen, Klettstreifen und Griffen; Turnbank mit Gestell, Haken und Zierleisten.
- Hose/Bauch: Trikot fällt mit Saum über den Hosenbund, Gummibund mit eigener Farbe.
- Kastenball: Bots nehmen die Turmbälle nicht mehr weg, solange der Turm steht.

## Grafik-Update Halle
- **Licht:** Sonne fällt durch die Oberlichter und wirft Lichtstreifen; Umgebungslicht kommt aus der Halle selbst. Hoch: zusätzlich sichtbare Strahlen, Staub und mitlaufende Sonnenschatten.
- **Boden:** spiegelnder Parkettlack (Mittel/Hoch), farbiger Auslauf, Torräume und Basketball-Zonen.
- **Halle:** Fensterfront, Leimholzbinder, Banner, anthrazitblaue Tore, LED-Band (leuchtet bei Körben und Punkten auf).
- **Anzeigetafeln** an beiden Stirnseiten: Uhrzeit, im Spiel Teams, Stand und Restzeit.
- **Kontaktschatten** unter Geräten, Bällen und Spielern auf allen Stufen.
- **Tempo:** Geräte hinter geschlossenen Toren werden nicht mehr gezeichnet.

## Neue Figuren und Turnbewegungen
- **Figuren:** echtes Körpermodell mit Skelett (6 Körperformen), Gesichtern, einzelnen Fingern, Strähnenhaar, Trikot, Hose, Socken und Schuhen. Grundmodell: MakeHuman, CC0 (siehe `assets/LIZENZ-FIGUREN.txt`); neu erzeugen mit `tools/human/build.py` und `face.py`.
- **Bewegung:** Gehen, Joggen und Laufen mit Stand- und Flugphase, Abrollen der Füße und Armschwung.
- **Turnen:** Rolle, Rad, Handstand und Salto komplett neu – Hände und Füße bleiben am Boden stehen, auch bei Mitspielern sichtbar.
- **Ankleidezimmer → Figur:** Körper, Frisur, Haarfarbe und Hautton wählbar.
- **Geräte:** Bälle mit richtigen Feldern und Nähten, Tor- und Korbnetz, Glasbrett am Korb, Trampolin mit Federn.

## Mehr Geräte, größere Geräteräume
- **Tor fixieren:** Tor anschauen und **Q** (iPad: Fixieren-Knopf). Gelbe Bodenanker zeigen, dass es fest steht; nochmal Q löst es. Gilt auch für Kleintore, Bock und Pferd.
- **Neue Geräte:** Hütchen, Markierungsteller, Slalomstangen, Hürden, Gymnastikreifen, Springseile, Staffelstäbe, Sprungbretter (höher springen), Böcke, Pferd, Kleintore, Medizin- und Gymnastikbälle, Tischtennisplatten (**X** klappt sie in der Halle auf und zu). Viele davon gibt es auch im Bau-Editor.
- **Geräteräume** jetzt 11,4 × 14 m mit Regalen, Schildern und festen Plätzen: A Turnen/Matten, B Bälle/Kleingeräte, C Tore/Kästen.
- **Spiegelung** des Bodens im Menü (Esc/☰) unter „Grafik“ von 0 bis 100 % einstellbar.
- Eingelagerte Gegenstände ruhen, solange niemand in der Nähe ist (weniger Rechenzeit).
